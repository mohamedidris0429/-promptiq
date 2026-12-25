import path from 'node:path';
import fs from 'node:fs';
import { db } from '../db.js';
import { DATA_DIR } from '../config.js';
import { AppError } from '../errors.js';

export const PROJECTS_ROOT = path.join(DATA_DIR, 'projects');

db.exec(`
CREATE TABLE IF NOT EXISTS builder_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  idea TEXT NOT NULL,
  constraints TEXT DEFAULT '',
  level TEXT DEFAULT 'beginner',
  status TEXT NOT NULL DEFAULT 'awaiting_approval',
  targets_json TEXT DEFAULT '{}',
  analysis_json TEXT DEFAULT '{}',
  plan_json TEXT DEFAULT '{}',
  result_json TEXT DEFAULT '{}',
  error TEXT,
  model TEXT,
  provider_name TEXT,
  work_dir TEXT,
  archive_path TEXT,
  pause_requested INTEGER DEFAULT 0,
  cancel_requested INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS builder_steps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL REFERENCES builder_jobs(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  key TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  detail TEXT DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 0,
  started_at TEXT,
  finished_at TEXT
);
CREATE TABLE IF NOT EXISTS builder_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL REFERENCES builder_jobs(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  content TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'app',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(job_id, path)
);
CREATE TABLE IF NOT EXISTS builder_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL REFERENCES builder_jobs(id) ON DELETE CASCADE,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  level TEXT NOT NULL DEFAULT 'info',
  step_key TEXT DEFAULT '',
  message TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS builder_bugs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL REFERENCES builder_jobs(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  root_cause TEXT DEFAULT '',
  component TEXT DEFAULT '',
  file_modified TEXT DEFAULT '',
  fix TEXT DEFAULT '',
  test_used TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'unresolved',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS builder_artifacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL REFERENCES builder_jobs(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  path TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_builder_steps_job ON builder_steps(job_id);
CREATE INDEX IF NOT EXISTS idx_builder_files_job ON builder_files(job_id);
CREATE INDEX IF NOT EXISTS idx_builder_logs_job ON builder_logs(job_id);
CREATE INDEX IF NOT EXISTS idx_builder_bugs_job ON builder_bugs(job_id);
CREATE INDEX IF NOT EXISTS idx_builder_artifacts_job ON builder_artifacts(job_id);
`);

export const STEPS = [
  { key: 'idea', title: 'Idea Submitted' },
  { key: 'requirements', title: 'Understanding Requirements' },
  { key: 'planning', title: 'Project Planning' },
  { key: 'architecture', title: 'Architecture Design' },
  { key: 'frontend', title: 'Building Frontend' },
  { key: 'backend', title: 'Building Backend' },
  { key: 'database', title: 'Database Integration' },
  { key: 'testing', title: 'Application Testing' },
  { key: 'debugging', title: 'Automatic Debugging' },
  { key: 'android', title: 'Android Build' },
  { key: 'deploy', title: 'Production Deployment' },
  { key: 'delivery', title: 'Final Delivery' },
];
export function parseJson(text, fallback) {
  try { return text ? JSON.parse(text) : fallback; } catch { return fallback; }
}

export function jobWorkDir(id) {
  return path.join(PROJECTS_ROOT, `job-${id}`);
}

export function createJob({ title, idea, constraints, level, targets, analysis, plan }) {
  const info = db.prepare(
    `INSERT INTO builder_jobs (title, idea, constraints, level, status, targets_json, analysis_json, plan_json)
     VALUES (?, ?, ?, ?, 'awaiting_approval', ?, ?, ?)`
  ).run(title, idea, constraints || '', level === 'advanced' ? 'advanced' : 'beginner', JSON.stringify(targets || {}), JSON.stringify(analysis || {}), JSON.stringify(plan || {}));
  const id = Number(info.lastInsertRowid);
  const workDir = jobWorkDir(id);
  fs.mkdirSync(workDir, { recursive: true });
  db.prepare('UPDATE builder_jobs SET work_dir = ? WHERE id = ?').run(workDir, id);
  const ins = db.prepare('INSERT INTO builder_steps (job_id, idx, key, title, status) VALUES (?, ?, ?, ?, ?)');
  STEPS.forEach((s, i) => ins.run(id, i, s.key, s.title, 'pending'));
  return id;
}

export function requireJob(id) {
  const job = db.prepare('SELECT * FROM builder_jobs WHERE id = ?').get(id);
  if (!job) throw new AppError('Builder job not found.', { status: 404, code: 'JOB_NOT_FOUND' });
  return job;
}

export function updateJob(id, patch) {
  const allowed = ['status', 'error', 'model', 'provider_name', 'archive_path', 'result_json', 'pause_requested', 'cancel_requested', 'plan_json'];
  const keys = Object.keys(patch).filter((k) => allowed.includes(k));
  if (!keys.length) return;
  const sql = `UPDATE builder_jobs SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`;
  db.prepare(sql).run(...keys.map((k) => patch[k]), id);
}

/** Reset only the stages that still need work. Keeps finished and skipped stages; delivery always reruns. */
export function resetStepsForRetry(jobId) {
  for (const s of getSteps(jobId)) {
    if (s.idx < 4) continue;
    if ((s.status === 'done' || s.status === 'skipped') && s.key !== 'delivery') continue;
    updateStep(jobId, s.key, { status: 'pending', detail: '', attempts: 0, started_at: null, finished_at: null });
  }
}

export function updateStep(jobId, key, patch) {
  const sets = [];
  const vals = [];
  for (const k of ['status', 'detail', 'attempts', 'started_at', 'finished_at']) {
    if (k in patch) { sets.push(`${k} = ?`); vals.push(patch[k]); }
  }
  if (!sets.length) return;
  db.prepare(`UPDATE builder_steps SET ${sets.join(', ')} WHERE job_id = ? AND key = ?`).run(...vals, jobId, key);
}

export function startStep(jobId, key, detail = '') {
  updateStep(jobId, key, { status: 'running', detail, started_at: new Date().toISOString(), finished_at: null });
}

export function finishStep(jobId, key, status, detail = '') {
  updateStep(jobId, key, { status, detail, finished_at: new Date().toISOString() });
}

export function bumpStepAttempts(jobId, key) {
  db.prepare('UPDATE builder_steps SET attempts = attempts + 1 WHERE job_id = ? AND key = ?').run(jobId, key);
  return db.prepare('SELECT attempts FROM builder_steps WHERE job_id = ? AND key = ?').get(jobId, key)?.attempts || 0;
}

export function getSteps(jobId) {
  return db.prepare('SELECT idx, key, title, status, detail, attempts, started_at, finished_at FROM builder_steps WHERE job_id = ? ORDER BY idx ASC').all(jobId);
}

export function addLog(jobId, level, stepKey, message) {
  const text = String(message ?? '').slice(0, 6000);
  db.prepare('INSERT INTO builder_logs (job_id, level, step_key, message) VALUES (?, ?, ?, ?)').run(jobId, level, stepKey || '', text);
}

export function getLogs(jobId, limit = 300) {
  const rows = db.prepare('SELECT id, ts, level, step_key, message FROM builder_logs WHERE job_id = ? ORDER BY id DESC LIMIT ?').all(jobId, limit);
  return rows.reverse();
}

// ---------- files ----------
export function saveFile(jobId, filePath, content, kind) {
  db.prepare(
    `INSERT INTO builder_files (job_id, path, content, kind, updated_at) VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(job_id, path) DO UPDATE SET content = excluded.content, kind = excluded.kind, updated_at = datetime('now')`
  ).run(jobId, filePath, content, kind);
  const full = path.join(jobWorkDir(jobId), filePath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

export function listFiles(jobId) {
  return db.prepare('SELECT path, kind, length(content) AS size, updated_at FROM builder_files WHERE job_id = ? ORDER BY path ASC').all(jobId);
}

export function getFileContent(jobId, filePath) {
  const row = db.prepare('SELECT path, content, kind FROM builder_files WHERE job_id = ? AND path = ?').get(jobId, filePath);
  return row || null;
}

export function loadAllFiles(jobId) {
  return db.prepare('SELECT path, content, kind FROM builder_files WHERE job_id = ? ORDER BY path ASC').all(jobId);
}

// ---------- bugs / artifacts ----------
export function addBug(jobId, bug) {
  const info = db.prepare(
    `INSERT INTO builder_bugs (job_id, description, root_cause, component, file_modified, fix, test_used, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(jobId, String(bug.description || '').slice(0, 2000), String(bug.rootCause || '').slice(0, 4000), String(bug.component || '').slice(0, 500), String(bug.fileModified || '').slice(0, 1000), String(bug.fix || '').slice(0, 4000), String(bug.testUsed || '').slice(0, 1000), bug.status || 'unresolved');
  return Number(info.lastInsertRowid);
}
const BUG_COLUMNS = { rootCause: 'root_cause', component: 'component', fileModified: 'file_modified', fix: 'fix', testUsed: 'test_used', status: 'status' };
export function updateBug(id, patch) {
  const keys = Object.keys(patch).filter((k) => k in BUG_COLUMNS);
  if (!keys.length) return;
  db.prepare(`UPDATE builder_bugs SET ${keys.map((k) => `${BUG_COLUMNS[k]} = ?`).join(', ')} WHERE id = ?`)
    .run(...keys.map((k) => String(patch[k] ?? '').slice(0, 4000)), id);
}
export function listBugs(jobId) {
  return db.prepare('SELECT id, description, root_cause, component, file_modified, fix, test_used, status, created_at FROM builder_bugs WHERE job_id = ? ORDER BY id ASC').all(jobId);
}
export function addArtifact(jobId, { kind, label, filePath, size }) {
  db.prepare('DELETE FROM builder_artifacts WHERE job_id = ? AND kind = ?').run(jobId, kind);
  db.prepare('INSERT INTO builder_artifacts (job_id, kind, label, path, size) VALUES (?, ?, ?, ?, ?)').run(jobId, kind, label, filePath, size || 0);
}
export function listArtifacts(jobId) {
  return db.prepare('SELECT id, kind, label, path, size, created_at FROM builder_artifacts WHERE job_id = ? ORDER BY id ASC').all(jobId);
}

export function deleteJob(id) {
  const job = requireJob(id);
  if (['running', 'queued'].includes(job.status)) throw new AppError('Stop the running build before deleting this job.', { code: 'JOB_RUNNING' });
  const files = [job.archive_path, ...db.prepare('SELECT path FROM builder_artifacts WHERE job_id = ?').all(id).map((a) => a.path)].filter(Boolean);
  db.prepare('DELETE FROM builder_jobs WHERE id = ?').run(id);
  const root = path.resolve(PROJECTS_ROOT);
  for (const file of [jobWorkDir(id), ...files]) {
    const resolved = path.resolve(file);
    // Only delete inside the builder projects folder; never touch other files.
    if (!resolved.startsWith(root + path.sep)) continue;
    try { fs.rmSync(resolved, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

/** Mark jobs interrupted by a server restart as paused so the user can resume. */
export function recoverInterruptedJobs() {
  const rows = db.prepare("SELECT id FROM builder_jobs WHERE status IN ('running', 'queued', 'cancelling')").all();
  for (const row of rows) {
    db.prepare("UPDATE builder_steps SET status = 'pending', detail = 'Interrupted by a server restart. Press Resume to run this step again.' WHERE job_id = ? AND status = 'running'").run(row.id);
    db.prepare("UPDATE builder_jobs SET status = 'paused', error = 'Server restarted during the build. Press Resume to continue.', updated_at = datetime('now') WHERE id = ?").run(row.id);
    addLog(row.id, 'warn', '', 'Server restarted while this job was active. The job was paused and can be resumed.');
  }
  return rows.length;
}

export function jobSummary(row) {
  return {
    id: row.id, title: row.title, idea: row.idea, constraints: row.constraints, level: row.level,
    status: row.status, targets: parseJson(row.targets_json, {}),
    analysis: parseJson(row.analysis_json, {}), plan: parseJson(row.plan_json, {}),
    result: parseJson(row.result_json, {}), error: row.error, model: row.model,
    providerName: row.provider_name, createdAt: row.created_at, updatedAt: row.updated_at,
    workDir: row.work_dir, archivePath: row.archive_path,
    pauseRequested: !!row.pause_requested, cancelRequested: !!row.cancel_requested,
  };
}
