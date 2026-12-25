import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DATA_DIR, CLOUD_MODE } from './config.js';

const dbPath = path.join(DATA_DIR, 'promptiq.db');
if (CLOUD_MODE) {
  // Cloud: restore the latest database snapshot from Firestore before opening it.
  const { loadCloudSnapshot } = await import('./firebase/dbSync.js');
  await loadCloudSnapshot(dbPath);
}
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS providers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  api_key_enc TEXT,
  chat_model TEXT,
  vision_model TEXT,
  stt_model TEXT,
  tts_model TEXT,
  tts_voice TEXT,
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS prompts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  module TEXT NOT NULL,
  title TEXT NOT NULL,
  user_input TEXT NOT NULL,
  output TEXT NOT NULL,
  language TEXT DEFAULT 'auto',
  mode TEXT DEFAULT 'balanced',
  model TEXT,
  provider_name TEXT,
  meta_json TEXT,
  is_saved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS prompt_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prompt_id INTEGER NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
  output TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_prompts_module ON prompts(module);
CREATE INDEX IF NOT EXISTS idx_prompts_saved ON prompts(is_saved);
CREATE INDEX IF NOT EXISTS idx_versions_prompt ON prompt_versions(prompt_id);
`);

// --- Lightweight migrations for existing databases ---
function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
ensureColumn('providers', 'slug', 'TEXT');
ensureColumn('providers', 'api_type', "TEXT NOT NULL DEFAULT 'openai'");
ensureColumn('providers', 'models_json', 'TEXT');

if (CLOUD_MODE) {
  // Cloud: save the database to Firestore every few seconds when it changes.
  const { startCloudSync } = await import('./firebase/dbSync.js');
  startCloudSync(db, dbPath);
}

export function getSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return fallback;
  }
}

export function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, JSON.stringify(value));
  return value;
}

export const DEFAULT_PREFS = {
  language: 'auto',
  mode: 'balanced',
  voiceEnabled: true,
  autoSubmit: false,
  ttsEnabled: true,
  silenceMs: 1800,
  maxRecordMs: 60000,
  sttEngine: 'auto',
  sttLanguage: 'auto',
  speechRate: 1,
  speechPitch: 1,
  voiceName: '',
  speechLanguage: 'en-IN',
  appDevLevel: 'beginner',
};

export function getPreferences() {
  return { ...DEFAULT_PREFS, ...(getSetting('preferences', {}) || {}) };
}

export function savePreferences(patch) {
  const next = { ...getPreferences(), ...patch };
  setSetting('preferences', next);
  return next;
}
