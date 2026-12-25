import { spawn, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../config.js';
import { AppError } from '../errors.js';
import { detectCapabilities } from './capabilities.js';
import { generateProject, repairProject, classifyFile, isSafeProjectPath } from './generator.js';
import {
  requireJob, updateJob, parseJson, jobWorkDir, getSteps, startStep, finishStep, updateStep,
  bumpStepAttempts, addLog, saveFile, listFiles, loadAllFiles, addBug, updateBug, addArtifact,
  listArtifacts, resetStepsForRetry,
} from './store.js';

const MAX_FIX_ATTEMPTS = 2;
const MAX_LOG_OUTPUT = 3500;
const queue = [];
const active = new Set();
let workerBusy = false;

class PausedError extends Error {}
class CancelledError extends Error {}

function log(jobId, level, stepKey, message) {
  addLog(jobId, level, stepKey, message);
}

function tail(text, max = MAX_LOG_OUTPUT) {
  const s = String(text || '').trim();
  return s.length > max ? `…${s.slice(-max)}` : s;
}

/** Minimal environment for generated code: no PROMPTIQ secrets, API keys or tokens. */
function childEnv(extra = {}) {
  const keys = ['PATH', 'Path', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'TEMP', 'TMP', 'SystemRoot', 'SYSTEMROOT', 'windir', 'ComSpec', 'PATHEXT', 'APPDATA', 'LOCALAPPDATA', 'JAVA_HOME', 'ANDROID_HOME', 'ANDROID_SDK_ROOT'];
  const env = {};
  for (const k of keys) if (process.env[k] !== undefined) env[k] = process.env[k];
  // Make the JDK from JAVA_HOME win over any older Java earlier on PATH.
  const javaHome = extra.JAVA_HOME || env.JAVA_HOME;
  if (javaHome) {
    const bin = path.join(javaHome, 'bin');
    const key = env.PATH !== undefined ? 'PATH' : 'Path';
    if (env[key]) env[key] = `${bin}${path.delimiter}${env[key]}`;
  }
  env.NODE_ENV = 'test';
  return { ...env, ...extra };
}

function npmCli() {
  const dir = path.dirname(process.execPath);
  const candidates = [
    path.join(dir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return null;
}

function commandFor(name, args) {
  if (name === 'npm' || name === 'npx') {
    const cli = npmCli();
    if (cli) {
      const file = name === 'npm' ? cli : path.join(path.dirname(cli), name === 'npx' ? 'npx-cli.js' : '');
      if (fs.existsSync(file)) return { cmd: process.execPath, args: [file, ...args], shell: false };
    }
    return { cmd: process.platform === 'win32' ? `${name}.cmd` : name, args, shell: process.platform === 'win32' };
  }
  // .bat/.cmd scripts need the Windows command shell. Quote paths that contain spaces.
  if (process.platform === 'win32') {
    const base = name.replace(/^"|"$/g, '');
    if (/\.(bat|cmd)$/i.test(base)) return { cmd: /\s/.test(base) ? `"${base}"` : base, args, shell: true };
  }
  return { cmd: name, args, shell: false };
}

/** Find an already-extracted Gradle from the local Gradle cache (avoids a large wrapper download). */
function findCachedGradle() {
  const homes = [process.env.GRADLE_USER_HOME, path.join(process.env.USERPROFILE || process.env.HOME || '', '.gradle')].filter(Boolean);
  const exe = process.platform === 'win32' ? 'gradle.bat' : 'gradle';
  const found = [];
  for (const home of homes) {
    const dists = path.join(home, 'wrapper', 'dists');
    let dirs = [];
    try { dirs = fs.readdirSync(dists); } catch { continue; }
    for (const d of dirs) {
      const m = d.match(/^gradle-(\d+)\.(\d+)(?:\.(\d+))?-(?:bin|all)$/);
      if (!m) continue;
      const base = path.join(dists, d);
      let hashes = [];
      try { hashes = fs.readdirSync(base); } catch { continue; }
      // The folder inside the hash is named without the -bin/-all suffix (for example gradle-9.8.1).
      const innerNames = [d.replace(/-(bin|all)$/, ''), d];
      for (const h of hashes) {
        for (const inner of innerNames) {
          const file = path.join(base, h, inner, 'bin', exe);
          if (fs.existsSync(file)) { found.push({ version: [Number(m[1]), Number(m[2]), Number(m[3] || 0)], file }); break; }
        }
      }
    }
  }
  found.sort((a, b) => (b.version[0] - a.version[0]) || (b.version[1] - a.version[1]) || (b.version[2] - a.version[2]));
  const best = found[0];
  return best && best.version[0] >= 9 ? best : null;
}

/**
 * Run one server-defined command inside the job folder. Polls the pause and
 * cancel flags and kills the child process when requested.
 */
function runCommand(jobId, stepKey, label, name, args, { cwd, timeoutMs = 120000, extraEnv = {}, redact = [], quietLog = false } = {}) {
  return new Promise((resolve) => {
    const job = requireJob(jobId);
    if (job.cancel_requested) return resolve({ cancelled: true, ok: false, output: '' });
    if (job.pause_requested) return resolve({ paused: true, ok: false, output: '' });
    const workDir = cwd || jobWorkDir(jobId);
    const { cmd, args: fullArgs, shell } = commandFor(name, args);
    const clean = (text) => {
      let out = String(text || '');
      for (const secret of redact) if (secret) out = out.split(secret).join('[redacted]');
      return out;
    };
    if (!quietLog) log(jobId, 'command', stepKey, `$ ${label}`);
    let child;
    try {
      child = spawn(cmd, fullArgs, { cwd: workDir, env: childEnv(extraEnv), windowsHide: true, shell });
    } catch (err) {
      return resolve({ ok: false, code: -1, output: clean(err.message) });
    }
    let out = '';
    let done = false;
    let stopReason = null;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearInterval(poller);
      clearTimeout(timer);
      resolve(result);
    };
    const append = (chunk) => { if (out.length < 60000) out += chunk.toString('utf8'); };
    child.stdout?.on('data', append);
    child.stderr?.on('data', append);
    child.on('error', (err) => finish({ ok: false, code: -1, output: clean(`${out}\n${err.message}`) }));
    child.on('close', (code) => {
      const output = clean(out);
      if (!quietLog && output.trim()) log(jobId, 'output', stepKey, tail(output));
      if (stopReason === 'pause') return finish({ paused: true, ok: false, output });
      if (stopReason === 'cancel') return finish({ cancelled: true, ok: false, output });
      finish({ ok: code === 0, code: code ?? -1, output });
    });
    const poller = setInterval(() => {
      const j = requireJob(jobId);
      if (j.cancel_requested || j.status === 'cancelled') { stopReason = 'cancel'; try { child.kill('SIGTERM'); } catch { /* ignore */ } setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } }, 1200); }
      else if (j.pause_requested) { stopReason = 'pause'; try { child.kill('SIGTERM'); } catch { /* ignore */ } setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } }, 1200); }
    }, 300);
    const timer = setTimeout(() => {
      stopReason = 'timeout';
      log(jobId, 'error', stepKey, `Command timed out after ${Math.round(timeoutMs / 1000)}s: ${label}`);
      try { child.kill('SIGKILL'); } catch { /* ignore */ }
    }, timeoutMs);
  });
}

function checkStop(result) {
  if (result?.paused) throw new PausedError();
  if (result?.cancelled) throw new CancelledError();
}

function checkFlags(jobId) {
  const job = requireJob(jobId);
  if (job.cancel_requested || job.status === 'cancelled') throw new CancelledError();
  if (job.pause_requested) throw new PausedError();
}

// ---------------- test runner ----------------

function parseTestCounts(output) {
  const pass = output.match(/^# pass (\d+)/m) || output.match(/pass (\d+)/);
  const fail = output.match(/^# fail (\d+)/m) || output.match(/fail (\d+)/);
  return { passed: pass ? Number(pass[1]) : null, failed: fail ? Number(fail[1]) : null };
}

function testFilePaths(files) {
  return files
    .filter((f) => f.kind === 'test' && /\.[cm]?js$/.test(f.path))
    .map((f) => f.path);
}

function parsePackage(files) {
  const pkgFile = files.find((f) => f.path === 'package.json');
  if (!pkgFile) return null;
  try { return JSON.parse(pkgFile.content); } catch { return { __invalid: true }; }
}

/** Structural checks that do not need a command. Returns a list of clear problems. */
function structuralErrors(files, plan) {
  const errors = [];
  const html = files.filter((f) => f.path.toLowerCase().endsWith('.html'));
  if (html.length === 0) errors.push('No HTML page was generated for the frontend.');
  if (plan.backendRequired && !files.some((f) => ['backend', 'app'].includes(f.kind) && /\.[cm]?js$/.test(f.path))) {
    errors.push('Backend code is required by the plan but no JavaScript backend file was generated.');
  }
  if (plan.databaseRequired) {
    const hasDb = files.some((f) => f.kind === 'database' || /node:sqlite|CREATE TABLE|better-sqlite3|sqlite/i.test(f.content));
    if (!hasDb) errors.push('A database is required by the plan but no SQLite schema or database code was found.');
  }
  const pkg = parsePackage(files);
  if (pkg?.__invalid) errors.push('package.json is not valid JSON.');
  const hasTestScript = !!(pkg && pkg.scripts && pkg.scripts.test && !/no test specified/i.test(pkg.scripts.test));
  if (!hasTestScript && testFilePaths(files).length === 0) {
    errors.push('No automated tests were generated (expected tests/*.test.mjs or an npm test script).');
  }
  return errors;
}

async function runTests(jobId, plan, stepKey) {
  const files = loadAllFiles(jobId);
  const workDir = jobWorkDir(jobId);
  const errors = structuralErrors(files, plan);
  const commands = [];
  const run = async (label, name, args, opts = {}) => {
    const r = await runCommand(jobId, stepKey, label, name, args, { cwd: workDir, ...opts });
    checkStop(r);
    commands.push({ label, ok: r.ok, code: r.code });
    return r;
  };

  // 1. Syntax check every JavaScript file with the real Node parser.
  for (const f of files.filter((x) => /\.[cm]?js$/.test(x.path))) {
    const r = await run(`node --check ${f.path}`, process.execPath, ['--check', f.path], { timeoutMs: 15000 });
    if (!r.ok) errors.push(`Syntax error in ${f.path}: ${tail(r.output, 400) || 'node --check failed'}`);
  }

  const pkg = parsePackage(files);
  let testOutput = '';
  let testExit = 0;
  let ranTests = false;

  if (pkg && !pkg.__invalid) {
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    if (Object.keys(deps).length > 0) {
      const inst = await run('npm install --ignore-scripts --no-audit --no-fund', 'npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], { timeoutMs: 240000 });
      if (!inst.ok) errors.push(`npm install failed: ${tail(inst.output, 600)}`);
    }
    if (pkg.scripts?.build && !/no build/i.test(String(pkg.scripts.build))) {
      const build = await run('npm run build', 'npm', ['run', 'build'], { timeoutMs: 180000 });
      if (!build.ok) errors.push(`npm run build failed: ${tail(build.output, 600)}`);
    }
    if (pkg.scripts?.test && !/no test specified/i.test(String(pkg.scripts.test))) {
      const t = await run('npm test', 'npm', ['test'], { timeoutMs: 180000 });
      ranTests = true;
      testOutput = t.output;
      testExit = t.code;
      if (!t.ok) errors.push(`npm test failed (exit ${t.code}): ${tail(t.output, 900)}`);
    }
  }
  if (!ranTests) {
    const tests = testFilePaths(files);
    if (tests.length > 0) {
      const t = await run(`node --test ${tests.join(' ')}`, process.execPath, ['--test', '--test-reporter=tap', ...tests], { timeoutMs: 120000 });
      ranTests = true;
      testOutput = t.output;
      testExit = t.code;
      if (!t.ok) errors.push(`Tests failed (exit ${t.code}): ${tail(t.output, 900)}`);
      else if (/# fail [1-9]/.test(t.output)) errors.push(`Tests reported failures: ${tail(t.output, 600)}`);
    }
  }
  if (!ranTests && !errors.some((e) => e.startsWith('No automated tests'))) {
    errors.push('No runnable automated tests were found.');
  }

  const counts = parseTestCounts(testOutput);
  const unique = [...new Set(errors)];
  return {
    ok: unique.length === 0 && ranTests,
    errors: unique,
    commands,
    ran: ranTests,
    exitCode: testExit,
    passed: counts.passed,
    failed: counts.failed,
    outputTail: tail(testOutput, 2000),
  };
}

// ---------------- stage helpers ----------------

async function applyFiles(jobId, files) {
  const saved = [];
  for (const f of files) {
    if (!isSafeProjectPath(f.path)) throw new AppError(`Unsafe file path from AI: ${f.path}`, { code: 'BUILDER_BAD_PATH' });
    const kind = classifyFile(f.path, f.content);
    saveFile(jobId, f.path, String(f.content ?? ''), kind);
    saved.push({ path: f.path, kind });
  }
  return saved;
}

function refreshBuildSteps(jobId, plan) {
  const files = loadAllFiles(jobId);
  const count = (k) => files.filter((f) => f.kind === k).length;
  const front = count('frontend');
  const back = count('backend');
  const db = files.filter((f) => f.kind === 'database' || /node:sqlite|CREATE TABLE/i.test(f.content)).length;
  if (front > 0) finishStep(jobId, 'frontend', 'done', `${front} frontend file(s) written: ${files.filter((f) => f.kind === 'frontend').map((f) => f.path).slice(0, 8).join(', ')}`);
  else finishStep(jobId, 'frontend', 'failed', 'No frontend files were generated.');
  if (!plan.backendRequired) finishStep(jobId, 'backend', 'skipped', 'The plan does not need a backend (static website).');
  else if (back > 0) finishStep(jobId, 'backend', 'done', `${back} backend file(s) written: ${files.filter((f) => f.kind === 'backend').map((f) => f.path).slice(0, 8).join(', ')}`);
  else finishStep(jobId, 'backend', 'failed', 'The plan needs a backend but no backend files were generated.');
  if (!plan.databaseRequired) finishStep(jobId, 'database', 'skipped', 'The plan does not need a database.');
  else if (db > 0) finishStep(jobId, 'database', 'done', `Database code/schema found in ${db} file(s) (node:sqlite / SQL).`);
  else finishStep(jobId, 'database', 'failed', 'The plan needs a database but no database code was generated.');
}

function firstLine(text, max = 240) {
  const line = String(text || '').split('\n').map((l) => l.trim()).find(Boolean) || 'Unknown error';
  return line.slice(0, max);
}

async function stepTesting(jobId, job, plan) {
  const result = await runTests(jobId, plan, 'testing');
  const summary = result.ok
    ? `Tests passed${result.passed !== null ? ` (${result.passed} passed, ${result.failed ?? 0} failed)` : ''}. Commands run: ${result.commands.map((c) => c.label).join('; ') || 'none'}.`
    : `Tests failed. ${result.errors[0] || 'Unknown failure'}`;
  finishStep(jobId, 'testing', result.ok ? 'done' : 'failed', summary);
  return result;
}

async function stepDebugging(jobId, job, plan, lastTest) {
  let tests = lastTest;
  if (tests.ok) {
    finishStep(jobId, 'debugging', 'skipped', 'All automated tests passed. No debugging was needed.');
    return tests;
  }
  if (loadAllFiles(jobId).length === 0) {
    finishStep(jobId, 'debugging', 'failed', 'Nothing to debug because no project files exist.');
    return tests;
  }
  for (let attempt = 1; attempt <= MAX_FIX_ATTEMPTS; attempt += 1) {
    checkFlags(jobId);
    bumpStepAttempts(jobId, 'debugging');
    const files = loadAllFiles(jobId);
    const commandsRun = tests.commands.map((c) => c.label).join('; ');
    log(jobId, 'info', 'debugging', `Repair attempt ${attempt}/${MAX_FIX_ATTEMPTS}: sending ${tests.errors.length} concrete error(s) to the AI.`);
    let repair;
    try {
      repair = await repairProject({ job, plan, level: plan.level, files, errors: tests.errors, attempt });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI repair call failed';
      log(jobId, 'error', 'debugging', `Repair call failed: ${message}`);
      addBug(jobId, { description: firstLine(tests.errors[0]), rootCause: message, component: files.map((f) => f.path).slice(0, 6).join(', '), fileModified: '', fix: 'No fix applied (repair call failed).', testUsed: commandsRun, status: 'unresolved' });
      finishStep(jobId, 'debugging', 'failed', `Repair call failed: ${message}`);
      return tests;
    }
    checkFlags(jobId);
    const saved = await applyFiles(jobId, repair.files);
    refreshBuildSteps(jobId, plan);
    log(jobId, 'info', 'debugging', `Repair attempt ${attempt}: ${repair.rootCause || 'No root cause given'}. Changed files: ${saved.map((s) => s.path).join(', ')}.`);
    const bugId = addBug(jobId, {
      description: firstLine(tests.errors[0]),
      rootCause: repair.rootCause || 'Not stated by the model.',
      component: saved.map((s) => s.path).join(', ') || 'project',
      fileModified: saved.map((s) => s.path).join(', '),
      fix: repair.fixSummary || 'Applied AI repair files.',
      testUsed: commandsRun || 'Node test suite',
      status: 'unresolved',
    });
    tests = await runTests(jobId, plan, 'testing');
    finishStep(jobId, 'testing', tests.ok ? 'done' : 'failed', tests.ok ? `Tests passed after repair attempt ${attempt}${tests.passed !== null ? ` (${tests.passed} passed, ${tests.failed ?? 0} failed)` : ''}.` : `Tests still failing after repair attempt ${attempt}. ${tests.errors[0] || ''}`);
    updateBug(bugId, { status: tests.ok ? 'fixed' : 'unresolved', testUsed: tests.commands.map((c) => c.label).join('; ') || commandsRun });
    if (tests.ok) {
      finishStep(jobId, 'debugging', 'done', `Fixed the failure on repair attempt ${attempt}. Tests now pass.`);
      return tests;
    }
    // Keep the bug description current if it is still failing.
    log(jobId, 'warn', 'debugging', `Repair attempt ${attempt} did not fix all failures. ${tests.errors[0] || ''}`);
  }
  finishStep(jobId, 'debugging', 'failed', `Tests still fail after ${MAX_FIX_ATTEMPTS} repair attempts. See the bug report for details.`);
  return tests;
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

/** Verify a real APK file: ZIP structure, manifest + dex entries, and package data with aapt2 when available. */
function verifyApkFile(apkPath, androidHome) {
  if (!fs.existsSync(apkPath)) return { ok: false, error: 'APK file was not found after the Gradle build.' };
  const size = fs.statSync(apkPath).size;
  if (size < 1024) return { ok: false, error: `APK file is empty or too small (${size} bytes).` };
  const buf = fs.readFileSync(apkPath);
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) return { ok: false, error: 'The built file is not a ZIP/APK package.' };
  const text = buf.toString('latin1');
  if (!text.includes('AndroidManifest.xml') || !text.includes('classes') || !text.includes('resources.arsc')) {
    return { ok: false, error: 'The built package is missing AndroidManifest.xml, resources.arsc or compiled classes.' };
  }
  let packageName = null;
  let versionName = null;
  let label = null;
  let verifiedBy = 'zip-structure';
  const buildToolsRoot = androidHome ? path.join(androidHome, 'build-tools') : '';
  const tools = buildToolsRoot && fs.existsSync(buildToolsRoot) ? fs.readdirSync(buildToolsRoot).sort().reverse() : [];
  for (const v of tools) {
    const aapt2 = path.join(buildToolsRoot, v, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
    if (!fs.existsSync(aapt2)) continue;
    try {
      const out = execFileSync(aapt2, ['dump', 'badging', apkPath], { timeout: 20000, windowsHide: true, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 });
      packageName = (out.match(/package: name='([^']+)'/) || [])[1] || null;
      versionName = (out.match(/versionName='([^']+)'/) || [])[1] || null;
      label = (out.match(/application-label:'([^']+)'/) || [])[1] || null;
      verifiedBy = `aapt2 ${v}`;
      if (!packageName) return { ok: false, error: 'aapt2 could not read a package name from the APK.' };
      break;
    } catch { /* try the next build-tools version */ }
  }
  return { ok: true, size, sha256: sha256File(apkPath), packageName, versionName, label, verifiedBy };
}

async function stepAndroid(jobId, job, plan, testsOk) {
  const appId = plan.android?.appId || `com.promptiq.${plan.slug || `app${jobId}`}`.replace(/[^a-zA-Z0-9._]/g, '');
  const appName = plan.android?.appName || plan.title || 'App';
  const version = plan.android?.version || '1.0.0';
  const base = { appId, appName, version, buildType: 'debug' };
  if (!plan.android?.requested) {
    finishStep(jobId, 'android', 'skipped', 'Android delivery was not requested for this build.');
    return { ...base, status: 'skipped', detail: 'Not requested.' };
  }
  if (!testsOk) {
    finishStep(jobId, 'android', 'blocked', 'Blocked: automated tests have not passed, so no Android build was attempted.');
    return { ...base, status: 'blocked', detail: 'Automated tests did not pass.' };
  }
  const caps = await detectCapabilities({ fresh: true });
  if (!caps.android.ready) {
    const detail = `Blocked: the Android build toolchain is missing (${caps.android.missing.join('; ') || 'Java/Android SDK'}). No APK was produced. Install JDK 17+ and the Android SDK (platform + build-tools), then press Retry.`;
    finishStep(jobId, 'android', 'blocked', detail);
    log(jobId, 'warn', 'android', detail);
    return { ...base, status: 'blocked', detail, missing: caps.android.missing };
  }
  const workDir = jobWorkDir(jobId);
  // Real Capacitor + Gradle build. Runs only when the Android toolchain is ready.
  try {
    const files = loadAllFiles(jobId);
    const html = files.find((f) => /(^|\/)index\.html$/i.test(f.path)) || files.find((f) => f.path.toLowerCase().endsWith('.html'));
    if (!html) {
      const detail = 'No HTML page was generated, so there is no web app to package into an APK.';
      finishStep(jobId, 'android', 'failed', detail);
      return { ...base, status: 'failed', detail };
    }
    const webDir = path.posix.dirname(html.path);
    const cfg = { appId, appName, webDir: webDir === '.' ? '.' : webDir, server: { androidScheme: 'https' } };
    saveFile(jobId, 'capacitor.config.json', JSON.stringify(cfg, null, 2), 'config');
    const pkgFile = files.find((f) => f.path === 'package.json');
    let pkg = {};
    if (pkgFile) { try { pkg = JSON.parse(pkgFile.content); } catch { pkg = {}; } }
    if (!pkgFile || !pkg.name) {
      pkg = { ...pkg, name: String(plan.slug || `app-${jobId}`).toLowerCase().replace(/[^a-z0-9-]/g, '-') || `app-${jobId}`, version, private: true };
      saveFile(jobId, 'package.json', JSON.stringify(pkg, null, 2), 'config');
    }
    const nodeMajor = Number(String(caps.node || '').replace(/^v/, '').split('.')[0]) || 0;
    const capMajor = nodeMajor >= 24 ? '9' : '8';
    const androidEnv = {
      ...(caps.android.androidHome ? { ANDROID_HOME: caps.android.androidHome, ANDROID_SDK_ROOT: caps.android.androidHome } : {}),
      ...(process.env.JAVA_HOME ? { JAVA_HOME: process.env.JAVA_HOME } : {}),
    };
    const cachedGradle = findCachedGradle();
    // Gradle must run inside the android/ folder (the generated project holds the Gradle build files there).
    const gradleDir = path.join(workDir, 'android');
    const gradleCmd = cachedGradle ? cachedGradle.file : (process.platform === 'win32' ? 'gradlew.bat' : './gradlew');
    const gradleLabel = cachedGradle ? `gradle assembleDebug (cached ${cachedGradle.version.join('.')})` : 'gradlew assembleDebug';
    const steps = [
      [`npm install Capacitor ${capMajor}`, 'npm', ['install', '--no-audit', '--no-fund', `@capacitor/core@${capMajor}`, `@capacitor/cli@${capMajor}`, `@capacitor/android@${capMajor}`], 360000, workDir],
      ['npx cap add android', 'npx', ['--yes', 'cap', 'add', 'android'], 240000, workDir],
      ['npx cap sync android', 'npx', ['--yes', 'cap', 'sync', 'android'], 240000, workDir],
      [gradleLabel, gradleCmd, ['assembleDebug', '--no-daemon'], 900000, gradleDir],
    ];
    for (const [label, name, args, timeoutMs, stepCwd] of steps) {
      checkFlags(jobId);
      const r = await runCommand(jobId, 'android', label, name, args, { cwd: stepCwd, timeoutMs, extraEnv: androidEnv });
      checkStop(r);
      if (!r.ok) {
        const detail = `Android build command failed: ${label}. ${firstLine(r.output, 300)}`;
        finishStep(jobId, 'android', 'failed', detail);
        return { ...base, status: 'failed', detail };
      }
    }
    const apkSrc = path.join(workDir, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
    const check = verifyApkFile(apkSrc, caps.android.androidHome);
    if (!check.ok) {
      const detail = `APK verification failed: ${check.error}`;
      finishStep(jobId, 'android', 'failed', detail);
      log(jobId, 'error', 'android', detail);
      return { ...base, status: 'failed', detail };
    }
    const artDir = path.join(DATA_DIR, 'projects', 'artifacts');
    fs.mkdirSync(artDir, { recursive: true });
    const fileName = `job-${jobId}-${plan.slug || 'app'}-debug.apk`;
    const apkOut = path.join(artDir, fileName);
    fs.copyFileSync(apkSrc, apkOut);
    addArtifact(jobId, { kind: 'apk', label: `${appName} ${version} (debug APK)`, filePath: apkOut, size: check.size });
    const installSteps = [
      'Copy the APK to your Android phone or tablet.',
      'Open the APK file on the device. If Android asks, allow installs from this source.',
      'Open the app from your app list.',
      'Or install with a USB cable: adb install ' + fileName,
    ];
    const detail = `Debug APK built and verified (${check.verifiedBy}): ${fileName}, ${check.size} bytes, app ID ${check.packageName || appId}, version ${check.versionName || version}. Debug-signed only (not for Play Store release).`;
    finishStep(jobId, 'android', 'done', detail);
    log(jobId, 'info', 'android', `APK verified: ${check.verifiedBy}, SHA-256 ${check.sha256.slice(0, 16)}…`);
    return {
      ...base, status: 'done', detail, apkPath: apkOut, fileName, size: check.size, sha256: check.sha256,
      verified: true, verifiedBy: check.verifiedBy, packageName: check.packageName || appId,
      version: check.versionName || version, appName: check.label || appName, installSteps,
    };
  } catch (err) {
    if (err instanceof PausedError || err instanceof CancelledError) throw err;
    const detail = `Android build error: ${firstLine(err.message, 300)}`;
    finishStep(jobId, 'android', 'failed', detail);
    return { ...base, status: 'failed', detail };
  }
}

async function stepDeploy(jobId, job, plan, testsOk) {
  if (!plan.deployment?.required) {
    finishStep(jobId, 'deploy', 'skipped', 'Deployment was not requested for this build. The delivery center includes manual deployment steps.');
    return { status: 'skipped', detail: 'Not requested.' };
  }
  if (!testsOk) {
    finishStep(jobId, 'deploy', 'blocked', 'Blocked: automated tests have not passed, so no deployment was attempted.');
    return { status: 'blocked', detail: 'Automated tests did not pass.' };
  }
  const caps = await detectCapabilities();
  if (!caps.deployment.anyConfigured) {
    const detail = 'Blocked: no deployment credentials are configured. Add VERCEL_TOKEN (or NETLIFY_AUTH_TOKEN + NETLIFY_SITE_ID) to the server environment and press Retry, or follow the manual deployment steps in the plan.';
    finishStep(jobId, 'deploy', 'blocked', detail);
    log(jobId, 'warn', 'deploy', detail);
    return { status: 'blocked', detail };
  }
  const workDir = jobWorkDir(jobId);
  if (caps.deployment.vercel) {
    const token = process.env.VERCEL_TOKEN;
    checkFlags(jobId);
    const r = await runCommand(jobId, 'deploy', 'npx vercel deploy --prod --yes (token hidden)', 'npx', ['--yes', 'vercel', 'deploy', '--prod', '--yes'], {
      cwd: workDir, timeoutMs: 300000, extraEnv: { VERCEL_TOKEN: token }, redact: [token],
    });
    checkStop(r);
    const url = (r.output.match(/https:\/\/[^\s]+\.vercel\.app/i) || [])[0];
    if (!r.ok || !url) {
      const detail = `Vercel deploy failed or returned no URL. ${firstLine(r.output, 300)}`;
      finishStep(jobId, 'deploy', 'failed', detail);
      return { status: 'failed', detail };
    }
    try {
      const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(15000) });
      if (res.status >= 400) throw new Error(`Live check returned HTTP ${res.status}`);
    } catch (err) {
      const detail = `Deploy reported ${url} but the live check failed: ${err.message}`;
      finishStep(jobId, 'deploy', 'failed', detail);
      return { status: 'failed', detail, url };
    }
    if (plan.databaseRequired) log(jobId, 'warn', 'deploy', 'Note: the generated app uses a local SQLite file. Serverless hosting may not persist that file; a host with a persistent disk is needed for production data.');
    finishStep(jobId, 'deploy', 'done', `Deployed to ${url} and the live URL responded.`);
    return { status: 'done', url, detail: `Live at ${url} (verified with HTTP check).` };
  }
  const detail = 'Blocked: deployment tokens are present, but this build only automates Vercel (VERCEL_TOKEN). Deploy manually with the steps in the plan.';
  finishStep(jobId, 'deploy', 'blocked', detail);
  return { status: 'blocked', detail };
}

function projectReadme(job, plan) {
  const stack = plan.stack || {};
  const lines = [
    `# ${plan.title || job.title}`,
    '',
    plan.summary || plan.problem || '',
    '',
    '## Run locally',
    '',
    '```bash',
    'npm install',
    'node server.mjs',
    '```',
    '',
    'If the project has no server file, serve the HTML folder with any static web server.',
    '',
    '## Test',
    '',
    '```bash',
    'npm test',
    '```',
    '',
    '## Build the Android app (debug APK)',
    '',
    '```bash',
    'npm install @capacitor/core@9 @capacitor/cli@9 @capacitor/android@9',
    'npx cap add android',
    'npx cap sync android',
    process.platform === 'win32' ? 'android\\gradlew.bat assembleDebug' : './android/gradlew assembleDebug',
    '```',
    '',
    'The APK is written to android/app/build/outputs/apk/debug/app-debug.apk. Build needs JDK 17+ and the Android SDK (ANDROID_HOME).',
    '',
    '## Stack',
    '',
    `- Frontend: ${stack.frontend || 'HTML/CSS/JS'}`,
    `- Backend: ${stack.backend || 'none'}`,
    `- Database: ${stack.database || 'none'}`,
    '',
    '## Environment',
    '',
    'Copy .env.example to .env and edit the values. Never commit real secrets.',
    '',
  ];
  return lines.filter((l, i, arr) => l !== '' || arr[i - 1] !== '').join('\n');
}

async function stepDelivery(jobId, job, plan, tests, testsOk, android, deploy) {
  const workDir = jobWorkDir(jobId);
  const caps = await detectCapabilities();
  const slug = plan.slug || `job-${jobId}`;
  const archiveDir = path.join(DATA_DIR, 'projects', 'archives');
  fs.mkdirSync(archiveDir, { recursive: true });

  // Every delivered project includes a README with run/test/build steps and an env template.
  const existing = loadAllFiles(jobId);
  if (!existing.some((f) => f.path.toLowerCase() === 'readme.md')) {
    saveFile(jobId, 'README.md', projectReadme(job, plan), 'docs');
    log(jobId, 'info', 'delivery', 'Added README.md with run, test and build instructions.');
  }
  if (!existing.some((f) => f.path === '.env.example')) {
    saveFile(jobId, '.env.example', '# Copy to .env for local use. Never commit real secrets.\nPORT=3000\n', 'config');
  }

  // Remove a previous source archive; retry can change the archive format.
  for (const old of listArtifacts(jobId).filter((a) => a.kind === 'source')) {
    const resolved = path.resolve(old.path);
    if (resolved.startsWith(path.resolve(archiveDir) + path.sep)) { try { fs.rmSync(resolved, { force: true }); } catch { /* ignore */ } }
  }

  let archive = null;
  const useZip = !!caps.archivers.zip && !!caps.archivers.zipBin;
  if (useZip || caps.archivers.tar) {
    checkFlags(jobId);
    const format = useZip ? 'zip' : 'tar.gz';
    const fileName = `${slug}-job-${jobId}-source.${format}`;
    const archivePath = path.join(archiveDir, fileName);
    // Use a relative archive path from the projects folder: GNU tar treats "C:/..." as a remote host.
    const relArchive = `archives/${fileName}`;
    const excludes = ['node_modules', '.git', '.env', '*.db', '*.db-*', '*.keystore', '*.jks', 'android/app/build', 'android/.gradle', 'android/build', 'data'];
    const excludeArgs = excludes.flatMap((e) => [`--exclude=${e}`]);
    const args = useZip
      ? ['-a', '-cf', relArchive, ...excludeArgs, '-C', `job-${jobId}`, '.']
      : ['-czf', relArchive, ...excludeArgs, '-C', `job-${jobId}`, '.'];
    const r = await runCommand(jobId, 'delivery', `${useZip ? 'zip' : 'tar'} source archive (${slug})`, useZip ? caps.archivers.zipBin : 'tar', args, { cwd: path.dirname(workDir), timeoutMs: 90000 });
    if (r.paused || r.cancelled) checkStop(r);
    if (r.ok && fs.existsSync(archivePath) && fs.statSync(archivePath).size > 100) {
      archive = { path: archivePath, size: fs.statSync(archivePath).size, format, fileName };
      addArtifact(jobId, { kind: 'source', label: `Source archive (.${format})`, filePath: archivePath, size: archive.size });
    } else {
      log(jobId, 'warn', 'delivery', `Could not create the source archive: ${firstLine(r.output, 200)}`);
    }
  }

  const files = listFiles(jobId);
  const reasons = [];
  let status = 'COMPLETE';
  if (!testsOk) { status = 'FAILED'; reasons.push('Automated tests did not pass.'); }
  const androidRequired = !!plan.android?.requested;
  const deployRequired = !!plan.deployment?.required;
  if (status !== 'FAILED') {
    if (androidRequired && android.status !== 'done') {
      reasons.push(`Android APK not produced (${android.status}).`);
      status = 'PARTIAL';
    }
    if (deployRequired && deploy.status !== 'done') {
      reasons.push(`Production deployment not verified (${deploy.status}).`);
      status = 'PARTIAL';
    }
  }
  const notes = [
    'Files are real and were written to the job folder by the configured AI model.',
    'Test results come from real commands run on this machine.',
    'Android and deployment stages run only when the required tools or credentials exist.',
  ];
  if (androidRequired && android.status === 'done') notes.push('The APK is debug-signed for testing and direct installation. It is not a Play Store release build.');
  if (deployRequired && deploy.status !== 'done') notes.push('The website was not deployed. Use the deployment steps in the plan or the README.');
  if (androidRequired && plan.backendRequired && android.status === 'done') {
    notes.push('The APK packages the web frontend. A backend must be reachable from the Internet and configured in the frontend before backend features work on a phone.');
  }
  const result = {
    status,
    tests: { ran: tests.ran, ok: tests.ok, passed: tests.passed, failed: tests.failed, exitCode: tests.exitCode, commands: tests.commands, errors: tests.errors },
    android: { requested: androidRequired, ...android },
    deploy: { requested: deployRequired, ...deploy },
    files: files.length,
    archive,
    apk: listArtifacts(jobId).find((a) => a.kind === 'apk') || null,
    reasons,
    notes,
    generatedAt: new Date().toISOString(),
  };
  updateJob(jobId, { result_json: JSON.stringify(result), archive_path: archive ? archive.path : null });
  const statusLine = status === 'COMPLETE' ? 'COMPLETE' : status === 'PARTIAL' ? 'PARTIAL' : 'FAILED';
  const parts = [
    `Delivery status: ${statusLine}.`,
    testsOk ? `Tests passed${tests.passed !== null ? ` (${tests.passed} passed)` : ''}.` : 'Tests failed.',
    androidRequired ? `Android: ${android.status}${android.fileName ? ` (${android.fileName}, ${android.size} bytes, verified)` : ''}.` : 'Android: not requested.',
    deployRequired ? `Deployment: ${deploy.status}${deploy.url ? ` (${deploy.url})` : ''}.` : 'Deployment: not requested.',
    archive ? `Source archive: ${archive.fileName} (${archive.size} bytes).` : 'Source archive was not created.',
  ];
  finishStep(jobId, 'delivery', 'done', `${parts.join(' ')}${reasons.length ? ` Reasons: ${reasons.join(' ')}` : ''}`);
  log(jobId, status === 'FAILED' ? 'error' : 'info', 'delivery', `Job finished with status ${statusLine}.${reasons.length ? ` ${reasons.join(' ')}` : ''}`);
  return result;
}

// ---------------- main executor ----------------

async function executeJob(jobId) {
  if (active.has(jobId)) return;
  active.add(jobId);
  try {
    const job = requireJob(jobId);
    if (job.status === 'cancelled') return;
    // A flag can arrive while this job waits in the queue. Handle it before doing any work.
    if (job.cancel_requested) {
      updateJob(jobId, { status: 'cancelled', cancel_requested: 0, pause_requested: 0 });
      log(jobId, 'warn', '', 'Job cancelled before it started. No files were written.');
      return;
    }
    if (job.status === 'paused' || job.pause_requested) {
      updateJob(jobId, { status: 'paused', pause_requested: 0 });
      log(jobId, 'warn', '', 'Job paused before it started. Press Resume to run it.');
      return;
    }
    updateJob(jobId, { status: 'running', error: null, pause_requested: 0, cancel_requested: 0 });
    const plan = parseJson(job.plan_json, {});
    let current = '';
    let result = parseJson(job.result_json, {});
    try {
      const steps = getSteps(jobId);
      for (const step of steps) {
        if (step.idx < 4 || step.status !== 'pending') continue;
        current = step.key;
        checkFlags(jobId);
        startStep(jobId, step.key);
        const fresh = requireJob(jobId);
        const freshPlan = parseJson(fresh.plan_json, plan);
        if (step.key === 'frontend') {
          const existing = loadAllFiles(jobId);
          if (existing.length === 0) {
            log(jobId, 'info', 'frontend', 'Calling the configured AI model to write the project files.');
            const gen = await generateProject({ job: fresh, plan: freshPlan, level: fresh.level });
            // Do not write files if pause or cancel arrived during the model call.
            checkFlags(jobId);
            await applyFiles(jobId, gen.files);
            updateJob(jobId, { model: gen.model, provider_name: gen.providerName });
            log(jobId, 'info', 'frontend', `AI generated ${gen.files.length} file(s) with ${gen.providerName || 'provider'} / ${gen.model || 'model'}.${gen.summary ? ` Summary: ${gen.summary}` : ''}`);
          } else {
            log(jobId, 'info', 'frontend', 'Reusing the project files already written for this job.');
          }
          refreshBuildSteps(jobId, freshPlan);
        } else if (step.key === 'backend' || step.key === 'database') {
          refreshBuildSteps(jobId, freshPlan);
        } else if (step.key === 'testing') {
          result.tests = await stepTesting(jobId, fresh, freshPlan);
        } else if (step.key === 'debugging') {
          result.tests = await stepDebugging(jobId, fresh, freshPlan, result.tests || { ok: false, errors: ['Testing did not run.'], commands: [] });
        } else if (step.key === 'android') {
          result.android = await stepAndroid(jobId, fresh, freshPlan, !!result.tests?.ok);
        } else if (step.key === 'deploy') {
          result.deploy = await stepDeploy(jobId, fresh, freshPlan, !!result.tests?.ok);
        } else if (step.key === 'delivery') {
          result = await stepDelivery(jobId, fresh, freshPlan, result.tests || { ran: false, ok: false, errors: ['Testing did not run.'], commands: [] }, !!result.tests?.ok, result.android || { status: 'skipped', detail: 'Not run.' }, result.deploy || { status: 'skipped', detail: 'Not run.' });
          current = '';
        }
      }
      current = '';
      const latest = requireJob(jobId);
      if (!['completed', 'partial', 'failed', 'cancelled'].includes(latest.status)) {
        const finalStatus = result.status === 'COMPLETE' ? 'completed' : result.status === 'PARTIAL' ? 'partial' : 'failed';
        updateJob(jobId, { status: finalStatus, pause_requested: 0, cancel_requested: 0 });
      }
    } catch (err) {
      if (err instanceof PausedError) {
        if (current) updateStep(jobId, current, { status: 'pending', detail: 'Paused by user. Press Resume to run this step again.', finished_at: null });
        updateJob(jobId, { status: 'paused', pause_requested: 0 });
        log(jobId, 'warn', current, 'Job paused by user.');
        return;
      }
      if (err instanceof CancelledError || requireJob(jobId).cancel_requested) {
        if (current) finishStep(jobId, current, 'pending', 'Cancelled by user before this step finished.');
        updateJob(jobId, { status: 'cancelled', cancel_requested: 0, pause_requested: 0 });
        log(jobId, 'warn', current, 'Job cancelled by user. Files written so far were kept.');
        return;
      }
      const message = err instanceof Error ? err.message : 'Unexpected builder error';
      const code = err instanceof AppError ? err.code : 'BUILDER_ERROR';
      if (current) finishStep(jobId, current, code === 'NO_PROVIDER' ? 'blocked' : 'failed', message);
      log(jobId, 'error', current, `Build stopped: ${message}`);
      const providerMissing = code === 'NO_PROVIDER';
      updateJob(jobId, { status: providerMissing ? 'blocked' : 'failed', error: message, pause_requested: 0, cancel_requested: 0 });
    }
  } finally {
    active.delete(jobId);
  }
}

function pump() {
  if (workerBusy) return;
  const next = queue.shift();
  if (next === undefined) return;
  workerBusy = true;
  executeJob(next)
    .catch(() => { /* executeJob handles its own errors */ })
    .finally(() => { workerBusy = false; pump(); });
}

export function enqueueJob(jobId) {
  if (!queue.includes(jobId) && !active.has(jobId)) queue.push(jobId);
  pump();
}

/** Start, resume or continue a job from its pending stages. */
export function startJob(jobId) {
  updateJob(jobId, { status: 'queued', error: null, pause_requested: 0, cancel_requested: 0 });
  enqueueJob(jobId);
}

/**
 * Retry a failed, partial, blocked or cancelled job.
 * A job that was cancelled before any stage ran goes back to plan approval.
 */
export function retryJob(jobId) {
  const job = requireJob(jobId);
  if (!['failed', 'partial', 'blocked', 'cancelled'].includes(job.status)) {
    throw new AppError('Only a failed, partial, blocked or cancelled build can be retried.', { code: 'BAD_JOB_STATE' });
  }
  const buildSteps = getSteps(jobId).filter((s) => s.idx >= 4);
  const neverStarted = buildSteps.every((s) => s.status === 'pending') && loadAllFiles(jobId).length === 0;
  updateJob(jobId, { error: null, pause_requested: 0, cancel_requested: 0 });
  if (neverStarted) {
    updateJob(jobId, { status: 'awaiting_approval' });
    log(jobId, 'info', '', 'Build returned to plan approval after retry. Press Approve to start.');
    return;
  }
  resetStepsForRetry(jobId);
  startJob(jobId);
}

export function isJobActive(jobId) {
  return active.has(jobId) || queue.includes(jobId);
}
