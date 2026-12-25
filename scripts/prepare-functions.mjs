// Copies the server code into functions/server so the Cloud Function bundle has it.
// Runs automatically before `firebase deploy` (see firebase.json predeploy).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'server');
const dst = path.join(root, 'functions', 'server');

fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log('[prepare-functions] Copied server/ to functions/server/');
