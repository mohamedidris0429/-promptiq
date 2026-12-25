import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import pathModule from 'node:path';

/** Run a tiny command and return { ok, version } or { ok:false }. Never throws. */
function probe(cmd, args = ['--version'], timeoutMs = 5000) {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
        if (err) return resolve({ ok: false });
        const text = `${stdout || ''} ${stderr || ''}`.trim().split('\n')[0].slice(0, 120);
        resolve({ ok: true, version: text });
      });
    } catch {
      resolve({ ok: false });
    }
  });
}

const npmCliCandidates = [
  pathModule.join(pathModule.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  pathModule.join(pathModule.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
];
const npmCli = npmCliCandidates.find((p) => fs.existsSync(p));

function firstExisting(paths) {
  return paths.find((p) => { try { return !!p && fs.existsSync(p); } catch { return false; } }) || null;
}

function parseJavaMajor(text) {
  const s = String(text || '');
  const m = s.match(/version "(\d+)(?:\.(\d+))?/i) || s.match(/(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  const first = Number(m[1]);
  return first === 1 ? Number(m[2] || 0) : first;
}

function listDir(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort(); } catch { return []; }
}

/** Find the Android SDK from environment variables or common install locations. */
function findAndroidHome() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const userProfile = process.env.USERPROFILE || process.env.HOME || os.homedir();
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    localAppData && pathModule.join(localAppData, 'Android', 'Sdk'),
    userProfile && pathModule.join(userProfile, 'AppData', 'Local', 'Android', 'Sdk'),
    userProfile && pathModule.join(userProfile, 'Android', 'Sdk'),
    pathModule.join(os.homedir(), 'Library', 'Android', 'sdk'),
    '/usr/lib/android-sdk',
  ].filter(Boolean);
  return firstExisting(candidates);
}

/** Find a bsdtar binary that can write ZIP archives (Windows ships one). */
function findZipBin() {
  const winTar = process.platform === 'win32' ? 'C:/Windows/System32/tar.exe' : null;
  return winTar && fs.existsSync(winTar) ? winTar : null;
}

let cache = null;

/** Detect real environment capabilities. Results are cached for 60 seconds. */
export async function detectCapabilities({ fresh = false } = {}) {
  if (cache && !fresh && Date.now() - cache.at < 60000) return cache.value;

  const javaHome = process.env.JAVA_HOME || '';
  const javaFromHome = javaHome ? pathModule.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java') : '';
  const javaCmd = fs.existsSync(javaFromHome) ? javaFromHome : 'java';
  const javacFromHome = javaHome ? pathModule.join(javaHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac') : '';
  const javacCmd = fs.existsSync(javacFromHome) ? javacFromHome : 'javac';

  const [node, npm, java, javac, tar, zipProbe] = await Promise.all([
    probe(process.execPath, ['--version']),
    npmCli ? probe(process.execPath, [npmCli, '--version']) : probe('npm', ['--version']),
    probe(javaCmd, ['-version']),
    probe(javacCmd, ['-version']),
    probe('tar', ['--version']),
    (() => { const bin = findZipBin(); return bin ? probe(bin, ['--version']) : Promise.resolve({ ok: false }); })(),
  ]);

  const androidHome = findAndroidHome();
  const sdkDirExists = !!androidHome;
  const platforms = androidHome ? listDir(pathModule.join(androidHome, 'platforms')) : [];
  const buildTools = androidHome ? listDir(pathModule.join(androidHome, 'build-tools')) : [];
  const sdkAdb = androidHome ? firstExisting([
    pathModule.join(androidHome, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'),
  ]) : null;
  const adb = sdkAdb ? await probe(sdkAdb, ['version']) : await probe('adb', ['version']);
  const javaMajor = java.ok ? parseJavaMajor(java.version) : null;
  const javaEnough = !!(java.ok && javaMajor !== null && javaMajor >= 17);
  const androidReady = javaEnough && sdkDirExists && platforms.length > 0 && buildTools.length > 0;

  const zipBin = findZipBin();
  const hasZip = !!zipBin && /bsdtar/i.test(zipProbe.version || '');

  const tokenNames = ['VERCEL_TOKEN', 'NETLIFY_AUTH_TOKEN', 'NETLIFY_SITE_ID', 'CLOUDFLARE_API_TOKEN', 'CF_ACCOUNT_ID', 'FIREBASE_TOKEN'];
  const deployment = {
    vercel: !!process.env.VERCEL_TOKEN,
    netlify: !!(process.env.NETLIFY_AUTH_TOKEN && process.env.NETLIFY_SITE_ID),
    cloudflare: !!(process.env.CLOUDFLARE_API_TOKEN && process.env.CF_ACCOUNT_ID),
    firebase: !!process.env.FIREBASE_TOKEN,
    configuredTokens: tokenNames.filter((n) => !!process.env[n]),
  };

  const missing = [
    !javaEnough && (java.ok ? `Java (JDK 17+; found version ${javaMajor || 'unknown'})` : 'Java (JDK 17+)'),
    !androidHome && 'Android SDK folder (install the Android SDK or set ANDROID_HOME)',
    androidHome && platforms.length === 0 && 'Android SDK platform (for example android-36)',
    androidHome && buildTools.length === 0 && 'Android SDK build-tools',
    !adb.ok && 'Android platform-tools / adb (needed to install on an emulator or device)',
  ].filter(Boolean);

  const value = {
    at: new Date().toISOString(),
    platform: process.platform,
    node: node.ok ? node.version : null,
    npm: npm.ok ? npm.version : null,
    archivers: { tar: tar.ok, zip: hasZip, zipBin: hasZip ? zipBin : null },
    commandPolicy: 'Only server-defined commands (node --check, node --test, npm install/test/build, tar/zip, capacitor/gradle, aapt2 verify and vercel CLI) can run. Commands suggested by the AI are never executed.',
    android: {
      ready: androidReady,
      java: java.ok ? java.version : null,
      javaMajor,
      javac: javac.ok ? javac.version : null,
      javaHome: javaHome || null,
      javaPath: java.ok ? javaCmd : null,
      androidHome: androidHome || null,
      sdkDirExists,
      platforms,
      buildTools,
      adb: adb.ok ? adb.version : null,
      missing,
      note: 'APK generation needs JDK 17+, the Android SDK (platform + build-tools) and network access for the first Gradle build. Without them, the Android stage is marked BLOCKED and no APK is produced.',
    },
    deployment: {
      ...deployment,
      anyConfigured: Object.values(deployment).some((v) => v === true),
      note: 'Automatic deployment needs a deployment token in the server environment. Tokens are never printed or sent to the browser.',
    },
    sandbox: {
      projectRoot: 'data/projects/job-<id>',
      env: 'Child processes get a minimal environment (PATH, HOME, TEMP, JAVA_HOME, ANDROID_HOME). PROMPTIQ secrets and API keys are not passed to generated code.',
      network: 'Generated projects may use the network only through explicit npm install or deploy commands.',
    },
  };
  cache = { at: Date.now(), value };
  return value;
}
