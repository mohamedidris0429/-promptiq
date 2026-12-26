import { Router } from 'express';
import { db } from '../db.js';
import { AppError } from '../errors.js';

export const promptsRouter = Router();

const MODULES = ['architect', 'generator', 'voice', 'image', 'planner', 'app', 'research'];

function rowSummary(r) {
  let meta = null;
  try { meta = r.meta_json ? JSON.parse(r.meta_json) : null; } catch { meta = null; }
  return {
    id: r.id, module: r.module, title: r.title, userInput: r.user_input, output: r.output,
    language: r.language, mode: r.mode, model: r.model, providerName: r.provider_name,
    isSaved: !!r.is_saved, createdAt: r.created_at, updatedAt: r.updated_at, meta,
  };
}

promptsRouter.get('/', (req, res) => {
  const filter = String(req.query.filter || 'history');
  const moduleName = req.query.module ? String(req.query.module) : '';
  const q = String(req.query.q || '').trim();
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  const where = [];
  const params = [];
  if (filter === 'saved') where.push('is_saved = 1');
  if (moduleName && MODULES.includes(moduleName)) { where.push('module = ?'); params.push(moduleName); }
  if (q) { where.push('(title LIKE ? OR user_input LIKE ? OR output LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS c FROM prompts ${whereSql}`).get(...params).c;
  const rows = db.prepare(`SELECT * FROM prompts ${whereSql} ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
  res.json({ total, items: rows.map(rowSummary) });
});

promptsRouter.get('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM prompts WHERE id = ?').get(Number(req.params.id));
  if (!row) throw new AppError('Prompt not found.', { status: 404, code: 'NOT_FOUND' });
  const versions = db.prepare('SELECT id, created_at FROM prompt_versions WHERE prompt_id = ? ORDER BY id DESC').all(row.id);
  res.json({ item: rowSummary(row), versions });
});

promptsRouter.get('/:id/versions/:versionId', (req, res) => {
  const v = db.prepare('SELECT * FROM prompt_versions WHERE id = ? AND prompt_id = ?').get(Number(req.params.versionId), Number(req.params.id));
  if (!v) throw new AppError('Version not found.', { status: 404, code: 'NOT_FOUND' });
  res.json({ version: { id: v.id, output: v.output, createdAt: v.created_at } });
});

promptsRouter.post('/', (req, res) => {
  const b = req.body || {};
  const input = String(b.userInput || '').trim();
  const output = String(b.output || '').trim();
  if (!output) throw new AppError('Output is required.', { code: 'EMPTY_OUTPUT' });
  const moduleName = MODULES.includes(b.module) ? b.module : 'generator';
  const title = String(b.title || '').trim() || makeTitle(input || output);
  const info = db.prepare(
    `INSERT INTO prompts (module, title, user_input, output, language, mode, model, provider_name, meta_json, is_saved)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(moduleName, title.slice(0, 120), input, output, b.language || 'auto', b.mode || 'balanced', b.model || '', b.providerName || '', JSON.stringify(b.meta || null), b.isSaved ? 1 : 0);
  const row = db.prepare('SELECT * FROM prompts WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ item: rowSummary(row) });
});

promptsRouter.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM prompts WHERE id = ?').get(id);
  if (!row) throw new AppError('Prompt not found.', { status: 404, code: 'NOT_FOUND' });
  const b = req.body || {};
  const newOutput = typeof b.output === 'string' && b.output.trim() ? b.output.trim() : row.output;
  const newTitle = typeof b.title === 'string' && b.title.trim() ? b.title.trim().slice(0, 120) : row.title;
  const newSaved = typeof b.isSaved === 'boolean' ? (b.isSaved ? 1 : 0) : row.is_saved;

  if (newOutput !== row.output) {
    db.prepare('INSERT INTO prompt_versions (prompt_id, output) VALUES (?, ?)').run(id, row.output);
    // Keep only the latest 10 versions per prompt.
    db.prepare('DELETE FROM prompt_versions WHERE prompt_id = ? AND id NOT IN (SELECT id FROM prompt_versions WHERE prompt_id = ? ORDER BY id DESC LIMIT 10)').run(id, id);
  }
  db.prepare("UPDATE prompts SET output = ?, title = ?, is_saved = ?, updated_at = datetime('now') WHERE id = ?")
    .run(newOutput, newTitle, newSaved, id);
  const updated = db.prepare('SELECT * FROM prompts WHERE id = ?').get(id);
  res.json({ item: rowSummary(updated) });
});

promptsRouter.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM prompts WHERE id = ?').run(Number(req.params.id));
  if (info.changes === 0) throw new AppError('Prompt not found.', { status: 404, code: 'NOT_FOUND' });
  res.json({ ok: true });
});

promptsRouter.post('/clear-history', (_req, res) => {
  const info = db.prepare('DELETE FROM prompts WHERE is_saved = 0').run();
  res.json({ ok: true, deleted: Number(info.changes) });
});

export function makeTitle(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Untitled';
  return clean.length > 70 ? clean.slice(0, 70) + '…' : clean;
}
