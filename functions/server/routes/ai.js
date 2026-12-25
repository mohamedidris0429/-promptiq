import { Router } from 'express';
import multer from 'multer';
import { db, getPreferences, savePreferences, DEFAULT_PREFS } from '../db.js';
import { AppError } from '../errors.js';
import { LIMITS } from '../config.js';
import { routeSummary, runSpeech } from '../ai/router.js';
import { generatePrompt, researchBrief } from '../engine/promptEngine.js';
import { planProject } from '../engine/planner.js';
import { architectPlan } from '../engine/architect.js';
import { analyzeImage } from '../engine/imageEngine.js';
import { transcribeAudio } from '../ai/client.js';
import { resolveRoute } from '../ai/router.js';
import { detectImageType } from '../engine/imageEngine.js';
import { makeTitle } from './prompts.js';

export const aiRouter = Router();

const uploadImage = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITS.maxImageBytes, files: 1 } });
const uploadAudio = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITS.maxAudioBytes, files: 1 } });

function validateInput(input) {
  const text = String(input || '').trim();
  if (text.length > LIMITS.maxInputChars) {
    throw new AppError(`Input is too long (${text.length} characters). The limit is ${LIMITS.maxInputChars}.`, { code: 'INPUT_TOO_LONG' });
  }
  return text;
}

function saveResult({ moduleName, userInput, result, isSaved = false }) {
  const output = result.output;
  const meta = result.meta || {};
  const info = db.prepare(
    `INSERT INTO prompts (module, title, user_input, output, language, mode, model, provider_name, meta_json, is_saved)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    moduleName, makeTitle(userInput || (moduleName === 'image' ? 'Image analysis' : 'Generated prompt')), userInput, output,
    meta.language || 'auto', meta.mode || 'balanced', meta.model || '', meta.provider || '', JSON.stringify(meta), isSaved ? 1 : 0
  );
  return Number(info.lastInsertRowid);
}

aiRouter.get('/status', (_req, res) => {
  const prefs = getPreferences();
  res.json({ route: routeSummary(), preferences: prefs, limits: { maxInputChars: LIMITS.maxInputChars, maxImageBytes: LIMITS.maxImageBytes, maxAudioBytes: LIMITS.maxAudioBytes } });
});

aiRouter.get('/settings', (_req, res) => {
  res.json({ preferences: getPreferences(), defaults: DEFAULT_PREFS });
});

aiRouter.put('/settings', (req, res) => {
  const body = req.body || {};
  const allowed = Object.keys(DEFAULT_PREFS);
  const patch = {};
  for (const key of allowed) {
    if (key in body) patch[key] = body[key];
  }
  // Basic type / range guards
  if ('silenceMs' in patch) patch.silenceMs = Math.min(5000, Math.max(600, Number(patch.silenceMs) || 1800));
  if ('maxRecordMs' in patch) patch.maxRecordMs = Math.min(180000, Math.max(5000, Number(patch.maxRecordMs) || 60000));
  if ('speechRate' in patch) patch.speechRate = Math.min(2, Math.max(0.5, Number(patch.speechRate) || 1));
  if ('speechPitch' in patch) patch.speechPitch = Math.min(2, Math.max(0.5, Number(patch.speechPitch) || 1));
  if ('sttEngine' in patch && !['auto', 'server', 'browser'].includes(patch.sttEngine)) patch.sttEngine = 'auto';
  if ('appDevLevel' in patch && !['beginner', 'advanced'].includes(patch.appDevLevel)) patch.appDevLevel = 'beginner';
  res.json({ preferences: savePreferences(patch) });
});

// ----- Prompt generator (dashboard + Prompt Generator page + voice submit) -----
aiRouter.post('/prompt/generate', async (req, res) => {
  const b = req.body || {};
  const input = validateInput(b.input);
  const result = await generatePrompt({
    input,
    mode: b.mode,
    language: b.language,
    action: b.action || 'new',
    previousOutput: typeof b.previousOutput === 'string' ? b.previousOutput : '',
    modelOverride: b.modelOverride,
  });
  if (result.needsClarification) {
    return res.json({ needsClarification: true, questions: result.questions, meta: result.meta });
  }
  let promptId = null;
  if (result.meta?.action === 'new' || !result.meta?.action) {
    promptId = saveResult({ moduleName: b.module === 'voice' ? 'voice' : 'generator', userInput: input, result });
  }
  res.json({ output: result.output, meta: result.meta, promptId });
});

// ----- Research assistant -----
aiRouter.post('/research', async (req, res) => {
  const b = req.body || {};
  const input = validateInput(b.input);
  const result = await researchBrief({
    input, mode: b.mode, language: b.language, action: b.action || 'new',
    previousOutput: typeof b.previousOutput === 'string' ? b.previousOutput : '', modelOverride: b.modelOverride,
  });
  let promptId = null;
  if ((b.action || 'new') === 'new') promptId = saveResult({ moduleName: 'research', userInput: input, result });
  res.json({ output: result.output, meta: result.meta, promptId });
});

// ----- Project planner + App development planner -----
aiRouter.post('/planner/plan', async (req, res) => {
  const b = req.body || {};
  const input = validateInput(b.input);
  const moduleName = b.module === 'app' ? 'app' : 'planner';
  const prefs = getPreferences();
  const result = await planProject({
    input, moduleName, mode: b.mode, language: b.language,
    appDevLevel: b.appDevLevel || prefs.appDevLevel,
    action: b.action || 'new', previousOutput: typeof b.previousOutput === 'string' ? b.previousOutput : '',
    modelOverride: b.modelOverride,
  });
  let promptId = null;
  if ((b.action || 'new') === 'new') promptId = saveResult({ moduleName, userInput: input, result });
  res.json({ output: result.output, meta: result.meta, promptId });
});

// ----- Project Architect (idea -> complete project blueprint) -----
aiRouter.post('/architect/plan', async (req, res) => {
  const b = req.body || {};
  const input = validateInput(b.input);
  const action = ['regenerate', 'improve', 'detailed', 'simplify'].includes(b.action) ? b.action : 'new';
  const requestedId = Number.isInteger(b.promptId) ? b.promptId : null;
  const result = await architectPlan({
    input,
    mode: b.mode,
    language: b.language,
    level: b.level === 'advanced' || b.level === 'beginner' ? b.level : (getPreferences().appDevLevel || 'beginner'),
    action,
    previousOutput: typeof b.previousOutput === 'string' ? b.previousOutput : '',
    constraints: typeof b.constraints === 'string' ? b.constraints : '',
    force: b.force === true,
    autoRepair: b.autoRepair !== false,
    findings: Array.isArray(b.findings) ? b.findings.filter((f) => typeof f === 'string').slice(0, 30) : [],
    modelOverride: b.modelOverride,
  });
  if (result.needsClarification) {
    return res.json({ needsClarification: true, questions: result.questions, analysis: result.analysis });
  }
  let promptId = null;
  if (action === 'new') {
    promptId = saveResult({ moduleName: 'architect', userInput: input, result });
  } else if (requestedId) {
    // A transformation of an existing blueprint is stored as a new version of the same record.
    const row = db.prepare('SELECT * FROM prompts WHERE id = ?').get(requestedId);
    if (row && row.module === 'architect') {
      db.prepare('INSERT INTO prompt_versions (prompt_id, output) VALUES (?, ?)').run(requestedId, row.output);
      db.prepare('DELETE FROM prompt_versions WHERE prompt_id = ? AND id NOT IN (SELECT id FROM prompt_versions WHERE prompt_id = ? ORDER BY id DESC LIMIT 10)').run(requestedId, requestedId);
      db.prepare("UPDATE prompts SET output = ?, meta_json = ?, model = ?, provider_name = ?, updated_at = datetime('now') WHERE id = ?")
        .run(result.output, JSON.stringify(result.meta || {}), result.meta?.model || '', result.meta?.provider || '', requestedId);
      promptId = requestedId;
    }
  }
  res.json({ output: result.output, meta: result.meta, promptId, analysis: result.meta?.analysis || null });
});

// ----- Image analyzer -----
aiRouter.post('/image/analyze', uploadImage.single('image'), async (req, res) => {
  if (!req.file) throw new AppError('No image was uploaded.', { code: 'NO_IMAGE' });
  if (!detectImageType(req.file.buffer)) {
    throw new AppError('Unsupported image format. Upload a JPG, PNG or WEBP file.', { status: 415, code: 'INVALID_IMAGE' });
  }
  const b = req.body || {};
  const result = await analyzeImage({
    buffer: req.file.buffer,
    declaredMime: req.file.mimetype,
    userNote: validateInput(b.note || ''),
    purpose: ['auto', 'generate', 'edit'].includes(b.purpose) ? b.purpose : 'auto',
    language: b.language || 'auto',
    modelOverride: b.modelOverride,
  });
  const promptId = saveResult({ moduleName: 'image', userInput: (b.note || '').trim() || 'Analyze image', result });
  res.json({ output: result.output, meta: result.meta, promptId });
});

// ----- Voice: Speech-to-Text -----
aiRouter.post('/voice/transcribe', uploadAudio.single('audio'), async (req, res) => {
  if (!req.file || !req.file.buffer || req.file.buffer.length < 1200) {
    throw new AppError('The recording is empty or too short. Hold the microphone button and speak, then try again.', { status: 400, code: 'EMPTY_AUDIO' });
  }
  const b = req.body || {};
  const route = resolveRoute('stt');
  const result = await transcribeAudio({
    provider: route.provider,
    model: route.model,
    buffer: req.file.buffer,
    mimeType: req.file.mimetype || 'audio/webm',
    filename: req.file.originalname || 'recording.webm',
    language: b.language || getPreferences().speechLanguage || 'auto',
  });
  if (result.text.replace(/[^\p{L}\p{N}]/gu, '').length < 1) {
    throw new AppError('No clear speech was recognized. Please repeat.', { status: 422, code: 'EMPTY_TRANSCRIPTION' });
  }
  res.json({ text: result.text, model: result.model, provider: route.provider.name });
});

// ----- Voice: Text-to-Speech -----
aiRouter.post('/voice/speak', async (req, res) => {
  const b = req.body || {};
  const input = validateInput(b.input || '');
  if (!input) throw new AppError('No text to speak.', { code: 'EMPTY_INPUT' });
  // Some TTS APIs cap input length. Keep it to a safe size.
  const clipped = input.length > 4000 ? input.slice(0, 4000) : input;
  const result = await runSpeech({ input: clipped, voice: b.voice });
  res.setHeader('Content-Type', result.contentType);
  res.setHeader('Cache-Control', 'no-store');
  res.send(result.buffer);
});

// Multer / body-parser error handling for this router's routes
aiRouter.use((err, _req, res, next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: { code: 'FILE_TOO_LARGE', message: 'The uploaded file is too large. Maximum size is 10 MB for images and 20 MB for audio.' } });
  }
  next(err);
});
