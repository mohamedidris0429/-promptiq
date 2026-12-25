import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const CLOUD_MODE = process.env.PROMPTIQ_CLOUD === '1';
export const DATA_DIR = process.env.PROMPTIQ_DATA_DIR || (CLOUD_MODE ? path.join(os.tmpdir(), 'promptiq') : path.join(ROOT, 'data'));
export const CLIENT_DIST = path.join(ROOT, 'client', 'dist');
export const PORT = Number(process.env.PROMPTIQ_PORT || 8787);
export const HOST = process.env.PROMPTIQ_HOST || '127.0.0.1';

fs.mkdirSync(DATA_DIR, { recursive: true });

/** Load or create the local encryption key used to protect stored API keys. */
function loadEncryptionKey() {
  const fromEnv = process.env.PROMPTIQ_ENCRYPTION_KEY;
  if (fromEnv && fromEnv.length >= 32) {
    return Buffer.from(fromEnv, 'utf8').subarray(0, 32);
  }
  if (CLOUD_MODE) {
    throw new Error('PROMPTIQ_ENCRYPTION_KEY must be set (32+ characters) when PROMPTIQ_CLOUD=1.');
  }
  const keyFile = path.join(DATA_DIR, '.secret.key');
  try {
    const hex = fs.readFileSync(keyFile, 'utf8').trim();
    if (hex.length === 64) return Buffer.from(hex, 'hex');
  } catch {
    /* first run */
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyFile, key.toString('hex'), { mode: 0o600 });
  return key;
}

export const ENCRYPTION_KEY = loadEncryptionKey();

export const LIMITS = {
  maxInputChars: 20000,
  maxImageBytes: 10 * 1024 * 1024,
  maxAudioBytes: 20 * 1024 * 1024,
  aiRequestsPerMinute: Number(process.env.PROMPTIQ_RATE_LIMIT || 60),
};
