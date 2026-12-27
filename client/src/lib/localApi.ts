import type { Preferences, StatusResponse } from './api';
import {
  listProvidersPublic, createProvider, updateProvider, removeProvider, activateProvider,
  fetchModelsHandler, testHandler, routeSummary, getActiveProvider, transcribeDirect,
} from './browserProvider';
import {
  demoList, demoGet, demoCreate, demoUpdate, demoDelete, demoClearHistory, demoVersion,
} from './demo';
import { generatePrompt, researchBrief } from '../engine/promptEngine.js';
import { planProject } from '../engine/planner.js';
import { architectPlan } from '../engine/architect.js';
import { analyzeImage, detectImageType } from '../engine/imageEngine.js';
import { resolveRoute } from '../engine/router.js';
import { AppError } from '../engine/errors.js';

/**
 * Browser-mode API for the static site (no backend).
 * Handles /api/* routes in this browser: provider settings and keys stay in
 * localStorage, prompts stay in the local history store, and AI requests go
 * from this browser straight to the configured provider.
 */

let localMode = false;
export function isLocalMode(): boolean {
  return localMode;
}
export function setLocalMode(value: boolean): void {
  localMode = value;
}

const PREFS_KEY = 'promptiq-prefs-v1';

const DEFAULT_PREFS: Preferences = {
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

function getPrefs(): Preferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const stored = raw ? JSON.parse(raw) : null;
    return { ...DEFAULT_PREFS, ...(stored && typeof stored === 'object' ? stored : {}) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs(patch: Record<string, unknown>): Preferences {
  const next: Preferences = { ...getPrefs() };
  for (const key of Object.keys(DEFAULT_PREFS) as Array<keyof Preferences>) {
    if (key in patch) (next as any)[key] = patch[key];
  }
  const clamp = (v: unknown, lo: number, hi: number, fallback: number) =>
    Math.min(hi, Math.max(lo, Number(v) || fallback));
  next.silenceMs = clamp(next.silenceMs, 600, 5000, 1800);
  next.maxRecordMs = clamp(next.maxRecordMs, 5000, 180000, 60000);
  next.speechRate = clamp(next.speechRate, 0.5, 2, 1);
  next.speechPitch = clamp(next.speechPitch, 0.5, 2, 1);
  for (const key of ['voiceEnabled', 'autoSubmit', 'ttsEnabled'] as const) {
    if (key in patch) next[key] = Boolean(patch[key]);
  }
  for (const key of ['language', 'sttLanguage', 'voiceName', 'speechLanguage'] as const) {
    if (key in patch) next[key] = String(patch[key] ?? '').slice(0, 60);
  }
  if (typeof patch.mode === 'string' && ['quick', 'balanced', 'expert'].includes(patch.mode)) {
    next.mode = patch.mode as Preferences['mode'];
  }
  if (!['auto', 'server', 'browser'].includes(String(next.sttEngine))) next.sttEngine = 'auto';
  if (!['beginner', 'advanced'].includes(String(next.appDevLevel))) next.appDevLevel = 'beginner';
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    /* storage blocked or full */
  }
  return next;
}

const LIMITS = {
  maxInputChars: 20000,
  maxImageBytes: 10 * 1024 * 1024,
  maxAudioBytes: 20 * 1024 * 1024,
};

function validateInput(input: unknown): string {
  const text = String(input || '').trim();
  if (text.length > LIMITS.maxInputChars) {
    throw new AppError(`Input is too long (${text.length} characters). The limit is ${LIMITS.maxInputChars}.`, { code: 'INPUT_TOO_LONG' });
  }
  return text;
}

function makeTitle(text: string): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Untitled';
  return clean.length > 70 ? clean.slice(0, 70) + '…' : clean;
}

function saveLocal({ moduleName, userInput, result }: { moduleName: any; userInput: string; result: any }): number {
  const meta = result.meta || {};
  const item = demoCreate({
    module: moduleName,
    title: makeTitle(userInput || (moduleName === 'image' ? 'Image analysis' : 'Generated prompt')),
    userInput,
    output: result.output,
    language: meta.language || 'auto',
    mode: meta.mode || 'balanced',
    meta,
    model: meta.model,
    providerName: meta.provider,
  });
  return item.id;
}

/** Handle one /api request locally. Returns undefined when the route is unknown. */
export async function localApi(method: string, fullPath: string, body: any, form?: FormData): Promise<unknown> {
  const [path, query = ''] = fullPath.split('?');
  const m = method.toUpperCase();
  const b = body || {};

  // ----- Status and preferences -----
  if (path === '/ai/status' && m === 'GET') {
    const res: StatusResponse = {
      route: routeSummary(),
      preferences: getPrefs(),
      limits: LIMITS,
    };
    return res;
  }
  if (path === '/ai/settings' && m === 'GET') {
    return { preferences: getPrefs(), defaults: DEFAULT_PREFS };
  }
  if (path === '/ai/settings' && m === 'PUT') {
    return { preferences: savePrefs(b) };
  }

  // ----- Providers -----
  if (path === '/providers' && m === 'GET') return { providers: listProvidersPublic() };
  if (path === '/providers' && m === 'POST') return createProvider(b);
  if (path === '/providers/fetch-models' && m === 'POST') return fetchModelsHandler(b);
  if (path === '/providers/test' && m === 'POST') return testHandler(b);
  let match: RegExpMatchArray | null;
  if ((match = path.match(/^\/providers\/(\d+)\/activate$/)) && m === 'POST') return activateProvider(Number(match[1]));
  if ((match = path.match(/^\/providers\/(\d+)$/))) {
    if (m === 'PUT') return updateProvider(Number(match[1]), b);
    if (m === 'DELETE') return removeProvider(Number(match[1]));
  }

  // ----- Prompts (browser history store) -----
  if (path === '/prompts' && m === 'GET') {
    const params = new URLSearchParams(query);
    const filter = params.get('filter') === 'saved' ? 'saved' : 'history';
    const res = demoList(filter, params.get('q') || '', params.get('module') || '');
    const limit = Number(params.get('limit') || 0);
    return { total: res.total, items: limit > 0 ? res.items.slice(0, limit) : res.items };
  }
  if (path === '/prompts/clear-history' && m === 'POST') return { deleted: demoClearHistory() };
  if ((match = path.match(/^\/prompts\/(\d+)\/versions\/(\d+)$/)) && m === 'GET') {
    const version = demoVersion(Number(match[1]), Number(match[2]));
    if (!version) throw new AppError('Version not found.', { status: 404, code: 'NOT_FOUND' });
    return { version };
  }
  if ((match = path.match(/^\/prompts\/(\d+)$/))) {
    const id = Number(match[1]);
    if (m === 'GET') {
      const res = demoGet(id);
      if (!res) throw new AppError('Prompt not found.', { status: 404, code: 'NOT_FOUND' });
      return res;
    }
    if (m === 'PUT') {
      const res = demoUpdate(id, {
        output: typeof b.output === 'string' ? b.output : undefined,
        isSaved: typeof b.isSaved === 'boolean' ? b.isSaved : undefined,
        meta: b.meta,
      });
      if (!res) throw new AppError('Prompt not found.', { status: 404, code: 'NOT_FOUND' });
      return res;
    }
    if (m === 'DELETE') {
      demoDelete(id);
      return { ok: true };
    }
  }

  // ----- AI generation (browser engine + direct provider call) -----
  if (path === '/ai/prompt/generate' && m === 'POST') {
    const input = validateInput(b.input);
    const result: any = await generatePrompt({
      input,
      mode: b.mode,
      language: b.language,
      action: b.action || 'new',
      previousOutput: typeof b.previousOutput === 'string' ? b.previousOutput : '',
      modelOverride: b.modelOverride,
    });
    if (result.needsClarification) {
      return { needsClarification: true, questions: result.questions, meta: result.meta };
    }
    let promptId: number | null = null;
    if (result.meta?.action === 'new' || !result.meta?.action) {
      promptId = saveLocal({ moduleName: b.module === 'voice' ? 'voice' : 'generator', userInput: input, result });
    }
    return { output: result.output, meta: result.meta, promptId };
  }

  if (path === '/ai/research' && m === 'POST') {
    const input = validateInput(b.input);
    const result: any = await researchBrief({
      input,
      mode: b.mode,
      language: b.language,
      action: b.action || 'new',
      previousOutput: typeof b.previousOutput === 'string' ? b.previousOutput : '',
      modelOverride: b.modelOverride,
    });
    let promptId: number | null = null;
    if ((b.action || 'new') === 'new') promptId = saveLocal({ moduleName: 'research', userInput: input, result });
    return { output: result.output, meta: result.meta, promptId };
  }

  if (path === '/ai/planner/plan' && m === 'POST') {
    const input = validateInput(b.input);
    const moduleName = b.module === 'app' ? 'app' : 'planner';
    const result: any = await planProject({
      input,
      moduleName,
      mode: b.mode,
      language: b.language,
      appDevLevel: b.appDevLevel || getPrefs().appDevLevel,
      action: b.action || 'new',
      previousOutput: typeof b.previousOutput === 'string' ? b.previousOutput : '',
      modelOverride: b.modelOverride,
    });
    let promptId: number | null = null;
    if ((b.action || 'new') === 'new') promptId = saveLocal({ moduleName, userInput: input, result });
    return { output: result.output, meta: result.meta, promptId };
  }

  if (path === '/ai/architect/plan' && m === 'POST') {
    const input = validateInput(b.input);
    const action = ['regenerate', 'improve', 'detailed', 'simplify'].includes(b.action) ? b.action : 'new';
    const requestedId = Number.isInteger(b.promptId) ? b.promptId : null;
    const result: any = await architectPlan({
      input,
      mode: b.mode,
      language: b.language,
      level: b.level === 'advanced' || b.level === 'beginner' ? b.level : (getPrefs().appDevLevel || 'beginner'),
      action,
      previousOutput: typeof b.previousOutput === 'string' ? b.previousOutput : '',
      constraints: typeof b.constraints === 'string' ? b.constraints : '',
      force: b.force === true,
      autoRepair: b.autoRepair !== false,
      findings: Array.isArray(b.findings) ? b.findings.filter((f: unknown) => typeof f === 'string').slice(0, 30) : [],
      modelOverride: b.modelOverride,
    });
    if (result.needsClarification) {
      return { needsClarification: true, questions: result.questions, analysis: result.analysis };
    }
    let promptId: number | null = null;
    if (action === 'new') {
      promptId = saveLocal({ moduleName: 'architect', userInput: input, result });
    } else if (requestedId) {
      const updated = demoUpdate(requestedId, { output: result.output, meta: result.meta || null });
      if (updated) promptId = requestedId;
    }
    return { output: result.output, meta: result.meta, promptId, analysis: result.meta?.analysis || null };
  }

  if (path === '/ai/image/analyze' && m === 'POST') {
    if (!form) throw new AppError('No image was uploaded.', { code: 'NO_IMAGE' });
    const file = form.get('image');
    if (!(file instanceof File)) throw new AppError('No image was uploaded.', { code: 'NO_IMAGE' });
    if (file.size > LIMITS.maxImageBytes) {
      throw new AppError('The uploaded file is too large. Maximum size is 10 MB for images.', { status: 413, code: 'FILE_TOO_LARGE' });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!detectImageType(bytes)) {
      throw new AppError('Unsupported image format. Upload a JPG, PNG or WEBP file.', { status: 415, code: 'INVALID_IMAGE' });
    }
    const note = String(form.get('note') || '');
    const purpose = String(form.get('purpose') || 'auto');
    const language = String(form.get('language') || 'auto');
    const result: any = await analyzeImage({
      buffer: bytes,
      declaredMime: file.type,
      userNote: validateInput(note),
      purpose: ['auto', 'generate', 'edit'].includes(purpose) ? purpose : 'auto',
      language,
      modelOverride: undefined,
    });
    const promptId = saveLocal({ moduleName: 'image', userInput: note.trim() || 'Analyze image', result });
    return { output: result.output, meta: result.meta, promptId };
  }

  if (path === '/ai/voice/transcribe' && m === 'POST') {
    if (!form) throw new AppError('The recording is empty or too short. Hold the microphone button and speak, then try again.', { status: 400, code: 'EMPTY_AUDIO' });
    const file = form.get('audio');
    if (!(file instanceof File) || file.size < 1200) {
      throw new AppError('The recording is empty or too short. Hold the microphone button and speak, then try again.', { status: 400, code: 'EMPTY_AUDIO' });
    }
    const route = resolveRoute('stt');
    const language = String(form.get('language') || getPrefs().speechLanguage || 'auto');
    const result = await transcribeDirect({
      provider: route.provider,
      model: route.model,
      blob: file,
      filename: file.name || 'recording.webm',
      language,
    });
    if (result.text.replace(/[^\p{L}\p{N}]/gu, '').length < 1) {
      throw new AppError('No clear speech was recognized. Please repeat.', { status: 422, code: 'EMPTY_TRANSCRIPTION' });
    }
    return { text: result.text, model: result.model, provider: route.provider.name };
  }

  // ----- Not available without the local server -----
  if (path === '/builder' || path.startsWith('/builder/')) {
    throw new AppError('AI Project Builder runs only in the local desktop app. It needs Android build tools and file access, so it is off on the published site.', {
      status: 503, code: 'BUILDER_NOT_AVAILABLE',
    });
  }

  throw new AppError('API route not found.', { status: 404, code: 'NOT_FOUND' });
}

export function hasProviderConfigured(): boolean {
  try {
    getActiveProvider();
    return true;
  } catch {
    return false;
  }
}
