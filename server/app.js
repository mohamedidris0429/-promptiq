import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { CLIENT_DIST, LIMITS, CLOUD_MODE } from './config.js';
import { AppError } from './errors.js';
import './db.js';
import { providersRouter } from './routes/providers.js';
import { promptsRouter } from './routes/prompts.js';
import { aiRouter } from './routes/ai.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', CLOUD_MODE ? 1 : 'loopback');

// Local desktop mode only listens on loopback. Reject requests with another Host
// header so a web page cannot reach the local API through DNS rebinding.
if (!CLOUD_MODE) {
  const LOCAL_HOSTS = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
  app.use((req, res, next) => {
    const host = String(req.headers.host || '');
    if (!host || LOCAL_HOSTS.test(host)) return next();
    res.status(403).json({ error: { code: 'BAD_HOST', message: 'Requests must use localhost or 127.0.0.1 in the local app.' } });
  });
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      mediaSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", 'data:'],
    },
  },
  crossOriginEmbedderPolicy: false,
}));

app.use(express.json({ limit: '1mb' }));

// --- Rate limiting on AI routes (protects the user's API quota) ---
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: LIMITS.aiRequestsPerMinute,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: { code: 'APP_RATE_LIMITED', message: 'Too many AI requests. Wait a minute and try again.' } });
  },
});

app.get('/api/health', (_req, res) => res.json({ ok: true, name: 'PROMPTIQ', cloud: CLOUD_MODE, time: new Date().toISOString() }));

app.use('/api/providers', providersRouter);
app.use('/api/prompts', promptsRouter);
app.use('/api/ai', aiLimiter, aiRouter);

if (CLOUD_MODE) {
  // The AI Project Builder writes files and runs Gradle on this machine. It cannot run on Cloud Functions.
  app.use('/api/builder', (_req, res) => {
    res.status(503).json({
      error: {
        code: 'BUILDER_NOT_AVAILABLE',
        message: 'AI Project Builder runs only in the local desktop app. It needs Android build tools and file access, so it is off on the Firebase cloud deployment.',
      },
    });
  });
} else {
  const { builderRouter } = await import('./routes/builder.js');
  app.use('/api/builder', builderRouter);
  // Long-running builder jobs cannot survive a restart mid-step. Pause them so the user can resume.
  try {
    const { recoverInterruptedJobs } = await import('./builder/store.js');
    const recovered = recoverInterruptedJobs();
    if (recovered > 0) console.log(`[builder] Paused ${recovered} interrupted job(s) after restart.`);
  } catch (err) {
    console.error('[builder] Recovery check failed:', err.message);
  }
}

app.use('/api', (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API route not found.' } });
});

// --- Serve the built frontend (local production mode) ---
if (!CLOUD_MODE && fs.existsSync(path.join(CLIENT_DIST, 'index.html'))) {
  app.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
} else if (!CLOUD_MODE) {
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.status(200).type('text/plain').send('PROMPTIQ API is running. Start the frontend with "npm run dev" or build it with "npm run build".');
  });
}

// --- Central error handler: never leak secrets or stack traces ---
app.use((err, _req, res, _next) => {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, detail: err.detail || undefined } });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' } });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Request body is not valid JSON.' } });
  }
  console.error('[PROMPTIQ] Unexpected error:', err?.message || err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server. Please try again.' } });
});
