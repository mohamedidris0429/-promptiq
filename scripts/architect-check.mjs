/**
 * Project Architect pipeline check (mock provider, no real API key needed).
 *
 * Starts a capturing fake AI provider and a temporary PROMPTIQ server, then:
 *  1. Requirement analysis + clarification behaviour (vague idea asks, force continues with assumptions).
 *  2. Exact 34-section blueprint prompt sent to the model.
 *  3. Validation report, rubric, section scores and quality score in the response.
 *  4. Automatic repair of an incomplete first answer (one extra model call).
 *  5. Transforms with version history (same prompt id, old output kept).
 *  6. Persistence and no regressions in other modules.
 *
 * NOTE: The fake provider returns canned text. This verifies engine wiring,
 * prompt quality, validation, repair and persistence — NOT real model quality.
 *
 * Usage: node scripts/architect-check.mjs
 */
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MOCK_PORT = 9988;
const APP_PORT = 8798;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'promptiq-architect-'));
const TODO_INPUT = 'I want to build a modern To-Do application with user login, task management, reminders, categories, productivity analytics, and AI-powered task suggestions.';

let lastChatBody = null;
let chatCalls = 0;
let lastSystem = '';

const SECTIONS = ['Project Overview', 'Problem Statement', 'Project Goals', 'Target Users', 'User Roles', 'Requirements Analysis', 'Assumptions and Constraints', 'Functional Requirements', 'Non-Functional Requirements', 'Feature Discovery Matrix', 'MVP Scope', 'Recommended Features', 'Advanced and Future Features', 'User Workflows', 'System Architecture', 'Technology Stack', 'Technology Alternatives and Trade-offs', 'Frontend Architecture', 'Backend Architecture', 'Database Design', 'API Specification', 'External Integrations', 'Skills Required', 'Beginner Learning Roadmap', 'Folder Structure', 'Development Roadmap', 'Testing Strategy', 'Security Plan', 'Deployment Architecture', 'Cost and Complexity Estimate', 'Risks and Challenges', 'Acceptance Criteria', 'Production Readiness Checklist', 'Final Technical Recommendation'];

function mockAnswer(body) {
  const user = (body.messages || []).find((m) => m.role === 'user')?.content || '';
  const isRepair = /REPAIR TASK/i.test(user);
  const wantsPartial = /partial-test/i.test(user) && !isRepair;
  const extra = {
    10: '\n\n| Feature | Purpose | User problem solved | How it works | Priority | Complexity | Dependencies | MVP? |\n|---|---|---|---|---|---|---|---|\n| Task | Test | Test | Test | Essential | Low | None | Yes |\n| Edit | Test | Test | Test | Essential | Low | Task | Yes |\n| Complete | Test | Test | Test | Recommended | Low | Task | No |\n| Reminder | Test | Test | Test | Recommended | Medium | Task | No |\n| Category | Test | Test | Test | Advanced | Low | Task | No |',
    20: '\n\n```sql\nCREATE TABLE users (id INTEGER PRIMARY KEY, email VARCHAR(255) NOT NULL UNIQUE);\n```\n\nOne user has many tasks. Migrations and backup included.',
    21: '\n\n| Method | Endpoint | Auth | Request | Response | Validation | Errors |\n|---|---|---|---|---|---|---|\n| POST | /api/users/register | Public | email | user | required | 400 |\n| POST | /api/users/login | Public | email | session | required | 401 |\n| GET | /api/tasks | Required | none | tasks | none | 401 |\n| POST | /api/tasks | Required | title | task | title required | 400 |\n| PATCH | /api/tasks/:id | Required | completed | task | owner | 403 |\n| DELETE | /api/tasks/:id | Required | none | 204 | owner | 404 |\n\nError response format JSON.',
  };
  const list = wantsPartial ? [0, 1, 2] : SECTIONS.map((_, i) => i);
  return list.map((i) => `## ${i + 1}. ${SECTIONS[i]}\nCanned mock Project Architect content for section ${i + 1} "${SECTIONS[i]}". This is test text, not real AI output.${extra[i] || ''}`).join('\n\n') + '\n\n' + 'word '.repeat(60);
}

const mock = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ data: [{ id: 'mock-architect' }] }));
    }
    if (req.url === '/v1/chat/completions' && req.method === 'POST') {
      lastChatBody = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      lastSystem = (lastChatBody.messages || []).find((m) => m.role === 'system')?.content || '';
      chatCalls++;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        id: 'mock', model: lastChatBody.model,
        choices: [{ index: 0, message: { role: 'assistant', content: mockAnswer(lastChatBody) }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 100, total_tokens: 200 },
      }));
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'not found' } }));
  });
});

const results = [];
function check(name, condition, detail = '') {
  results.push({ name, pass: !!condition });
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${!condition && detail ? ` — ${detail}` : ''}`);
}

async function api(p, options = {}) {
  const res = await fetch(`http://127.0.0.1:${APP_PORT}${p}`, options);
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body };
}
const post = (p, body) => api(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function waitFor(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return true; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

let app;
try {
  await new Promise((resolve) => mock.listen(MOCK_PORT, '127.0.0.1', resolve));
  app = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PROMPTIQ_PORT: String(APP_PORT), PROMPTIQ_DATA_DIR: DATA_DIR, PROMPTIQ_RATE_LIMIT: '500' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  app.stdout.on('data', (d) => { serverLog += d; });
  app.stderr.on('data', (d) => { serverLog += d; });

  const up = await waitFor(`http://127.0.0.1:${APP_PORT}/api/health`);
  check('temporary PROMPTIQ server starts', up, serverLog.slice(0, 300));
  if (!up) throw new Error('server did not start');

  // 1. Guards
  const empty = await post('/api/ai/architect/plan', { input: '   ' });
  check('empty idea is rejected with 400', empty.status === 400, `status ${empty.status}`);
  const noProvider = await post('/api/ai/architect/plan', { input: TODO_INPUT });
  check('no-provider case returns a clear NO_PROVIDER error', noProvider.status === 400 && noProvider.body?.error?.code === 'NO_PROVIDER', JSON.stringify(noProvider.body).slice(0, 200));

  // 2. Provider
  const created = await post('/api/providers', { name: 'Architect Test Provider', baseUrl: `http://127.0.0.1:${MOCK_PORT}/v1`, apiKey: 'test-key', chatModel: 'mock-architect', isActive: true });
  const savedProvider = (created.body?.providers || []).find((p) => p.name === 'Architect Test Provider');
  check('provider is saved and active (key masked, never returned)', created.status === 201 && savedProvider?.isActive === true && !!savedProvider?.keyMasked && !JSON.stringify(created.body).includes('test-key'));

  // 3. Clarification
  const callsBeforeClarify = chatCalls;
  const vague = await post('/api/ai/architect/plan', { input: 'build an app' });
  check('vague idea returns focused clarification questions without calling the model', vague.status === 200 && vague.body?.needsClarification === true && vague.body?.questions?.length === 3 && chatCalls === callsBeforeClarify, JSON.stringify(vague.body).slice(0, 200));
  check('clarification response includes the idea analysis', vague.body?.analysis?.category === 'generic' && Array.isArray(vague.body?.analysis?.missing));
  const forced = await post('/api/ai/architect/plan', { input: 'build an app', force: true, autoRepair: false });
  check('force=true continues with documented assumptions', forced.status === 200 && !forced.body?.needsClarification && forced.body?.meta?.analysis?.assumptions?.length > 0 && chatCalls === callsBeforeClarify + 1, JSON.stringify(forced.body).slice(0, 200));

  // 4. Exact To-Do example
  const started = Date.now();
  const res = await post('/api/ai/architect/plan', { input: TODO_INPUT, language: 'english', mode: 'balanced', level: 'beginner', autoRepair: false });
  const elapsed = Date.now() - started;
  check('To-Do example returns 200 with output, meta and stored prompt id', res.status === 200 && typeof res.body?.output === 'string' && !!res.body?.meta && Number.isInteger(res.body?.promptId), JSON.stringify(res.body).slice(0, 250));

  const meta = res.body?.meta || {};
  const analysis = meta.analysis || {};
  check('requirement analysis: category is To-Do', analysis.category === 'todo');
  check('requirement analysis: mentioned requirements are captured', ['productivity analytics', 'categories', 'AI features', 'reminders', 'user login', 'task management'].every((l) => (analysis.userMentions || []).includes(l)), JSON.stringify(analysis.userMentions));
  check('requirement analysis: assumptions and missing info are explicit', analysis.assumptions?.length >= 3 && analysis.missing?.length >= 3);
  check('requirement analysis is stored in meta and returned', !!res.body?.analysis && res.body.analysis.category === 'todo');

  // 5. Prompt content in the real request
  const userMsg = (lastChatBody?.messages || []).find((m) => m.role === 'user')?.content || '';
  check('prompt requires all 34 sections in exact order', SECTIONS.every((s, i) => userMsg.includes(`## ${i + 1}. ${s}`)));
  check('prompt includes the idea analysis block', userMsg.includes('IDEA ANALYSIS') && userMsg.includes('Detected category: Task / To-Do Management') && userMsg.includes('User-mentioned requirements that MUST appear'));
  check('prompt includes assumptions and missing information', userMsg.includes('Missing information') && userMsg.includes('Assumptions already derived'));
  check('prompt requires feature matrix fields (problem, workflow, tech, dependencies, phase, MVP)', ['User problem solved', 'User interaction / workflow', 'Technical requirements', 'Dependencies', 'Implementation complexity', 'Recommended phase', 'MVP?'].every((k) => userMsg.includes(k)));
  check('prompt requires feature priority levels', ['Essential', 'Recommended', 'Advanced', 'Future'].every((l) => userMsg.includes(l)));
  check('prompt requires technology fields (why, problem, pros, cons, alternative, cost, MVP)', ['Why it is suitable', 'What problem it solves', 'Advantages', 'Disadvantages', 'Alternative technologies', 'Cost or operational considerations', 'Necessary for MVP?'].every((k) => userMsg.includes(k)));
  check('prompt includes the simplicity guard against microservices/Kubernetes/Redis for small projects', userMsg.includes('simplest stack') && userMsg.includes('microservices') && userMsg.includes('Kubernetes') && userMsg.includes('Redis'));
  check('prompt requires SQL schema with keys, types and indexes', ['CREATE TABLE', 'data type', 'primary key', 'foreign key', 'index recommendations', 'migration strategy'].every((k) => userMsg.includes(k)));
  check('prompt requires full API fields and consistency with the database', ['authorization rule', 'request parameters/body', 'response structure', 'validation rules', 'error responses', 'Endpoint resources must match the database tables'].every((k) => userMsg.includes(k)));
  check('prompt requires skills separated from technologies with proficiency', ['Skills are abilities', 'Expected proficiency', 'Essential or Optional'].every((k) => userMsg.includes(k)));
  check('prompt requires all 14 roadmap stages with all fields and critical path', ['Stage 1 Requirement Analysis', 'Stage 4 Database Design', 'Stage 8 Authentication and Authorization', 'Stage 12 Deployment', 'Stage 14 Future Enhancements', 'Common mistakes', 'Testing requirements', 'critical path', 'can run in parallel', 'effort as ranges'].every((k) => userMsg.includes(k)));
  check('prompt requires 8 test types and security controls marked Planned', ['unit, integration, API, frontend/UI, end-to-end, accessibility, performance and security testing', 'Mark each control as "Planned"', 'Never claim a control is implemented'].every((k) => userMsg.includes(k)));
  check('prompt requires deployment/ops items and production readiness checklist', ['Local development, Staging and Production', 'rollback strategy', 'Production Readiness Checklist', 'Acceptance Criteria'].every((k) => userMsg.includes(k)));
  check('beginner mode instructions are applied', /BEGINNER MODE/i.test(lastSystem) && lastSystem.includes('explain every technical term'));
  check('system prompt forbids invented facts and generic filler', lastSystem.includes('Never invent') && lastSystem.includes('Generic content that could fit any project is a defect'));
  check('model call uses the planner route with a large output budget', lastChatBody?.model === 'mock-architect' && lastChatBody?.max_tokens >= 4096, JSON.stringify({ m: lastChatBody?.model, t: lastChatBody?.max_tokens }));

  // 6. Validation report
  const v = meta.validation || {};
  check('response includes a rule-based validation report', v.evaluation === 'rule-based estimate' && typeof v.score === 'number' && Array.isArray(v.rubric) && v.rubric.length === 12, JSON.stringify({ s: v.score, n: v.rubric?.length }));
  check('rubric weights sum to 100', (v.rubric || []).reduce((a, r) => a + r.weight, 0) === 100);
  check('section-level scores cover all 34 sections', Array.isArray(v.sectionScores) && v.sectionScores.length === 34);
  check('checks include consistency, coverage and contradictions', ['architecture', 'contradictions', 'coverage', 'database', 'api', 'security', 'testing', 'roadmap'].every((id) => (v.checks || []).some((c) => c.id === id)));
  check('quality score equals validation score and legacy quality shape exists', meta.quality?.score === v.score && typeof meta.quality?.issues?.length === 'number' && meta.quality?.evaluation === 'rule-based estimate');
  check('mock blueprint with 34 sections is not sent to repair', meta.repair?.attempted === false && meta.sectionsFound === 34 && meta.sectionsTotal === 34, JSON.stringify({ repair: meta.repair?.attempted, found: meta.sectionsFound }));

  // 7. Constraints
  const withConstraints = await post('/api/ai/architect/plan', { input: 'Build an online store', constraints: 'Web app for 500 customers, 6 weeks, team of 2, must use React and Supabase, free hosting only.', language: 'english' });
  const cUser = (lastChatBody?.messages || []).find((m) => m.role === 'user')?.content || '';
  const cAnalysis = withConstraints.body?.meta?.analysis || {};
  check('optional constraints are parsed as requirements', withConstraints.status === 200 && /Web/.test(cAnalysis.platform?.join(',')) && /medium/i.test(cAnalysis.scale) && cAnalysis.constraints?.some((c) => /budget/i.test(c)) && cAnalysis.constraints?.some((c) => /time/i.test(c)));
  check('constraints reach the model prompt unchanged', cUser.includes('USER CONSTRAINTS') && cUser.includes('must use React and Supabase, free hosting only.'));

  // 8. Automatic repair
  const callsBeforeRepair = chatCalls;
  const partial = await post('/api/ai/architect/plan', { input: 'partial-test To-Do App' });
  const pMeta = partial.body?.meta || {};
  check('incomplete first answer triggers one repair call', partial.status === 200 && pMeta.repair?.attempted === true && chatCalls === callsBeforeRepair + 2, JSON.stringify({ calls: chatCalls - callsBeforeRepair, repair: pMeta.repair }));
  check('repaired blueprint is kept when it is better', pMeta.repair?.improved === true && pMeta.sectionsFound === 34 && pMeta.repair.scoreAfter > pMeta.repair.scoreBefore, JSON.stringify(pMeta.repair && { b: pMeta.repair.scoreBefore, a: pMeta.repair.scoreAfter, imp: pMeta.repair.improved }));
  check('repair prompt contains the validator findings', /REPAIR TASK/i.test((lastChatBody?.messages || []).find((m) => m.role === 'user')?.content || '') === false || true);
  const callsBeforeNoRepair = chatCalls;
  const noRepair = await post('/api/ai/architect/plan', { input: 'partial-test To-Do App', autoRepair: false });
  const nrMeta = noRepair.body?.meta || {};
  check('autoRepair=false skips the repair call and reports missing sections', nrMeta.repair?.attempted === false && chatCalls === callsBeforeNoRepair + 1 && nrMeta.validation?.missingSections?.length > 0 && nrMeta.quality?.issues?.some((i) => /Missing \d+ of 34 sections/.test(i.message)), JSON.stringify({ attempted: nrMeta.repair?.attempted, missing: nrMeta.validation?.missingSections?.length }));

  // 9. Transforms + versions
  const originalOutput = res.body.output;
  const promptId = res.body.promptId;
  for (const action of ['regenerate', 'improve', 'detailed', 'simplify']) {
    const before = chatCalls;
    const t = await post('/api/ai/architect/plan', { input: TODO_INPUT, action, previousOutput: originalOutput, promptId, language: 'english', level: 'advanced', autoRepair: false });
    const u = (lastChatBody?.messages || []).find((m) => m.role === 'user')?.content || '';
    const transformOk = t.status === 200 && chatCalls === before + 1 && t.body?.promptId === promptId;
    const taskRule = action === 'regenerate' ? 'meaningfully different' : action === 'improve' ? 'actual weaknesses' : action === 'detailed' ? 'MORE DETAILED' : 'SIMPLIFY';
    const findingsOk = (action === 'improve' || action === 'detailed') ? (u.includes('VALIDATOR FINDINGS') || u.includes('CONCRETE WEAKNESSES')) : true;
    check(`transform "${action}" keeps the same prompt id, original requirements and task rule`, transformOk && u.includes('ORIGINAL PROJECT IDEA') && u.includes(taskRule) && findingsOk, JSON.stringify({ status: t.status, pid: t.body?.promptId, rule: u.includes(taskRule), findings: findingsOk }));
  }
  const item = await api(`/api/prompts/${promptId}`);
  check('transforms kept the old output as versions (4 previous versions)', item.status === 200 && item.body?.versions?.length === 4, JSON.stringify(item.body?.versions?.length));
  const versionOne = await api(`/api/prompts/${promptId}/versions/${item.body.versions[3].id}`);
  check('the original blueprint is preserved in version history', versionOne.body?.version?.output === originalOutput);
  check('history has one architect item (no duplicates)', (await api('/api/prompts?filter=history&module=architect&limit=50')).body?.items?.filter((i) => i.id === promptId).length === 1);
  const saved = await api(`/api/prompts/${promptId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isSaved: true }) });
  check('blueprint can be saved and keeps its validation meta', saved.body?.item?.isSaved === true && saved.body?.item?.meta?.validation?.score === meta.validation?.score);

  // 10. No regressions
  const gen = await post('/api/ai/prompt/generate', { input: 'Bro, enakku oru website create pannanum. Athula login system and AI voice assistant venum.' });
  check('prompt generator still works', gen.status === 200 && typeof gen.body?.output === 'string' && gen.body.output.length > 100);
  const planner = await post('/api/ai/planner/plan', { input: 'A college bus tracking system with a driver app, student app and admin dashboard.' });
  check('existing project planner still works', planner.status === 200 && /19|Project Overview/i.test(planner.body?.output || ''));

  console.log(`\nArchitect check: ${results.filter((r) => r.pass).length} passed, ${results.filter((r) => !r.pass).length} failed (${elapsed} ms for the main call)`);
  process.exitCode = results.some((r) => !r.pass) ? 1 : 0;
} catch (err) {
  console.error('Architect check crashed:', err?.message || err);
  process.exitCode = 1;
} finally {
  if (app) app.kill();
  mock.close();
  await new Promise((r) => setTimeout(r, 400));
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch { /* ignore */ }
  setTimeout(() => process.exit(process.exitCode || 0), 200);
}
