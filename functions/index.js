import { onRequest } from 'firebase-functions/v2/https';
import { setGlobalOptions } from 'firebase-functions/v2';
import { app } from './server/app.js';

// One instance only: the SQLite snapshot in Firestore must have a single writer.
setGlobalOptions({
  region: 'asia-south1',
  maxInstances: 1,
  memory: '512MiB',
  timeoutSeconds: 120,
});

export const api = onRequest(app);
