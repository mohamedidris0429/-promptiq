/**
 * Mock OpenAI-compatible provider for local testing only.
 * It lets you run PROMPTIQ end-to-end without a real API key.
 * Usage: node scripts/mock-provider.mjs   (listens on http://127.0.0.1:9999/v1)
 * Then in PROMPTIQ API Settings use Base URL http://127.0.0.1:9999/v1 and any key.
 *
 * The responses are canned test strings. They prove the pipeline, never AI quality.
 */
import http from 'node:http';

const PORT = Number(process.env.MOCK_PORT || 9999);
const KEY = process.env.MOCK_KEY || '';

function send(res, status, body, type = 'application/json') {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': type });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

const ARCHITECT_SECTIONS = [
  'Project Overview', 'Problem Statement', 'Project Goals', 'Target Users', 'User Roles',
  'Requirements Analysis', 'Assumptions and Constraints', 'Functional Requirements',
  'Non-Functional Requirements', 'Feature Discovery Matrix', 'MVP Scope', 'Recommended Features',
  'Advanced and Future Features', 'User Workflows', 'System Architecture', 'Technology Stack',
  'Technology Alternatives and Trade-offs', 'Frontend Architecture', 'Backend Architecture',
  'Database Design', 'API Specification', 'External Integrations', 'Skills Required',
  'Beginner Learning Roadmap', 'Folder Structure', 'Development Roadmap', 'Testing Strategy',
  'Security Plan', 'Deployment Architecture', 'Cost and Complexity Estimate',
  'Risks and Challenges', 'Acceptance Criteria', 'Production Readiness Checklist',
  'Final Technical Recommendation',
];

function mockArchitect(messages) {
  const joined = JSON.stringify(messages);
  const isRepair = /REPAIR TASK/i.test(joined);
  const wantsPartial = /partial-test/i.test(joined) && !isRepair;
  const extra = {
    'Feature Discovery Matrix': '\n\n| Feature | Purpose | User problem solved | How it works | User interaction | Technical requirements | Dependencies | Priority | Implementation complexity | Recommended phase | MVP? |\n|---|---|---|---|---|---|---|---|---|---|---|\n| Create task | Capture work | Forgetting tasks | Saves a task row | User fills a form | POST /api/tasks | Database | Essential | Low | Stage 7 | Yes |\n| Edit task | Fix details | Wrong task info | Updates a task row | Inline form | PUT /api/tasks/:id | Create task | Essential | Low | Stage 7 | Yes |\n| Delete task | Remove work | Clutter | Deletes a task row | Delete button | DELETE /api/tasks/:id | Create task | Essential | Low | Stage 7 | Yes |\n| Complete task | Track progress | No progress view | Sets status done | Checkbox | PATCH /api/tasks/:id | Create task | Essential | Low | Stage 7 | Yes |',
    'Database Design': '\n\nMock table purpose: `tasks` stores each task and `users` stores accounts.\n\n```sql\nCREATE TABLE users (\n  id INTEGER PRIMARY KEY,\n  email VARCHAR(255) NOT NULL UNIQUE,\n  password_hash VARCHAR(255) NOT NULL,\n  created_at DATETIME DEFAULT CURRENT_TIMESTAMP\n);\nCREATE TABLE tasks (\n  id INTEGER PRIMARY KEY,\n  user_id INTEGER NOT NULL REFERENCES users(id),\n  title VARCHAR(200) NOT NULL,\n  completed BOOLEAN DEFAULT 0,\n  due_date DATE,\n  created_at DATETIME DEFAULT CURRENT_TIMESTAMP\n);\nCREATE INDEX idx_tasks_user ON tasks(user_id);\n```\n\nOne-to-many relationship: one user has many tasks. Migrations are versioned files; back up the database daily.',
    'API Specification': '\n\n| Method | Endpoint | Purpose | Auth | Request | Response | Validation | Errors |\n|---|---|---|---|---|---|---|---|\n| POST | /api/auth/register | Register | Public | email, password | user | email format, password min 8 | 400, 409 |\n| POST | /api/auth/login | Login | Public | email, password | session cookie | required fields | 400, 401 |\n| GET | /api/tasks | List tasks | Required | page | tasks array | none | 401, 500 |\n| POST | /api/tasks | Create task | Required | title, due_date | task | title required | 400, 401 |\n| PATCH | /api/tasks/:id | Update task | Required | status | task | owner check | 401, 403, 404 |\n| DELETE | /api/tasks/:id | Delete task | Required | none | 204 | owner check | 401, 403, 404 |\n\nError format: `{ "error": { "code": "BAD_REQUEST", "message": "..." } }`. Example request: `{ "title": "Buy milk" }`. Example response: `{ "id": 1, "title": "Buy milk" }`.',
    'Folder Structure': '\n\n```\nfrontend/src/{pages,components,lib}\nbackend/src/{routes,db,services}\nbackend/tests\n```\n\n`frontend/src/pages` holds screens, `backend/src/routes` holds API routes, `backend/src/db` holds schema and queries, and `backend/tests` holds API tests.',
    'Development Roadmap': '\n\n' + Array.from({ length: 14 }, (_, i) => `### Stage ${i + 1} — Mock stage ${i + 1}\n- **Objective:** Mock objective.\n- **Tasks:** Mock task list.\n- **Required skills:** Mock skills.\n- **Dependencies:** Mock dependency.\n- **Deliverables:** Mock deliverable.\n- **Completion criteria:** Mock criteria.\n- **Common mistakes:** Mock mistake.\n- **Testing requirements:** Mock test.`).join('\n\n') + '\n\nCritical path: database → API → frontend → testing → deployment. Stages 3 and 4 can run in parallel. Effort range: 2–4 weeks (mock estimate with assumed solo developer).',
    'Security Plan': '\n\nAll controls are **Planned** (not implemented yet): input validation, authentication with password hashing using bcrypt, authorization (owner checks), secrets in environment variables, HTTPS, parameterised queries against SQL injection, output encoding against XSS, rate limiting on login, encrypted backups.',
    'Testing Strategy': '\n\n- **Unit tests:** task validation functions. Expected behaviour: invalid title returns an error.\n- **Integration tests:** database queries with a test database. Pass when rows are created and read.\n- **API tests:** POST /api/tasks returns 201 and 401 without auth.\n- **Frontend/UI tests:** task form shows validation messages.\n- **End-to-end tests:** sign up → create task → complete task.\n- **Accessibility tests:** keyboard navigation and labels. Pass when all controls are reachable.\n- **Performance tests:** list 500 tasks under one second.\n- **Security tests:** unauthorized access returns 403. Acceptance criteria: all critical journeys pass.',
    'Technology Stack': '\n\n### Frontend\nReact with TypeScript (Framework/Language). Why it is suitable: component-based UI fits the task list. Advantages: large ecosystem. Disadvantages: build setup. Alternative: Vue. Cost: free, open source. Necessary for MVP: Yes.\n\n### Backend\nNode.js with Express (Runtime/Framework). Why it is suitable: same language as frontend, simple REST API. Advantages: simple routing. Disadvantages: manual structure. Alternative: FastAPI. Cost: free. Necessary for MVP: Yes.\n\n### Database\nSQLite (Database engine). Why it is suitable: simple, file-based storage for a small first release. Advantages: zero setup. Disadvantages: single server only. Alternative: PostgreSQL. Cost: free. Necessary for MVP: Yes.',
    'Production Readiness Checklist': '\n\n- [ ] Secrets stored in environment variables\n- [ ] HTTPS enabled\n- [ ] Database migrations run\n- [ ] Backups scheduled and restore tested\n- [ ] Error logging enabled\n- [ ] Monitoring and alerts enabled\n- [ ] All automated tests pass\n- [ ] Accessibility check done\n- [ ] Security review done\n- [ ] Rollback plan documented',
  };

  const sectionText = (title, i) => {
    const base = `Mock Project Architect content for section ${i + 1} "${title}" from the test provider. This is canned test text, not real AI output.`;
    if (title === 'Feature Discovery Matrix' || title === 'Database Design' || title === 'API Specification' || title === 'Folder Structure' || title === 'Development Roadmap' || title === 'Security Plan' || title === 'Testing Strategy' || title === 'Technology Stack' || title === 'Production Readiness Checklist') {
      return base + extra[title];
    }
    return base;
  };

  if (wantsPartial) {
    return [0, 1, 2]
      .map((i) => `## ${i + 1}. ${ARCHITECT_SECTIONS[i]}\n${sectionText(ARCHITECT_SECTIONS[i], i)}`)
      .join('\n\n');
  }
  return ARCHITECT_SECTIONS.map((s, i) => `## ${i + 1}. ${s}\n${sectionText(s, i)}`).join('\n\n');
}

// ---------------- Builder mock project (canned, zero-dependency, real tests) ----------------
const TODO_DB_MJS = [
  "import { DatabaseSync } from 'node:sqlite';",
  "import fs from 'node:fs';",
  "import path from 'node:path';",
  "export function openDb(file) {",
  "  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });",
  "  const db = new DatabaseSync(file);",
  "  db.exec('PRAGMA foreign_keys = ON;');",
  "  db.exec(\"CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, priority TEXT NOT NULL DEFAULT 'medium', completed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')))\");",
  "  db.exec('CREATE INDEX IF NOT EXISTS idx_tasks_completed ON tasks(completed);');",
  "  return db;",
  "}",
].join('\n');

function todoServerMjs(withDelete) {
  return [
    "import http from 'node:http';",
    "import fs from 'node:fs';",
    "import path from 'node:path';",
    "import { fileURLToPath } from 'node:url';",
    "import { openDb } from './db.mjs';",
    "const ROOT = path.dirname(fileURLToPath(import.meta.url));",
    "const PUBLIC = path.join(ROOT, 'public');",
    "const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };",
    "function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); }",
    "function readJson(req) { return new Promise((resolve) => { let raw = ''; req.on('data', (c) => { if (raw.length < 100000) raw += c; }); req.on('end', () => { try { resolve(JSON.parse(raw || '{}')); } catch { resolve(null); } }); }); }",
    "export function createApp(dbFile = process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'tasks.db')) {",
    "  const db = openDb(dbFile);",
    "  const list = db.prepare('SELECT id, title, priority, completed, created_at FROM tasks ORDER BY id DESC');",
    "  const insert = db.prepare('INSERT INTO tasks (title, priority) VALUES (?, ?)');",
    "  const get = db.prepare('SELECT id, title, priority, completed, created_at FROM tasks WHERE id = ?');",
    "  const update = db.prepare('UPDATE tasks SET completed = ? WHERE id = ?');",
    ...(withDelete ? ["  const remove = db.prepare('DELETE FROM tasks WHERE id = ?');"] : []),
    "  const server = http.createServer(async (req, res) => {",
    "    const url = new URL(req.url, 'http://localhost');",
    "    if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true });",
    "    if (req.method === 'GET' && url.pathname === '/api/tasks') return json(res, 200, { tasks: list.all().map((t) => ({ ...t, completed: !!t.completed })) });",
    "    if (req.method === 'POST' && url.pathname === '/api/tasks') {",
    "      const body = await readJson(req);",
    "      if (!body) return json(res, 400, { error: { code: 'BAD_JSON', message: 'Request body must be valid JSON.' } });",
    "      const title = String(body.title || '').trim();",
    "      const priority = ['low', 'medium', 'high'].includes(body.priority) ? body.priority : 'medium';",
    "      if (!title) return json(res, 400, { error: { code: 'VALIDATION_ERROR', message: 'Title is required.' } });",
    "      if (title.length > 200) return json(res, 400, { error: { code: 'VALIDATION_ERROR', message: 'Title must be 200 characters or fewer.' } });",
    "      const info = insert.run(title, priority);",
    "      const task = get.get(Number(info.lastInsertRowid));",
    "      return json(res, 201, { task: { ...task, completed: !!task.completed } });",
    "    }",
    "    const m = url.pathname.match(/^\\/api\\/tasks\\/(\\d+)$/);",
    "    if (m && req.method === 'PATCH') {",
    "      const id = Number(m[1]);",
    "      const row = get.get(id);",
    "      if (!row) return json(res, 404, { error: { code: 'NOT_FOUND', message: 'Task not found.' } });",
    "      const body = await readJson(req);",
    "      if (!body || typeof body.completed !== 'boolean') return json(res, 400, { error: { code: 'VALIDATION_ERROR', message: 'completed must be true or false.' } });",
    "      update.run(body.completed ? 1 : 0, id);",
    "      const task = get.get(id);",
    "      return json(res, 200, { task: { ...task, completed: !!task.completed } });",
    "    }",
    ...(withDelete ? [
      "    if (m && req.method === 'DELETE') {",
      "      const row = get.get(Number(m[1]));",
      "      if (!row) return json(res, 404, { error: { code: 'NOT_FOUND', message: 'Task not found.' } });",
      "      remove.run(Number(m[1]));",
      "      res.writeHead(204); return res.end();",
      "    }",
    ] : []),
    "    if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {",
    "      const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\\/+/, '');",
    "      const file = path.join(PUBLIC, rel);",
    "      if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }",
    "      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });",
    "      return res.end(fs.readFileSync(file));",
    "    }",
    "    return json(res, 404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });",
    "  });",
    "  return { server, db };",
    "}",
    "if (process.argv[1] === fileURLToPath(import.meta.url)) {",
    "  const { server } = createApp();",
    "  const port = Number(process.env.PORT) || 3000;",
    "  server.listen(port, '127.0.0.1', () => console.log('To-Do app running on http://127.0.0.1:' + port));",
    "}",
  ].join('\n');
}

const TODO_HTML = [
  '<!doctype html>',
  '<html lang="en">',
  '<head>',
  '  <meta charset="utf-8">',
  '  <meta name="viewport" content="width=device-width, initial-scale=1">',
  '  <title>To-Do App</title>',
  '  <link rel="stylesheet" href="/styles.css">',
  '</head>',
  '<body>',
  '  <main class="wrap">',
  '    <h1>My Tasks</h1>',
  '    <form id="task-form" novalidate>',
  '      <label for="title">Task title</label>',
  '      <input id="title" name="title" maxlength="200" required placeholder="For example: Buy milk">',
  '      <label for="priority">Priority</label>',
  '      <select id="priority" name="priority"><option value="low">Low</option><option value="medium" selected>Medium</option><option value="high">High</option></select>',
  '      <button type="submit">Add task</button>',
  '    </form>',
  '    <p id="status" role="status" aria-live="polite"></p>',
  '    <ul id="task-list" aria-label="Tasks"></ul>',
  '  </main>',
  '  <script src="/app.js" defer></script>',
  '</body>',
  '</html>',
].join('\n');

const TODO_CSS = [
  '* { box-sizing: border-box; }',
  'body { margin: 0; font-family: system-ui, sans-serif; background: #f6f4ef; color: #22211f; }',
  '.wrap { max-width: 560px; margin: 0 auto; padding: 24px 16px; }',
  'form { display: grid; gap: 8px; margin-bottom: 16px; }',
  'input, select, button { font: inherit; padding: 10px 12px; border-radius: 8px; border: 1px solid #c9c4b8; }',
  'button { background: #24231f; color: #fff; cursor: pointer; }',
  'ul { list-style: none; padding: 0; display: grid; gap: 8px; }',
  'li { display: flex; gap: 8px; align-items: center; justify-content: space-between; background: #fff; border: 1px solid #e2ddd2; border-radius: 10px; padding: 10px 12px; }',
  'li.done .task-title { text-decoration: line-through; opacity: 0.6; }',
  '.task-title { overflow-wrap: anywhere; }',
  '.empty { color: #6b675e; }',
  '@media (max-width: 420px) { .wrap { padding: 16px 12px; } li { flex-direction: column; align-items: flex-start; } }',
].join('\n');

const TODO_APP_JS = `const form = document.getElementById('task-form');
const titleInput = document.getElementById('title');
const priorityInput = document.getElementById('priority');
const list = document.getElementById('task-list');
const status = document.getElementById('status');
// Inside the Android APK the page runs in a Capacitor WebView with no Node server.
// Tasks are stored on the device with localStorage in that case.
const isNative = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
const STORE_KEY = 'promptiq-todo-tasks';
function setStatus(text) { status.textContent = text; }
function readLocal() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch { return []; } }
function writeLocal(tasks) { localStorage.setItem(STORE_KEY, JSON.stringify(tasks)); }
function localApi(path, options) {
  const method = (options && options.method) || 'GET';
  const tasks = readLocal();
  if (path === '/api/tasks' && method === 'GET') return Promise.resolve({ tasks });
  if (path === '/api/tasks' && method === 'POST') {
    const body = JSON.parse((options && options.body) || '{}');
    const title = String(body.title || '').trim();
    if (!title) return Promise.reject(new Error('Title is required.'));
    if (title.length > 200) return Promise.reject(new Error('Title must be 200 characters or fewer.'));
    const priority = ['low', 'medium', 'high'].includes(body.priority) ? body.priority : 'medium';
    const id = tasks.reduce((m, t) => Math.max(m, t.id), 0) + 1;
    const task = { id, title, priority, completed: false, created_at: new Date().toISOString() };
    tasks.unshift(task); writeLocal(tasks); return Promise.resolve({ task });
  }
  const m = path.match(/^\\/api\\/tasks\\/(\\d+)$/);
  if (m && method === 'PATCH') {
    const task = tasks.find((t) => t.id === Number(m[1]));
    if (!task) return Promise.reject(new Error('Task not found.'));
    const body = JSON.parse((options && options.body) || '{}');
    if (typeof body.completed !== 'boolean') return Promise.reject(new Error('completed must be true or false.'));
    task.completed = body.completed; writeLocal(tasks); return Promise.resolve({ task });
  }
  if (m && method === 'DELETE') {
    const i = tasks.findIndex((t) => t.id === Number(m[1]));
    if (i < 0) return Promise.reject(new Error('Task not found.'));
    tasks.splice(i, 1); writeLocal(tasks); return Promise.resolve(null);
  }
  return Promise.reject(new Error('Request failed'));
}
async function api(path, options) {
  if (isNative) return localApi(path, options);
  const res = await fetch(path, options);
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error && data.error.message ? data.error.message : 'Request failed');
  return data;
}
function render(tasks) {
  list.textContent = '';
  if (!tasks.length) {
    const li = document.createElement('li');
    li.className = 'empty'; li.textContent = 'No tasks yet. Add your first task above.';
    list.appendChild(li); return;
  }
  for (const task of tasks) {
    const li = document.createElement('li');
    if (task.completed) li.classList.add('done');
    const label = document.createElement('label');
    const box = document.createElement('input'); box.type = 'checkbox'; box.checked = task.completed; box.setAttribute('aria-label', 'Mark ' + task.title + ' as done');
    box.addEventListener('change', async () => { try { await api('/api/tasks/' + task.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ completed: box.checked }) }); await load(); setStatus('Task updated.'); } catch (err) { box.checked = !box.checked; setStatus(err.message); } });
    const span = document.createElement('span'); span.className = 'task-title'; span.textContent = task.title + ' (' + task.priority + ')';
    label.append(box, ' ', span);
    const del = document.createElement('button'); del.type = 'button'; del.textContent = 'Delete';
    del.addEventListener('click', async () => { try { await api('/api/tasks/' + task.id, { method: 'DELETE' }); await load(); setStatus('Task deleted.'); } catch (err) { setStatus(err.message); } });
    li.append(label, del);
    list.appendChild(li);
  }
}
async function load() { try { const data = await api('/api/tasks'); render(data.tasks); } catch (err) { setStatus('Could not load tasks: ' + err.message); } }
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = titleInput.value.trim();
  if (!title) { setStatus('Please enter a task title.'); titleInput.focus(); return; }
  try { await api('/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, priority: priorityInput.value }) }); form.reset(); setStatus('Task added.'); await load(); } catch (err) { setStatus(err.message); }
});
load();`;

function todoTestMjs() {
  return [
    "import { test, before, after } from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import fs from 'node:fs';",
    "import os from 'node:os';",
    "import path from 'node:path';",
    "import { createApp } from '../server.mjs';",
    "import { openDb } from '../db.mjs';",
    "let server; let db; let base; let dbFile;",
    "before(async () => {",
    "  dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'todo-test-')), 'test.db');",
    "  const app = createApp(dbFile); db = app.db; server = app.server;",
    "  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));",
    "  base = 'http://127.0.0.1:' + server.address().port;",
    "});",
    "after(() => { server.closeAllConnections?.(); server.close(); try { db.close(); } catch {} });",
    "test('serves the UI page', async () => {",
    "  const res = await fetch(base + '/');",
    "  assert.equal(res.status, 200);",
    "  assert.match(await res.text(), /<title>To-Do App<\\/title>/);",
    "});",
    "test('rejects an empty task title', async () => {",
    "  const res = await fetch(base + '/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: '   ' }) });",
    "  assert.equal(res.status, 400);",
    "  const body = await res.json();",
    "  assert.equal(body.error.code, 'VALIDATION_ERROR');",
    "});",
    "test('create, complete, delete and persist a task', async () => {",
    "  const created = await fetch(base + '/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Buy milk', priority: 'high' }) });",
    "  assert.equal(created.status, 201);",
    "  const { task } = await created.json();",
    "  assert.equal(task.completed, false);",
    "  const patched = await fetch(base + '/api/tasks/' + task.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ completed: true }) });",
    "  assert.equal(patched.status, 200);",
    "  assert.equal((await patched.json()).task.completed, true);",
    "  const deleted = await fetch(base + '/api/tasks/' + task.id, { method: 'DELETE' });",
    "  assert.equal(deleted.status, 204);",
    "  const second = await fetch(base + '/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Persist me' }) });",
    "  const secondTask = (await second.json()).task;",
    "  const reopened = openDb(dbFile);",
    "  const row = reopened.prepare('SELECT id, title FROM tasks WHERE id = ?').get(secondTask.id);",
    "  assert.ok(row, 'task must persist after reopening the database');",
    "  assert.equal(row.title, 'Persist me');",
    "  reopened.close();",
    "});",
  ].join('\n');
}

const TODO_README = [
  '# To-Do App (mock builder project)',
  '',
  'Generated by the PROMPTIQ test provider. This is canned test code, not real AI output.',
  'The web version stores tasks in SQLite through the Node API. The Android APK stores tasks on the device with local storage.',
  '',
  '## Run',
  '```bash',
  'node server.mjs',
  '```',
  'Open http://127.0.0.1:3000',
  '',
  '## Test',
  '```bash',
  'node --test tests/app.test.mjs',
  '```',
  '',
  '## Structure',
  '- server.mjs — HTTP server and JSON API',
  '- db.mjs — SQLite schema and connection (node:sqlite)',
  '- public/ — HTML, CSS and browser JavaScript',
  '- tests/ — node:test API and persistence tests',
  '',
  '## Environment variables',
  '- PORT (default 3000)',
  '- DATABASE_PATH (default data/tasks.db)',
].join('\n');

function mockTodoProject(filesOverride = {}) {
  const files = [
    { path: 'server.mjs', content: todoServerMjs(false) },
    { path: 'db.mjs', content: TODO_DB_MJS },
    { path: 'public/index.html', content: TODO_HTML },
    { path: 'public/styles.css', content: TODO_CSS },
    { path: 'public/app.js', content: TODO_APP_JS },
    { path: 'tests/app.test.mjs', content: todoTestMjs() },
    { path: 'README.md', content: TODO_README },
    { path: '.env.example', content: 'PORT=3000\nDATABASE_PATH=data/tasks.db\n' },
  ];
  return files.map((f) => (filesOverride[f.path] ? { ...f, content: filesOverride[f.path] } : f));
}

function mockPortfolioProject() {
  const html = ['<!doctype html>', '<html lang="en">', '<head>', '  <meta charset="utf-8">', '  <meta name="viewport" content="width=device-width, initial-scale=1">', '  <title>Portfolio</title>', '  <link rel="stylesheet" href="/styles.css">', '</head>', '<body>', '  <main class="wrap">', '    <h1>Alex — Web Developer</h1>', '    <p>I build simple, fast websites.</p>', '    <section aria-labelledby="projects-heading">', '      <h2 id="projects-heading">Projects</h2>', '      <div role="group" aria-label="Filter projects">', '        <button type="button" data-tag="all">All</button>', '        <button type="button" data-tag="web">Web</button>', '        <button type="button" data-tag="app">App</button>', '      </div>', '      <ul id="projects"></ul>', '    </section>', '    <section aria-labelledby="contact-heading">', '      <h2 id="contact-heading">Contact</h2>', '      <p>Email: <a href="mailto:alex@example.com">alex@example.com</a></p>', '    </section>', '  </main>', '  <script type="module" src="/app.js"></script>', '</body>', '</html>'].join('\n');
  const css = ['* { box-sizing: border-box; }', 'body { margin: 0; font-family: system-ui, sans-serif; background: #f7f5f0; color: #22211f; }', '.wrap { max-width: 720px; margin: 0 auto; padding: 24px 16px; }', 'button { font: inherit; padding: 8px 12px; margin-right: 6px; border-radius: 8px; border: 1px solid #c9c4b8; background: #fff; cursor: pointer; }', 'button[aria-pressed="true"] { background: #24231f; color: #fff; }', 'ul { padding-left: 18px; }', '@media (max-width: 420px) { .wrap { padding: 16px 12px; } }'].join('\n');
  const logic = ["export const projects = [", "  { title: 'Shop front', tag: 'web' },", "  { title: 'Task tracker', tag: 'app' },", "  { title: 'Portfolio site', tag: 'web' },", "];", "export function filterProjects(items, tag) {", "  if (!tag || tag === 'all') return items.slice();", "  return items.filter((p) => p.tag === tag);", "}"].join('\n');
  const app = ["import { projects, filterProjects } from './logic.mjs';", "const list = document.getElementById('projects');", "const buttons = [...document.querySelectorAll('button[data-tag]')];", "function show(tag) {", "  list.textContent = '';", "  const items = filterProjects(projects, tag);", "  if (!items.length) { const li = document.createElement('li'); li.textContent = 'No projects in this category yet.'; list.appendChild(li); }", "  for (const p of items) { const li = document.createElement('li'); li.textContent = p.title; list.appendChild(li); }", "  for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.tag === tag));", "}", "for (const b of buttons) b.addEventListener('click', () => show(b.dataset.tag));", "show('all');"].join('\n');
  const test = ["import { test } from 'node:test';", "import assert from 'node:assert/strict';", "import fs from 'node:fs';", "import { projects, filterProjects } from '../public/logic.mjs';", "test('filters projects by tag', () => {", "  assert.equal(filterProjects(projects, 'all').length, projects.length);", "  assert.ok(filterProjects(projects, 'web').every((p) => p.tag === 'web'));", "  assert.equal(filterProjects(projects, 'none').length, 0);", "});", "test('page includes the main sections and script', () => {", "  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');", "  assert.match(html, /id=\"projects\"/);", "  assert.match(html, /app.js/);", "  assert.match(html, /mailto:/);", "});"].join('\n');
  return { files: [
    { path: 'public/index.html', content: html }, { path: 'public/styles.css', content: css }, { path: 'public/logic.mjs', content: logic }, { path: 'public/app.js', content: app }, { path: 'tests/site.test.mjs', content: test },
    { path: 'README.md', content: '# Portfolio (mock builder project)\n\nOpen public/index.html through any static server or test with `node --test tests/site.test.mjs`.\n' },
  ] };
}

function mockBuilder(messages) {
  const joined = JSON.stringify(messages);
  const system = messages.find((m) => m.role === 'system')?.content || '';
  const user = messages.find((m) => m.role === 'user')?.content || '';
  const isRepair = system.includes('repair engineer');
  if (isRepair) {
    return JSON.stringify({
      rootCause: 'DELETE /api/tasks/:id was not implemented on the server, so deleting a task returned 404 instead of 204.',
      fixSummary: 'Added the parameterised DELETE handler for /api/tasks/:id with a not-found check.',
      files: [{ path: 'server.mjs', content: todoServerMjs(true) }],
    });
  }
  if (joined.includes('"backendRequired":false') || joined.includes('portfolio')) {
    const p = mockPortfolioProject();
    return JSON.stringify({ summary: 'Mock static portfolio website.', howToRun: 'Open public/index.html or run node --test tests/site.test.mjs', files: p.files });
  }
  const clean = /clean-test/i.test(user);
  const files = mockTodoProject(clean ? { 'server.mjs': todoServerMjs(true) } : {});
  return JSON.stringify({ summary: 'Mock To-Do app with Node.js HTTP API and SQLite (node:sqlite).', howToRun: 'node server.mjs and node --test tests/app.test.mjs', files });
}

function fakePromptAnswer(messages) {
  const joined = JSON.stringify(messages);
  const builderSystem = (messages.find((m) => m.role === 'system')?.content) || '';
  if (builderSystem.includes('PROMPTIQ Autonomous Builder') || builderSystem.includes('PROMPTIQ Builder repair engineer')) return mockBuilder(messages);
  const isArchitect = joined.includes('Project Architect') && (joined.includes('Feature Discovery Matrix') || joined.includes('Final Technical Recommendation'));
  if (isArchitect) return mockArchitect(messages);
  const isImage = joined.includes('"image_url"');
  const isApp = joined.includes('Stage A') || joined.includes('APPLICATION DEVELOPMENT MODE');
  const isPlan = joined.includes('## 19. Future Improvements');
  const isResearch = joined.includes('Optimized Research Prompt');
  const isTransform = joined.includes('PREVIOUS OUTPUT');

  if (isImage) {
    return `## Output A — Image Analysis\n### Main Subject\nA small test image.\n### Objects\nNot clearly visible.\n### Background\nNot clearly visible.\n### Colors\nGrey and white.\n### Lighting\nEven.\n### Composition and Perspective\nFlat.\n### Style\nMinimal.\n### Visible Text\nNo readable text.\n### Important Details\nThis is a mock response from the test provider.\n\n## Output B — Professional Image Prompt\n\`\`\`\nA minimal grey test image, flat composition, even lighting, 1:1 aspect ratio.\nNegative Prompt: text, watermark\n\`\`\``;
  }
  if (isApp) {
    return `## Stage A — Frontend\n#### Step 1 — Project setup\n- **Objective:** Create the app.\n- **Required tools:** Node.js, npm\n- **Required files:** package.json\n- **Instructions:** 1. Run npm create vite.\n- **Code or implementation:**\n\`\`\`bash\nnpm create vite@latest my-app -- --template react-ts\n\`\`\`\n- **Expected output:** A new folder.\n- **Testing instructions:** Run npm run dev.\n- **Common mistakes:** Wrong folder.\n\n## Stage B — Backend\n#### Step 1 — Server setup\nMock backend step.\n\n## Stage C — Integration\n#### Step 1 — Connect frontend\nMock integration step.\n\n## Running the Project (exact commands)\n\`\`\`bash\nnpm run dev\n\`\`\`\n\n## Environment Variables\nNone.\n\n## Known Limitations\nThis is a mock provider response.`;
  }
  if (isPlan) {
    const sections = ['Project Overview', 'Problem Statement', 'Objectives', 'Proposed Solution', 'Features', 'Functional Requirements', 'Non-Functional Requirements', 'Frontend Architecture', 'Backend Architecture', 'Database Design', 'API Requirements', 'Authentication', 'Recommended Technologies', 'Development Tools', 'Development Workflow', 'Testing Strategy', 'Security', 'Deployment', 'Future Improvements'];
    return sections.map((s, i) => `## ${i + 1}. ${s}\nMock content for ${s.toLowerCase()} (test provider).`).join('\n\n');
  }
  if (isResearch) {
    return `## 1. Research Question\nMock question.\n## 9. Optimized Research Prompt\n\`\`\`\nMock research prompt.\n\`\`\`\n## 10. Limitations and Unverified Points\nMock provider output — not real research.\n\nAdditional mock detail line to pass the length check.`;
  }
  if (isTransform) {
    return `## 1. Understanding Your Idea\nTransformed version from the mock provider (action applied).\n\n## 8. Optimized AI Prompt\n\`\`\`\nBuild a website with a login system and an AI voice assistant. Mock transformed prompt.\n\`\`\`\n\n## 9. Additional Suggestions\nMock suggestion line for testing.`;
  }
  return `## 1. Understanding Your Idea\nThe user wants to build a website with a login system and an AI voice assistant.\n\n## 2. Project Overview\nA mock project overview from the test provider.\n\n## 3. Requirement Analysis\nLogin and voice assistant are the main requirements.\n\n## 4. Functional Requirements\n- User sign up and login\n- Voice input with transcription\n\n## 5. Technical Requirements\nReact frontend, Node.js backend, SQLite database.\n\n## 6. Recommended Tools\nVS Code, Node.js, npm. (Mock recommendation.)\n\n## 7. Development Workflow\nPlan → build → test → deploy.\n\n## 8. Optimized AI Prompt\n\`\`\`\nBuild a responsive website with a secure login system and an AI voice assistant that transcribes speech, lets the user edit it, and reads answers aloud. Use React, TypeScript, Node.js and SQLite.\n\`\`\`\n\n## 9. Additional Suggestions\nAdd rate limiting to the login endpoint.\n\n## 10. Limitations and Assumptions\nThis is a mock provider response used for automated testing.`;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (KEY) {
    const auth = req.headers.authorization || '';
    if (auth !== `Bearer ${KEY}`) return send(res, 401, { error: { message: 'Invalid API key' } });
  }
  if (url.pathname === '/v1/models' && req.method === 'GET') {
    return send(res, 200, { data: [{ id: 'mock-chat' }, { id: 'mock-vision' }] });
  }
  if (url.pathname === '/v1/chat/completions' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
    if (!body.model) return send(res, 400, { error: { message: 'model is required' } });
    if (String(body.model).includes('nonexistent')) return send(res, 404, { error: { message: 'model not found' } });
    const text = fakePromptAnswer(body.messages || []);
    return send(res, 200, {
      id: 'mock-1', object: 'chat.completion', model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 50, total_tokens: 60 },
    });
  }
  if (url.pathname === '/v1/audio/transcriptions' && req.method === 'POST') {
    const raw = await readBody(req);
    const text = raw.toString('latin1');
    if (text.includes('name="model"') && /whisper|mock-stt/.test(text)) {
      return send(res, 200, { text: 'Bro, enakku oru website create pannanum. Athula login system and AI voice assistant venum.' });
    }
    return send(res, 400, { error: { message: 'No STT model configured in mock' } });
  }
  if (url.pathname === '/v1/audio/speech' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
    if (!body.input) return send(res, 400, { error: { message: 'input is required' } });
    // Not real audio, just a small binary payload to test the transfer.
    return send(res, 200, Buffer.alloc(2048, 7), 'audio/mpeg');
  }
  send(res, 404, { error: { message: `Unknown route ${req.method} ${url.pathname}` } });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[MOCK] OpenAI-compatible mock provider at http://127.0.0.1:${PORT}/v1`);
});
