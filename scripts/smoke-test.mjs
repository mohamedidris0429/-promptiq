/**
 * End-to-end API smoke test for PROMPTIQ.
 * Starts the mock provider, then exercises the real backend over HTTP.
 * Usage: node scripts/smoke-test.mjs   (PROMPTIQ server must be running on BASE_URL)
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8787';
const MOCK_PORT = 9999;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
const failures = [];

function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; failures.push(name); console.log(`  FAIL  ${name} ${extra}`); }
}

async function req(method, p, body, headers = {}) {
  const opts = { method, headers: { ...headers } };
  if (body instanceof FormData) opts.body = body;
  else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const res = await fetch(BASE + p, opts);
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, ct };
}

const MOCK_KEY = 'mock-good-key';
const mock = spawn(process.execPath, [path.join(__dirname, 'mock-provider.mjs')], { stdio: 'pipe', env: { ...process.env, MOCK_KEY } });
mock.stdout.on('data', () => {});
mock.stderr.on('data', (d) => console.error('[mock]', String(d)));
await sleep(700);

try {
  console.log('\n== Health and frontend ==');
  let r = await req('GET', '/api/health');
  check('GET /api/health returns ok', r.status === 200 && r.data.ok === true);
  r = await req('GET', '/');
  check('GET / serves the built frontend (HTML)', r.data.includes('PROMPTIQ') && r.data.includes('<div id="root">'), `status=${r.status}`);
  r = await req('GET', '/generator');
  check('SPA route /generator falls back to index.html', r.data.includes('<div id="root">'));
  r = await req('GET', '/api/nope');
  check('Unknown API route returns JSON 404', r.status === 404 && r.data?.error?.code === 'NOT_FOUND');

  console.log('\n== Provider configuration ==');
  r = await req('GET', '/api/ai/status');
  const hadProviderBefore = r.data.route.configured;
  r = await req('POST', '/api/providers/test', { baseUrl: 'http://127.0.0.1:9999/v1', apiKey: 'bad-key', model: 'mock-chat' });
  check('Invalid API key is reported as a failed connection', r.data.ok === false, JSON.stringify(r.data));
  r = await req('POST', '/api/providers/test', { baseUrl: 'http://127.0.0.1:9999/v1', apiKey: MOCK_KEY, model: 'mock-chat' });
  check('Good connection test passes with mock provider', r.status === 200 && r.data.ok === true && r.data.chatOk === true, JSON.stringify(r.data));
  r = await req('POST', '/api/providers/test', { baseUrl: 'not-a-url', apiKey: MOCK_KEY, model: 'mock-chat' });
  check('Bad base URL is rejected', r.status === 400);
  r = await req('POST', '/api/providers/test', { baseUrl: 'http://127.0.0.1:9999/v1', apiKey: MOCK_KEY, model: 'nonexistent-model' });
  check('Unknown model in connection test returns a clear failure', r.data.ok === false || r.data.modelFound === false, JSON.stringify(r.data));

  r = await req('POST', '/api/providers', { name: 'Smoke Mock', baseUrl: 'http://127.0.0.1:9999/v1', apiKey: MOCK_KEY, chatModel: 'mock-chat', visionModel: 'mock-vision', sttModel: 'mock-stt', ttsModel: 'mock-tts', ttsVoice: 'alloy', isActive: true });
  check('Create provider returns 201', r.status === 201, JSON.stringify(r.data));
  const providerId = r.data.id;
  const pub = r.data.providers.find((p) => p.id === providerId);
  check('Listed provider masks the API key', pub.keyMasked.endsWith('key') && !JSON.stringify(r.data).includes(MOCK_KEY));
  check('Provider has all capabilities', pub.capabilities.chat && pub.capabilities.vision && pub.capabilities.stt && pub.capabilities.tts);
  r = await req('GET', '/api/ai/status');
  check('Status shows configured route', r.data.route.configured === true && r.data.route.chatModel === 'mock-chat' && r.data.route.hasStt === true);

  console.log('\n== Prompt generation ==');
  r = await req('POST', '/api/ai/prompt/generate', { input: 'hi', language: 'auto', mode: 'balanced' });
  check('Very short input asks clarification questions', r.data.needsClarification === true && Array.isArray(r.data.questions));
  const tanglish = 'Bro, enakku oru website create pannanum. Athula login system and AI voice assistant venum.';
  r = await req('POST', '/api/ai/prompt/generate', { input: tanglish, language: 'auto', mode: 'balanced' });
  check('Tanglish website request generates output', typeof r.data.output === 'string' && r.data.output.includes('Optimized AI Prompt'), JSON.stringify(r.data).slice(0, 300));
  check('Intent detected as website', r.data.meta?.intent?.id === 'website', r.data.meta?.intent?.id);
  check('Relevant skills activated (frontend/backend/voice)', ['Frontend Development', 'Backend Development', 'Voice AI Engineering'].every((s) => r.data.meta?.skills?.includes(s)), JSON.stringify(r.data.meta?.skills));
  check('Quality validation returned a score', typeof r.data.meta?.quality?.score === 'number');
  const genId = r.data.promptId;
  check('Generation auto-saved history and returned promptId', typeof genId === 'number' && genId > 0);

  r = await req('POST', '/api/ai/prompt/generate', { input: tanglish, language: 'auto', mode: 'balanced', action: 'improve', previousOutput: 'old output' });
  check('Transform action (improve) returns new output', r.data.output?.includes('Transformed version'), JSON.stringify(r.data).slice(0, 200));
  r = await req('POST', '/api/ai/prompt/generate', { input: tanglish, language: 'auto', mode: 'balanced', action: 'improve', previousOutput: '' });
  check('Transform without previous output is rejected', r.status === 400 && r.data?.error?.code === 'NO_PREVIOUS_OUTPUT');
  r = await req('POST', '/api/ai/prompt/generate', { input: 'x'.repeat(20001) });
  check('Oversized input is rejected', r.status === 400 && r.data?.error?.code === 'INPUT_TOO_LONG');

  console.log('\n== Planner and research ==');
  r = await req('POST', '/api/ai/planner/plan', { module: 'planner', input: 'A college bus tracking system with a driver app, student app and admin dashboard', mode: 'balanced', language: 'english' });
  check('Project planner returns 19-section plan', r.data.output?.includes('## 19. Future Improvements'), JSON.stringify(r.data).slice(0, 200));
  check('Planner auto-saved with module planner', typeof r.data.promptId === 'number');
  r = await req('POST', '/api/ai/planner/plan', { module: 'app', input: 'Build a full-stack notes app with React, Express and SQLite. Users can sign up, log in and manage notes.', mode: 'balanced', language: 'english', appDevLevel: 'beginner' });
  check('App planner returns Stage A, B and C', ['Stage A', 'Stage B', 'Stage C'].every((s) => r.data.output?.includes(s)), JSON.stringify(r.data).slice(0, 200));
  check('App planner marks level in meta', r.data.meta?.level === 'beginner');
  r = await req('POST', '/api/ai/research', { input: 'Research how speech recognition handles Tamil-English code-switching.', mode: 'quick', language: 'english' });
  check('Research assistant returns output', r.data.output?.includes('Optimized Research Prompt'), JSON.stringify(r.data).slice(0, 200));

  console.log('\n== Image analyzer ==');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  let form = new FormData();
  form.append('image', new Blob([png], { type: 'image/png' }), 'test.png');
  form.append('note', 'Create an image prompt inspired by this');
  form.append('purpose', 'auto');
  r = await req('POST', '/api/ai/image/analyze', form);
  check('Valid PNG image is analyzed (Output A and B)', r.status === 200 && r.data.output?.includes('Output A') && r.data.output?.includes('Output B'), JSON.stringify(r.data).slice(0, 200));
  check('Image result saved with image module', typeof r.data.promptId === 'number');
  form = new FormData();
  form.append('image', new Blob([Buffer.from('this is not an image at all, just text')], { type: 'image/png' }), 'fake.png');
  r = await req('POST', '/api/ai/image/analyze', form);
  check('Fake image (wrong signature) is rejected with 415', r.status === 415 && r.data?.error?.code === 'INVALID_IMAGE', `${r.status} ${JSON.stringify(r.data)}`);
  form = new FormData();
  form.append('image', new Blob([Buffer.from('GIF89a....')], { type: 'image/gif' }), 'a.gif');
  r = await req('POST', '/api/ai/image/analyze', form);
  check('GIF is rejected', r.status === 415);
  r = await req('POST', '/api/ai/image/analyze', new FormData());
  check('Missing image is rejected', r.status === 400 && r.data?.error?.code === 'NO_IMAGE');

  console.log('\n== Voice: STT and TTS ==');
  form = new FormData();
  form.append('audio', new Blob([Buffer.alloc(3000, 1)], { type: 'audio/webm' }), 'recording.webm');
  form.append('language', 'auto');
  r = await req('POST', '/api/ai/voice/transcribe', form);
  check('Audio transcription returns text', r.status === 200 && r.data.text?.includes('website create pannanum'), JSON.stringify(r.data).slice(0, 200));
  form = new FormData();
  form.append('audio', new Blob([Buffer.alloc(100, 1)], { type: 'audio/webm' }), 'recording.webm');
  r = await req('POST', '/api/ai/voice/transcribe', form);
  check('Too short/empty audio is rejected', r.status === 400 && r.data?.error?.code === 'EMPTY_AUDIO', JSON.stringify(r.data));
  r = await req('POST', '/api/ai/voice/speak', { input: 'Hello from PROMPTIQ' });
  check('TTS returns audio bytes', r.status === 200 && r.ct.includes('audio/mpeg') && r.data.length > 100, `status=${r.status} ct=${r.ct}`);
  r = await req('POST', '/api/ai/voice/speak', { input: '' });
  check('TTS with empty input is rejected', r.status === 400);

  console.log('\n== Prompt storage, versions and saving ==');
  r = await req('GET', '/api/prompts?filter=history&limit=5');
  check('History lists items', r.status === 200 && r.data.items.length > 0 && r.data.total >= 4);
  r = await req('PUT', `/api/prompts/${genId}`, { isSaved: true });
  check('Save prompt sets isSaved', r.data.item?.isSaved === true);
  r = await req('GET', '/api/prompts?filter=saved&limit=10');
  check('Saved list contains the prompt', r.data.items.some((i) => i.id === genId));
  r = await req('PUT', `/api/prompts/${genId}`, { output: 'Edited output text' });
  check('Edit stores new output', r.data.item?.output === 'Edited output text');
  r = await req('GET', `/api/prompts/${genId}`);
  check('Edit created a previous version', r.data.versions.length >= 1);
  const vId = r.data.versions[0].id;
  r = await req('GET', `/api/prompts/${genId}/versions/${vId}`);
  check('Previous version content is retrievable', r.data.version.output.includes('Optimized AI Prompt'));
  r = await req('GET', '/api/prompts?filter=history&q=Edited');
  check('Search finds the edited prompt', r.data.items.some((i) => i.id === genId));
  r = await req('DELETE', `/api/prompts/${genId}`);
  check('Delete prompt works', r.data.ok === true);
  r = await req('GET', `/api/prompts/${genId}`);
  check('Deleted prompt returns 404', r.status === 404);

  console.log('\n== Settings persistence ==');
  r = await req('PUT', '/api/ai/settings', { silenceMs: 2500, sttEngine: 'browser', ttsEnabled: false });
  check('Preferences update', r.data.preferences.silenceMs === 2500 && r.data.preferences.sttEngine === 'browser' && r.data.preferences.ttsEnabled === false);
  r = await req('GET', '/api/ai/settings');
  check('Preferences are persisted', r.data.preferences.silenceMs === 2500);
  r = await req('PUT', '/api/ai/settings', { silenceMs: 99999, sttEngine: 'weird' });
  check('Out-of-range settings are clamped/sanitized', r.data.preferences.silenceMs === 5000 && r.data.preferences.sttEngine === 'auto');
  await req('PUT', '/api/ai/settings', { silenceMs: 1800, sttEngine: 'auto', ttsEnabled: true });

  console.log('\n== Provider update, delete and error handling ==');
  r = await req('PUT', `/api/providers/${providerId}`, { name: 'Smoke Mock 2', baseUrl: 'http://127.0.0.1:9999/v1', apiKey: '', chatModel: 'mock-chat', visionModel: 'mock-vision', sttModel: 'mock-stt', ttsModel: 'mock-tts', isActive: true });
  check('Update provider without re-entering the key keeps the key', r.status === 200 && r.data.providers.find((p) => p.id === providerId).hasKey === true);
  r = await req('POST', '/api/providers/test', { providerId, baseUrl: 'http://127.0.0.1:9999/v1', model: 'mock-chat' });
  check('Connection test with stored key works', r.data.ok === true, JSON.stringify(r.data));
  r = await req('GET', '/api/prompts/999999');
  check('Missing prompt returns 404 JSON', r.status === 404 && r.data?.error?.code === 'NOT_FOUND');

  // Cleanup: restore previous provider state if the test created the only one
  if (!hadProviderBefore) {
    await req('DELETE', `/api/providers/${providerId}`);
    r = await req('POST', '/api/ai/prompt/generate', { input: 'Build a simple calculator app with React' });
    check('After provider deletion, generate explains that no provider is configured', r.status === 400 && r.data?.error?.code === 'NO_PROVIDER', JSON.stringify(r.data));
    r = await req('GET', '/api/providers');
    check('Provider deletion removed the provider', r.data.providers.length === 0);
  }
} catch (err) {
  fail++;
  failures.push('Unexpected exception');
  console.error('Unexpected test error:', err);
} finally {
  mock.kill();
}

console.log(`\n==== RESULT: ${pass} passed, ${fail} failed ====`);
if (failures.length) console.log('Failed:', failures.join(' | '));
process.exit(fail ? 1 : 0);
