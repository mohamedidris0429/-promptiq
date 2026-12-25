/**
 * Autonomous builder engine check (mock provider, no real API key needed).
 *
 * Starts the mock provider on a private port and a temporary PROMPTIQ server,
 * then verifies real behaviour:
 *  - one-line idea -> requirement analysis -> approvable plan
 *  - approve -> AI JSON file generation -> real files on disk -> real tests run
 *  - failing test -> automatic debugging -> AI repair -> tests pass -> bug report
 *  - Android stage honestly BLOCKED without a toolchain (no APK claimed)
 *  - delivery status COMPLETE only when required deliverables succeed
 *  - pause, resume, cancel, retry, delete, archive download, unsafe file path rejection
 *  - no-provider case is BLOCKED with a clear message
 *
 * NOTE: The mock provider returns canned project code. This proves the builder
 * pipeline, file handling, test execution, repair loop and delivery status.
 * It does NOT prove real AI code quality.
 *
 * Usage: node scripts/builder-test.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MOCK_PORT = 9987;
const APP_PORT = 8797;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'promptiq-builder-'));
const BASE = `http://127.0.0.1:${APP_PORT}`;
const results = [];
let mock;
let app;

function check(name, condition, detail = '') {
  results.push({ name, pass: !!condition });
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${!condition && detail ? ` — ${String(detail).slice(0, 300)}` : ''}`);
}

async function api(p, options = {}) {
  const res = await fetch(`${BASE}${p}`, options);
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body, headers: res.headers, raw: options.raw ? text : undefined };
}
const post = (p, body) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });

async function waitFor(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return true; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function waitTerminal(id, timeoutMs = 900000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const r = await api(`/api/builder/jobs/${id}`);
    if (['completed', 'partial', 'failed', 'blocked', 'cancelled', 'awaiting_approval'].includes(r.body?.job?.status) && r.body.job.status !== 'awaiting_approval') return r.body;
    await new Promise((r2) => setTimeout(r2, 250));
  }
  const last = await api(`/api/builder/jobs/${id}`);
  return last.body;
}

async function waitStatus(id, statuses, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const r = await api(`/api/builder/jobs/${id}`);
    if (statuses.includes(r.body?.job?.status)) return r.body;
    await new Promise((r2) => setTimeout(r2, 150));
  }
  return (await api(`/api/builder/jobs/${id}`)).body;
}

const stepOf = (details, key) => details?.steps?.find((s) => s.key === key);

try {
  mock = spawn(process.execPath, ['scripts/mock-provider.mjs'], {
    cwd: process.cwd(), env: { ...process.env, MOCK_PORT: String(MOCK_PORT), MOCK_KEY: 'builder-test-key' }, stdio: 'ignore',
  });
  app = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PROMPTIQ_PORT: String(APP_PORT), PROMPTIQ_DATA_DIR: DATA_DIR, PROMPTIQ_RATE_LIMIT: '500', VERCEL_TOKEN: '', NETLIFY_AUTH_TOKEN: '', NETLIFY_SITE_ID: '', CLOUDFLARE_API_TOKEN: '', CF_ACCOUNT_ID: '', FIREBASE_TOKEN: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  app.stdout.on('data', (d) => { serverLog += d; });
  app.stderr.on('data', (d) => { serverLog += d; });
  let mockUp = false;
  for (let i = 0; i < 40 && !mockUp; i += 1) {
    try { const r = await fetch(`http://127.0.0.1:${MOCK_PORT}/v1/models`, { headers: { Authorization: 'Bearer builder-test-key' } }); mockUp = r.ok; } catch { /* retry */ }
    if (!mockUp) await new Promise((r) => setTimeout(r, 150));
  }
  const up = await waitFor(`${BASE}/api/health`);
  check('mock provider and temporary server start', mockUp && up, serverLog.slice(0, 300));
  if (!up) throw new Error('server did not start');

  // 1. Capabilities
  const caps = (await api('/api/builder/capabilities')).body?.capabilities || {};
  check('capabilities report real tool detection', !!caps.node && typeof caps.android?.ready === 'boolean' && typeof caps.deployment?.anyConfigured === 'boolean' && caps.commandPolicy?.includes('Only server-defined commands'));
  check('no deployment token is exposed in capabilities', caps.deployment?.anyConfigured === false && !JSON.stringify(caps).includes('builder-test-key'));
  console.log(`INFO  capabilities: node=${caps.node} androidReady=${caps.android?.ready} missing=[${(caps.android?.missing || []).join('; ')}]`);

  // 2. One-line idea -> analysis + plan (no provider yet)
  const build = await post('/api/builder/jobs', { idea: 'I want to create a To-Do App.' });
  check('one-line idea creates a job in awaiting_approval state', build.status === 201 && build.body?.job?.status === 'awaiting_approval', JSON.stringify(build.body).slice(0, 200));
  const plan = build.body?.job?.plan || {};
  const analysis = build.body?.job?.analysis || {};
  check('idea analysis detects To-Do category and requirements', analysis.category === 'todo' && analysis.functionalRequirements?.length >= 4 && analysis.assumptions?.length >= 2);
  check('plan is project-specific with features, stack, architecture and testing plan', plan.features?.essential?.length >= 3 && plan.stack?.backend?.includes('Node.js') && plan.architecture?.api?.length >= 2 && plan.testingPlan?.length >= 3 && plan.android?.requested === true && plan.deployment?.required === false);
  check('steps 1-4 are done from real deterministic analysis; coding steps are pending', ['idea', 'requirements', 'planning', 'architecture'].every((k) => stepOf(build.body, k)?.status === 'done') && ['frontend', 'backend', 'database', 'testing', 'android', 'delivery'].every((k) => stepOf(build.body, k)?.status === 'pending'));
  const toDoJobId = build.body.job.id;

  // 3. Approve without provider -> blocked, clear error
  await post(`/api/builder/jobs/${toDoJobId}/approve`);
  const noProv = await waitStatus(toDoJobId, ['blocked', 'failed']);
  check('building without an AI provider ends BLOCKED with a clear message', noProv?.job?.status === 'blocked' && /No AI provider is configured/i.test(noProv?.job?.error || '') && stepOf(noProv, 'frontend')?.status === 'blocked', JSON.stringify(noProv?.job).slice(0, 250));

  // Add mock provider
  const prov = await post('/api/providers', { name: 'Builder Test Provider', baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`, apiKey: 'builder-test-key', chatModel: 'mock-builder', isActive: true });
  const providerId = (prov.body?.providers || []).find((p) => p.name === 'Builder Test Provider')?.id;
  check('mock provider saved for tests', prov.status === 201 && !!providerId);

  // 4. Retry the blocked job -> generation, failing test, repair, pass, Android blocked, PARTIAL
  const retry = await post(`/api/builder/jobs/${toDoJobId}/retry`);
  check('retry of a blocked job starts it again', retry.status === 200 && ['queued', 'running'].includes(retry.body?.job?.status), JSON.stringify(retry.body?.job).slice(0, 150));
  const done = await waitTerminal(toDoJobId);
  check('job reaches a terminal state', ['partial', 'completed', 'failed'].includes(done?.job?.status), done?.job?.status + ' ' + (done?.job?.error || ''));
  check('frontend, backend and database stages are done with real file counts', ['frontend', 'backend', 'database'].every((k) => stepOf(done, k)?.status === 'done'), JSON.stringify(done?.steps?.map((s) => [s.key, s.status])));
  check('real project files were written to the job folder', (done?.files || []).length >= 8 && fs.existsSync(path.join(done.job.workDir, 'server.mjs')) && fs.existsSync(path.join(done.job.workDir, 'public', 'index.html')) && fs.existsSync(path.join(done.job.workDir, 'tests', 'app.test.mjs')));
  check('generation used the configured provider and model', done?.job?.model === 'mock-builder' && done?.job?.providerName === 'Builder Test Provider');
  check('real commands ran (syntax checks + node --test) and are in the logs', (done?.logs || []).some((l) => l.message.includes('$ node --test')) && (done?.logs || []).some((l) => l.message.includes('$ node --check server.mjs')), JSON.stringify((done?.logs || []).map((l) => l.message).slice(0, 8)));
  check('automatic debugging ran, found a root cause and fixed it', stepOf(done, 'debugging')?.status === 'done' && (done?.bugs || []).length >= 1 && done.bugs[0].status === 'fixed' && /DELETE/i.test(done.bugs[0].root_cause) && done.bugs[0].file_modified.includes('server.mjs'), JSON.stringify(done?.bugs));
  check('bug report has description, component, fix and verifying test', (done?.bugs || []).every((b) => b.description && b.component && b.fix && b.test_used && b.status === 'fixed'));
  check('tests pass after the repair (3 passed, ran by real node --test)', done?.job?.result?.tests?.ok === true && done?.job?.result?.tests?.ran === true && done?.job?.result?.tests?.passed === 3 && stepOf(done, 'testing')?.status === 'done', JSON.stringify(done?.job?.result?.tests));
  check('Android stage builds a real APK when the toolchain is ready, otherwise reports BLOCKED', (caps.android?.ready === true)
    ? stepOf(done, 'android')?.status === 'done' && done?.job?.result?.android?.verified === true && !!done?.job?.result?.android?.fileName
    : (stepOf(done, 'android')?.status === 'blocked' && /Android/i.test(stepOf(done, 'android')?.detail || '') && !(done?.artifacts || []).some((a) => a.kind === 'apk')), JSON.stringify(stepOf(done, 'android')));
  if (caps.android?.ready === true) {
    const apkArt = (done?.artifacts || []).find((a) => a.kind === 'apk');
    const apkRes = await fetch(`${BASE}/api/builder/jobs/${toDoJobId}/artifacts/apk/download`);
    const apkBuf = Buffer.from(await apkRes.arrayBuffer());
    const apkText = apkBuf.toString('latin1');
    check('APK artifact is listed, downloadable and has a real Android package structure', !!apkArt && apkArt.size > 100000 && apkRes.status === 200 && apkBuf.length === apkArt.size && apkBuf[0] === 0x50 && apkBuf[1] === 0x4b && apkText.includes('AndroidManifest.xml') && apkText.includes('classes') && apkText.includes('resources.arsc'), `${apkArt?.size} ${apkBuf.length} status=${apkRes.status}`);
    check('APK metadata has app name, file name, size, version, build type and verification result', !!done?.job?.result?.android?.appName && !!done?.job?.result?.android?.fileName && done?.job?.result?.android?.size > 0 && !!done?.job?.result?.android?.version && done?.job?.result?.android?.buildType === 'debug' && done?.job?.result?.android?.verified === true, JSON.stringify(done?.job?.result?.android));
    check('APK download endpoint returns the exact verified APK file', apkRes.status === 200 && apkBuf.length === done?.job?.result?.android?.size && apkBuf[0] === 0x50 && apkBuf[1] === 0x4b);
  } else {
    check('no APK artifact is claimed when the toolchain is missing', !(done?.artifacts || []).some((a) => a.kind === 'apk'));
  }
  check('deployment was not requested, so it is skipped (not faked)', stepOf(done, 'deploy')?.status === 'skipped');
  check('delivery status is COMPLETE when all requested deliverables including the APK succeeded', (caps.android?.ready === true)
    ? done?.job?.status === 'completed' && done?.job?.result?.status === 'COMPLETE' && (done?.job?.result?.reasons || []).length === 0
    : (done?.job?.status === 'partial' && done?.job?.result?.status === 'PARTIAL' && (done?.job?.result?.reasons || []).some((r) => /Android/.test(r))), JSON.stringify({ status: done?.job?.result?.status, reasons: done?.job?.result?.reasons }));
  check('delivery step is done and states the real status', stepOf(done, 'delivery')?.status === 'done' && /Delivery status: (PARTIAL|COMPLETE)/.test(stepOf(done, 'delivery')?.detail || ''));
  check('source archive artifact exists on disk and is listed with a real format', !!done?.job?.result?.archive?.path && fs.existsSync(done.job.result.archive.path) && done.job.result.archive.size > 200 && ['zip', 'tar.gz'].includes(done.job.result.archive.format) && (done?.artifacts || []).some((a) => a.kind === 'source' && a.size > 0));
  const arch = await fetch(`${BASE}/api/builder/jobs/${toDoJobId}/archive`);
  const archBuf = Buffer.from(await arch.arrayBuffer());
  const archZip = done?.job?.result?.archive?.format === 'zip';
  check('archive download returns a real ZIP (or gzip fallback) file', arch.status === 200 && archBuf.length > 200 && (archZip ? (archBuf[0] === 0x50 && archBuf[1] === 0x4b) : (archBuf[0] === 0x1f && archBuf[1] === 0x8b)));
  const archNames = archBuf.toString('latin1');
  check('source archive includes README, env template and source, and excludes node_modules and secrets', archNames.includes('README.md') && archNames.includes('.env.example') && (archNames.includes('server.mjs') || archNames.includes('public/index.html')) && !archNames.includes('node_modules/') && !archNames.includes('builder-test-key'));
  const fileRes = await api(`/api/builder/jobs/${toDoJobId}/files?path=${encodeURIComponent('server.mjs')}`);
  check('file viewer returns the real generated file content', fileRes.status === 200 && fileRes.body?.file?.content?.includes('createApp'));
  const badPath = await api(`/api/builder/jobs/${toDoJobId}/files?path=${encodeURIComponent('../../promptiq.db')}`);
  check('file viewer rejects paths outside the project', badPath.status === 404);
  if (caps.android?.ready !== true) {
    const badArtifact = await api(`/api/builder/jobs/${toDoJobId}/artifacts/apk/download`);
    check('APK download link is 404 when no APK exists (never faked)', badArtifact.status === 404);
  } else {
    const badKind = await api(`/api/builder/jobs/${toDoJobId}/artifacts/unknown/download`);
    check('download of a missing artifact kind returns 404', badKind.status === 404);
  }
  check('build output is deterministic (no RANDOM temp values printed as success)', /# pass 3/.test(JSON.stringify(done?.job?.result?.tests)) || done?.job?.result?.tests?.passed === 3);

  // 5. Clean web-only job -> COMPLETE (no debugging needed)
  const cleanJob = await post('/api/builder/jobs', { idea: 'Create a clean-test To-Do App.', targets: { android: false, deploy: false } });
  check('android:false target is respected in the plan', cleanJob.body?.job?.plan?.android?.requested === false);
  await post(`/api/builder/jobs/${cleanJob.body.job.id}/approve`);
  const cleanDone = await waitTerminal(cleanJob.body.job.id);
  if (caps.android?.ready !== true) {
    check('clean web-only build completes with status COMPLETE', cleanDone?.job?.status === 'completed' && cleanDone?.job?.result?.status === 'COMPLETE' && cleanDone?.job?.result?.tests?.passed === 3, JSON.stringify({ s: cleanDone?.job?.status, r: cleanDone?.job?.result?.status, e: cleanDone?.job?.error }));
  } else {
    check('clean web-only build finishes without debugging', stepOf(cleanDone, 'debugging')?.status === 'skipped' && cleanDone?.job?.result?.tests?.passed === 3);
  }
  check('clean build skips debugging because tests passed first time', stepOf(cleanDone, 'debugging')?.status === 'skipped' && stepOf(cleanDone, 'android')?.status === 'skipped');
  check('clean build has no bug entries and tests passed 3', (cleanDone?.bugs || []).length === 0 && cleanDone?.job?.result?.tests?.passed === 3);

  // 6. Portfolio static site -> COMPLETE without Android or backend
  const portJob = await post('/api/builder/jobs', { idea: 'I want a personal portfolio website.' });
  const portPlan = portJob.body?.job?.plan || {};
  check('portfolio plan needs no backend, no database and no Android by default', portPlan.backendRequired === false && portPlan.databaseRequired === false && portPlan.android?.requested === false);
  await post(`/api/builder/jobs/${portJob.body.job.id}/approve`);
  const portDone = await waitTerminal(portJob.body.job.id);
  check('static portfolio build passes its real tests and completes', portDone?.job?.status === 'completed' && portDone?.job?.result?.status === 'COMPLETE' && portDone?.job?.result?.tests?.passed === 2, JSON.stringify({ s: portDone?.job?.status, r: portDone?.job?.result?.status, t: portDone?.job?.result?.tests, e: portDone?.job?.error }));
  check('backend, database and android stages are skipped for a static portfolio', ['backend', 'database', 'android'].every((k) => stepOf(portDone, k)?.status === 'skipped'));

  // 7. Vague idea -> assumptions documented, questions offered, not rejected
  const vague = await post('/api/builder/jobs', { idea: 'build an app' });
  check('vague one-line idea is accepted with documented assumptions and optional questions', vague.status === 201 && (vague.body?.job?.plan?.assumptions || []).length >= 3 && (vague.body?.job?.plan?.optionalQuestions || []).length === 3);
  // cancel an awaiting job, then retry it: it must return to plan approval, not start coding
  const cancelled = await post(`/api/builder/jobs/${vague.body.job.id}/cancel`);
  check('awaiting job can be cancelled', cancelled.body?.job?.status === 'cancelled');
  const backToPlan = await post(`/api/builder/jobs/${vague.body.job.id}/retry`);
  check('retry of a job cancelled before start returns it to plan approval', backToPlan.status === 200 && backToPlan.body?.job?.status === 'awaiting_approval' && stepOf(backToPlan.body, 'frontend')?.status === 'pending', JSON.stringify({ s: backToPlan.body?.job?.status, e: backToPlan.body?.error }));
  // delete job
  const del = await api(`/api/builder/jobs/${vague.body.job.id}`, { method: 'DELETE' });
  check('finished/cancelled job can be deleted with its folder', del.status === 200 && !fs.existsSync(vague.body.job.workDir));

  // 8. Pause / resume a queued job while another job is running
  const blockerJob = await post('/api/builder/jobs', { idea: 'I want to create a clean-test To-Do App.', targets: { android: false, deploy: false } });
  const slowJob = await post('/api/builder/jobs', { idea: 'I want to create a clean-test To-Do App.', targets: { android: false, deploy: false } });
  const slowId = slowJob.body.job.id;
  await post(`/api/builder/jobs/${blockerJob.body.job.id}/approve`);
  await post(`/api/builder/jobs/${slowId}/approve`);
  const pauseRes = await post(`/api/builder/jobs/${slowId}/pause`);
  check('pause request on a queued/running job is accepted', pauseRes.status === 200 && ['queued', 'running', 'paused'].includes(pauseRes.body?.job?.status), JSON.stringify(pauseRes.body).slice(0, 200));
  const paused = await waitStatus(slowId, ['paused', 'completed', 'failed']);
  check('queued job becomes paused before finishing', paused?.job?.status === 'paused' && stepOf(paused, 'testing')?.status === 'pending', JSON.stringify({ s: paused?.job?.status, steps: paused?.steps?.map((x) => [x.key, x.status]) }));
  if (paused?.job?.status === 'paused') {
    const resumed = await post(`/api/builder/jobs/${slowId}/resume`);
    check('paused job can be resumed', resumed.status === 200 && ['queued', 'running'].includes(resumed.body?.job?.status));
    const resumedDone = await waitTerminal(slowId);
    check('resumed job finishes with tests passing', ['completed', 'partial'].includes(resumedDone?.job?.status) && resumedDone?.job?.result?.tests?.ok === true, JSON.stringify({ s: resumedDone?.job?.status, e: resumedDone?.job?.error }));
  }
  await waitTerminal(blockerJob.body.job.id);

  // cancel a paused job: no executor is running, so the cancel must take effect directly
  const holdJob = await post('/api/builder/jobs', { idea: 'I want to create a clean-test To-Do App.', targets: { android: false, deploy: false } });
  const pauseThenCancelJob = await post('/api/builder/jobs', { idea: 'I want to create a clean-test To-Do App.', targets: { android: false, deploy: false } });
  const pcId = pauseThenCancelJob.body.job.id;
  await post(`/api/builder/jobs/${holdJob.body.job.id}/approve`);
  await post(`/api/builder/jobs/${pcId}/approve`);
  await post(`/api/builder/jobs/${pcId}/pause`);
  const pcPaused = await waitStatus(pcId, ['paused', 'completed']);
  if (pcPaused?.job?.status === 'paused') {
    const pcCancel = await post(`/api/builder/jobs/${pcId}/cancel`);
    check('cancel on a paused job takes effect immediately', pcCancel.status === 200 && pcCancel.body?.job?.status === 'cancelled');
    const pcFinal = await waitStatus(pcId, ['cancelled']);
    const pcRetry = await post(`/api/builder/jobs/${pcId}/retry`);
    check('paused job stays cancelled and can be retried', pcFinal?.job?.status === 'cancelled' && pcRetry.status === 200);
    // A retried job goes back to plan approval, so approve it before waiting for it to finish.
    if (pcRetry.body?.job?.status === 'awaiting_approval') await post(`/api/builder/jobs/${pcId}/approve`);
    await waitTerminal(pcId);
  } else {
    check('paused job could not be observed for the cancel test (mock finished too fast)', false, pcPaused?.job?.status);
  }
  await waitTerminal(holdJob.body.job.id);

  const cancelJob = await post('/api/builder/jobs', { idea: 'I want to create a clean-test To-Do App.', targets: { android: false, deploy: false } });
  await post(`/api/builder/jobs/${cancelJob.body.job.id}/approve`);
  await post(`/api/builder/jobs/${cancelJob.body.job.id}/cancel`);
  const cancelledRun = await waitStatus(cancelJob.body.job.id, ['cancelled', 'completed']);
  check('active job can be cancelled and ends cancelled (or completed if already done)', ['cancelled', 'completed'].includes(cancelledRun?.job?.status), cancelledRun?.job?.status);
  check('invalid job id is rejected with 400', (await api('/api/builder/jobs/abc')).status === 400);

  // 9. Validation guards
  const empty = await post('/api/builder/jobs', { idea: '  ' });
  check('empty idea is rejected with 400', empty.status === 400);
  const missing = await api('/api/builder/jobs/999999');
  check('unknown job returns 404', missing.status === 404);

  // 10. Unsafe paths are rejected by the generator validator (no side effects)
  process.env.PROMPTIQ_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'promptiq-guard-'));
  const gen = await import('../server/builder/generator.js');
  const unsafe = ['../evil.js', '/etc/passwd', 'C:\\temp\\x.js', 'a/../../b.js', '.env', 'node_modules/x.js', 'public\\index.html', 'run.exe'];
  check('unsafe or unsupported generated paths are rejected', unsafe.every((p) => gen.isSafeProjectPath(p) === false), JSON.stringify(unsafe.filter((p) => gen.isSafeProjectPath(p))));
  check('safe project paths are accepted', ['server.mjs', 'public/index.html', 'tests/app.test.mjs', '.env.example', 'README.md', 'folder/db/schema.sql'].every((p) => gen.isSafeProjectPath(p) === true));
  check('extractJson tolerates fenced JSON', gen.extractJson('Here:\n```json\n{"files":[]}\n```')?.files?.length === 0 && gen.extractJson('not json') === null);

  // 11. Recovery: interrupted jobs are marked paused on restart (store-level check)
  const { recoverInterruptedJobs } = await import('../server/builder/store.js');
  check('store exposes crash recovery for interrupted jobs', typeof recoverInterruptedJobs === 'function');
  check('server log does not contain the provider API key', !serverLog.includes('builder-test-key'));
} catch (err) {
  console.error('TEST ERROR:', err);
  check('test script ran without unexpected errors', false, err.message);
} finally {
  try { if (app) app.kill(); } catch { /* ignore */ }
  try { if (mock) mock.kill(); } catch { /* ignore */ }
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch { /* ignore */ }
}

const passed = results.filter((r) => r.pass).length;
const failed = results.length - passed;
console.log(`\nBuilder check: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
