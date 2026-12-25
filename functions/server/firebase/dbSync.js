/**
 * Cloud mode storage helper.
 *
 * Cloud Functions have no persistent disk, so the SQLite database file is kept in
 * Firestore as a compressed snapshot (collection "state", document "db").
 * On cold start the snapshot is restored to /tmp. Every few seconds the file is
 * checkpointed and, if it changed, saved back to Firestore.
 * Only one function instance runs at a time (maxInstances: 1), so the snapshot
 * cannot diverge between instances.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const COLLECTION = 'state';
const DOC = 'db';
let appReady = false;

function docRef() {
  if (!appReady) {
    if (getApps().length === 0) initializeApp();
    appReady = true;
  }
  return getFirestore().collection(COLLECTION).doc(DOC);
}

function sha1(buf) {
  return crypto.createHash('sha1').update(buf).digest('hex');
}

/** Restore the latest saved database snapshot into dbPath (if one exists). */
export async function loadCloudSnapshot(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  try {
    const snap = await docRef().get();
    const data = snap.exists ? snap.data() : null;
    if (data?.data) {
      const raw = Buffer.from(String(data.data), 'base64');
      fs.writeFileSync(dbPath, zlib.gunzipSync(raw));
      console.log(`[cloud-db] Restored snapshot (${data.savedAt || 'unknown time'}).`);
    } else {
      console.log('[cloud-db] No snapshot yet. Starting with a new database.');
    }
  } catch (err) {
    // Never block startup on a snapshot read problem. The app starts empty.
    console.error('[cloud-db] Could not load snapshot:', err?.message || err);
  }
}

/** Start the periodic save loop for the SQLite database file. */
export function startCloudSync(db, dbPath) {
  let lastHash = '';
  let saving = false;

  async function flush() {
    if (saving || !fs.existsSync(dbPath)) return;
    saving = true;
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      const buf = fs.readFileSync(dbPath);
      const hash = sha1(buf);
      if (hash === lastHash) return;
      const gz = zlib.gzipSync(buf);
      await docRef().set({
        data: gz.toString('base64'),
        size: buf.length,
        savedAt: new Date().toISOString(),
      });
      lastHash = hash;
    } catch (err) {
      console.error('[cloud-db] Save failed:', err?.message || err);
    } finally {
      saving = false;
    }
  }

  const timer = setInterval(flush, 1500);
  timer.unref?.();

  async function flushAndExit() {
    clearInterval(timer);
    await flush();
    process.exit(0);
  }
  process.on('SIGTERM', flushAndExit);
  process.on('SIGINT', flushAndExit);
  return flush;
}
