import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, LIMITS } from '../config.js';
import { AppError } from '../errors.js';
import { db } from '../db.js';
import { analyzeIdea } from '../engine/requirements.js';
import { detectCapabilities } from '../builder/capabilities.js';
import { buildPlan } from '../builder/planner.js';
import { startJob, retryJob, isJobActive } from '../builder/executor.js';
import {
  STEPS, createJob, requireJob, updateJob, getSteps, listFiles, getFileContent, getLogs,
  listBugs, listArtifacts, jobSummary, deleteJob, updateStep, addLog,
} from '../builder/store.js';

export const builderRouter = Router();

const buildLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: Math.max(10, LIMITS.aiRequestsPerMinute),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: { code: 'APP_RATE_LIMITED', message: 'Too many build requests. Wait a minute and try again.' } });
  },
});

function cleanText(text, max) {
  const s = String(text ?? '').trim();
  if (s.length > max) throw new AppError(`Input is too long (${s.length} characters). The limit is ${max}.`, { code: 'INPUT_TOO_LONG' });
  return s;
}

function jobIdFrom(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('Invalid job id.', { status: 400, code: 'BAD_JOB_ID' });
  return id;
}

function jobDetails(id) {
  const row = requireJob(id);
  return {
    job: jobSummary(row),
    steps: getSteps(id),
    files: listFiles(id),
    bugs: listBugs(id),
    artifacts: listArtifacts(id).map((a) => ({ id: a.id, kind: a.kind, label: a.label, size: a.size, createdAt: a.created_at })),
    logs: getLogs(id, 400),
  };
}

builderRouter.get('/capabilities', async (_req, res) => {
  res.json({ capabilities: await detectCapabilities({ fresh: true }) });
});

builderRouter.get('/jobs', (_req, res) => {
  const rows = db.prepare('SELECT * FROM builder_jobs ORDER BY id DESC LIMIT 50').all();
  res.json({ jobs: rows.map((r) => ({ id: r.id, title: r.title, idea: r.idea, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at })) });
});

builderRouter.post('/jobs', buildLimiter, async (req, res) => {
  const b = req.body || {};
  const idea = cleanText(b.idea, 4000);
  if (!idea || idea.length < 2) throw new AppError('Write your idea in one line first.', { code: 'EMPTY_IDEA' });
  const constraints = cleanText(b.constraints || '', 2000);
  const level = b.level === 'advanced' ? 'advanced' : 'beginner';
  const targets = {};
  if (typeof b.targets?.android === 'boolean') targets.android = b.targets.android;
  if (typeof b.targets?.deploy === 'boolean') targets.deploy = b.targets.deploy;
  const analysis = analyzeIdea(idea, constraints);
  const plan = buildPlan({ idea, constraints, analysis, targets, level });
  const id = createJob({ title: plan.title, idea, constraints, level, targets: { android: plan.android.requested, deploy: plan.deployment.required }, analysis, plan });
  // Steps 1-4 are real outputs of the deterministic engines (idea, analysis, plan, architecture).
  updateStep(id, 'idea', { status: 'done', detail: `Idea received: "${idea.slice(0, 200)}"`, started_at: new Date().toISOString(), finished_at: new Date().toISOString() });
  updateStep(id, 'requirements', { status: 'done', detail: `Category: ${analysis.categoryLabel}. Purpose: ${analysis.purpose}. Users: ${(analysis.targetUsers || []).join(', ')}. ${analysis.functionalRequirements?.length || 0} requirement(s) identified; ${(analysis.assumptions || []).length} assumption(s) documented.`, started_at: new Date().toISOString(), finished_at: new Date().toISOString() });
  updateStep(id, 'planning', { status: 'done', detail: `Plan ready: ${plan.features.essential.length} essential, ${plan.features.recommended.length} recommended, ${plan.features.advanced.length} advanced and ${plan.features.future.length} future feature(s). Awaiting your approval to start coding.`, started_at: new Date().toISOString(), finished_at: new Date().toISOString() });
  updateStep(id, 'architecture', { status: 'done', detail: `${plan.architecture.type}. Stack: ${plan.stack.frontend} / ${plan.stack.backend} / ${plan.stack.database}.`, started_at: new Date().toISOString(), finished_at: new Date().toISOString() });
  if (b.autoApprove === true) startJob(id);
  res.status(201).json(jobDetails(id));
});

builderRouter.get('/jobs/:id', (req, res) => {
  res.json(jobDetails(jobIdFrom(req)));
});

builderRouter.get('/jobs/:id/files', (req, res) => {
  const id = jobIdFrom(req);
  requireJob(id);
  const filePath = String(req.query.path || '');
  const file = getFileContent(id, filePath);
  if (!file) throw new AppError('File not found in this job.', { status: 404, code: 'FILE_NOT_FOUND' });
  res.json({ file });
});

builderRouter.post('/jobs/:id/approve', buildLimiter, (req, res) => {
  const id = jobIdFrom(req);
  const job = requireJob(id);
  if (job.status !== 'awaiting_approval') throw new AppError('This job is not waiting for approval.', { code: 'BAD_JOB_STATE' });
  startJob(id);
  res.json(jobDetails(id));
});

builderRouter.post('/jobs/:id/pause', (req, res) => {
  const id = jobIdFrom(req);
  const job = requireJob(id);
  if (!['queued', 'running'].includes(job.status)) throw new AppError('Only a queued or running build can be paused.', { code: 'BAD_JOB_STATE' });
  // The executor checks this flag between every stage and inside running commands.
  updateJob(id, { pause_requested: 1 });
  res.json(jobDetails(id));
});

builderRouter.post('/jobs/:id/resume', (req, res) => {
  const id = jobIdFrom(req);
  const job = requireJob(id);
  if (job.status !== 'paused') throw new AppError('Only a paused build can be resumed.', { code: 'BAD_JOB_STATE' });
  startJob(id);
  res.json(jobDetails(id));
});

builderRouter.post('/jobs/:id/cancel', (req, res) => {
  const id = jobIdFrom(req);
  const job = requireJob(id);
  if (['running', 'queued'].includes(job.status)) {
    // The executor notices this flag, kills the running command and keeps written files.
    updateJob(id, { cancel_requested: 1 });
  } else if (['awaiting_approval', 'paused', 'blocked'].includes(job.status)) {
    // No executor is running for these states, so cancel directly.
    updateJob(id, { status: 'cancelled', pause_requested: 0, cancel_requested: 0 });
    addLog(id, 'warn', '', 'Job cancelled by user.');
  } else {
    throw new AppError('This build is not active.', { code: 'BAD_JOB_STATE' });
  }
  res.json(jobDetails(id));
});

builderRouter.post('/jobs/:id/retry', buildLimiter, (req, res) => {
  const id = jobIdFrom(req);
  retryJob(id);
  res.json(jobDetails(id));
});

function streamFile(res, filePath, downloadName) {
  const resolved = path.resolve(filePath);
  const root = path.resolve(DATA_DIR);
  if (!resolved.startsWith(root + path.sep)) throw new AppError('Invalid file path.', { code: 'BAD_PATH' });
  if (!fs.existsSync(resolved)) throw new AppError('File does not exist yet.', { status: 404, code: 'FILE_MISSING' });
  res.download(resolved, downloadName);
}

builderRouter.get('/jobs/:id/archive', (req, res) => {
  const id = jobIdFrom(req);
  const job = requireJob(id);
  if (!job.archive_path) throw new AppError('No source archive exists for this job yet.', { status: 404, code: 'NO_ARCHIVE' });
  streamFile(res, job.archive_path, path.basename(job.archive_path));
});

builderRouter.get('/jobs/:id/artifacts/:kind/download', (req, res) => {
  const id = jobIdFrom(req);
  requireJob(id);
  const kind = String(req.params.kind);
  const art = listArtifacts(id).find((a) => a.kind === kind);
  if (!art) throw new AppError('This artifact was not produced.', { status: 404, code: 'NO_ARTIFACT' });
  streamFile(res, art.path, path.basename(art.path));
});

builderRouter.delete('/jobs/:id', (req, res) => {
  const id = jobIdFrom(req);
  if (isJobActive(id)) throw new AppError('Stop the running build before deleting this job.', { code: 'JOB_RUNNING' });
  deleteJob(id);
  res.json({ ok: true });
});

builderRouter.get('/steps', (_req, res) => {
  res.json({ steps: STEPS });
});
