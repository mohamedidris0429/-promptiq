import { localApi, isLocalMode, setLocalMode } from './localApi';

// Known static-only hosts cannot run the Node backend. Start in browser mode at
// once so the site makes no failing /api requests on load.
const STATIC_ONLY_HOST = /(^|\.)(web\.app|firebaseapp\.com|github\.io|netlify\.app|vercel\.app|pages\.dev)$/i;
if (typeof window !== 'undefined' && STATIC_ONLY_HOST.test(window.location.hostname)) {
  setLocalMode(true);
}

export interface ApiErrorShape {
  code: string;
  message: string;
  detail?: string;
}

export class ApiError extends Error {
  code: string;
  status: number;
  detail?: string;
  constructor(status: number, err: ApiErrorShape) {
    super(err.message || 'Request failed.');
    this.name = 'ApiError';
    this.code = err.code || 'ERROR';
    this.status = status;
    this.detail = err.detail;
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let body: any = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  // Static hosting (for example Firebase without the cloud function) answers
  // /api/* with a plain HTML 404. Treat that as "no backend" so the app shows
  // demo mode instead of a form that can only fail.
  if (!body && [404, 405, 501, 502, 503, 504].includes(res.status)) {
    return new ApiError(res.status, {
      code: 'NO_BACKEND',
      message: 'This is the static PROMPTIQ frontend preview. The backend server is not running on this URL, so AI features and saved data are not available here.',
    });
  }
  const err = body?.error || { code: 'HTTP_' + res.status, message: `Request failed (${res.status}).` };
  return new ApiError(res.status, err);
}

function toLocal<T>(method: string, path: string, body: any, form?: FormData): Promise<T> {
  return localApi(method, path, body, form).then(
    (out) => out as T,
    (err: any) => {
      throw new ApiError(Number(err?.status) || 400, {
        code: err?.code || 'ERROR',
        message: err?.message || 'Request failed.',
        detail: err?.detail || undefined,
      });
    }
  );
}

/** True when the PROMPTIQ backend answers /api/health with JSON. */
export async function probeBackend(): Promise<boolean> {
  try {
    const res = await fetch('/api/health', { headers: { Accept: 'application/json' } });
    if (!res.ok) return false;
    if (!(res.headers.get('content-type') || '').includes('application/json')) return false;
    const data = await res.json().catch(() => null);
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  let parsedBody: any = undefined;
  let form: FormData | undefined;
  if (options.body instanceof FormData) form = options.body;
  else if (typeof options.body === 'string') {
    try { parsedBody = JSON.parse(options.body); } catch { parsedBody = undefined; }
  }

  // No backend yet: answer in this browser (provider settings, history, AI calls).
  if (isLocalMode()) return toLocal<T>(method, path, parsedBody, form);

  let res: Response;
  try {
    res = await fetch(`/api${path}`, options);
  } catch {
    setLocalMode(true);
    return toLocal<T>(method, path, parsedBody, form);
  }
  if (!res.ok) {
    const err = await parseError(res);
    if (err.code === 'NO_BACKEND') {
      setLocalMode(true);
      return toLocal<T>(method, path, parsedBody, form);
    }
    throw err;
  }
  const ct = res.headers.get('content-type') || '';
  // A static host may answer /api/* with index.html (200 HTML). Treat that as no backend.
  if (ct.includes('text/html')) {
    setLocalMode(true);
    return toLocal<T>(method, path, parsedBody, form);
  }
  if (ct.includes('application/json')) return res.json() as Promise<T>;
  return (await res.blob()) as unknown as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    }),
  postForm: <T>(path: string, form: FormData) => request<T>(path, { method: 'POST', body: form }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

// ---------- Shared types ----------
export type Mode = 'quick' | 'balanced' | 'expert';
export type Language = 'auto' | 'english' | 'tamil' | 'tanglish' | 'hindi';
export type ModuleName = 'architect' | 'generator' | 'voice' | 'image' | 'planner' | 'app' | 'research';

export interface QualityIssue { level: 'info' | 'warning'; message: string; fix?: string }
export interface IdeaAnalysis {
  category: string;
  categoryLabel: string;
  purpose: string;
  targetUsers: string[];
  userRoles: string[];
  problems: string[];
  workflows: string[];
  functionalRequirements: Array<{ name: string; priority: string }>;
  nonFunctionalRequirements: string[];
  platform: string[];
  platformStated: boolean;
  scale: string;
  scaleIsSmall: boolean;
  complexity: string;
  constraints: string[];
  assumptions: string[];
  missing: string[];
  userMentions: string[];
  keywords: string[];
  clarification: { needed: boolean; questions: string[] };
  inputWordCount: number;
  constraintsInput: string;
}
export interface RubricItem { id: string; label: string; weight: number; score: number }
export interface ValidationCheck { id: string; label: string; status: 'pass' | 'warn' | 'fail'; detail: string }
export interface Contradiction { level: 'high' | 'medium'; message: string; fix?: string }
export interface BlueprintValidation {
  score: number;
  evaluation: string;
  confidence: string;
  rubric: RubricItem[];
  sectionScores: Array<{ title: string; present: boolean; words: number; score: number; notes: string }>;
  checks: ValidationCheck[];
  issues: Array<{ level: 'error' | 'warning' | 'info'; message: string; fix?: string }>;
  contradictions: Contradiction[];
  missingSections: string[];
  missingRequirements: string[];
  unsupportedClaims: string[];
  suggestions: string[];
  counts: { errors: number; warnings: number; sectionsFound: number; sectionsTotal: number; words: number };
  summary: string;
}
export interface RepairInfo {
  attempted: boolean;
  improved: boolean;
  scoreBefore: number;
  scoreAfter: number;
  findingsBefore: string[];
  findingsAfter?: string[];
  error?: string;
}
export interface ResultMeta {
  analysis?: IdeaAnalysis;
  validation?: BlueprintValidation;
  repair?: RepairInfo;
  sectionsFound?: number;
  sectionsTotal?: number;
  intent?: { id?: string; label: string; confidence: number };
  skills?: string[];
  missing?: string[];
  language?: string;
  mode?: string;
  action?: string;
  model?: string;
  provider?: string;
  level?: string;
  purpose?: string;
  imageType?: string;
  quality?: {
    score: number; issues: QualityIssue[]; verifiedFacts?: boolean; unverifiedClaims?: boolean;
    missingInfo?: string[]; assumptionsNote?: string;
  };
}

export interface GenerateResponse {
  needsClarification?: boolean;
  questions?: string[];
  analysis?: IdeaAnalysis | null;
  output?: string;
  meta?: ResultMeta;
  promptId?: number | null;
}

export interface PromptItem {
  id: number;
  module: ModuleName;
  title: string;
  userInput: string;
  output: string;
  language: string;
  mode: string;
  model: string | null;
  providerName: string | null;
  isSaved: boolean;
  createdAt: string;
  updatedAt: string;
  meta: ResultMeta | null;
}

export interface Preferences {
  language: string;
  mode: Mode;
  voiceEnabled: boolean;
  autoSubmit: boolean;
  ttsEnabled: boolean;
  silenceMs: number;
  maxRecordMs: number;
  sttEngine: 'auto' | 'server' | 'browser';
  sttLanguage: string;
  speechRate: number;
  speechPitch: number;
  voiceName: string;
  speechLanguage: string;
  appDevLevel: 'beginner' | 'advanced';
}

export interface RouteSummary {
  configured: boolean;
  provider: string | null;
  chatModel: string;
  reasoningModel?: string;
  visionModel: string;
  sttModel: string;
  ttsModel: string;
  hasVision: boolean;
  hasStt: boolean;
  hasTts: boolean;
}

export interface StatusResponse {
  route: RouteSummary;
  preferences: Preferences;
  limits: { maxInputChars: number; maxImageBytes: number; maxAudioBytes: number };
}

export interface ProviderModel {
  id: string;
  reasoning: boolean;
  image: boolean;
}

export interface FetchModelsResult {
  ok: boolean;
  count: number;
  models: ProviderModel[];
  message: string;
  code?: string;
}

export interface ProviderItem {
  id: number;
  providerId: string;
  apiType: string;
  models: ProviderModel[];
  name: string;
  baseUrl: string;
  hasKey: boolean;
  keyMasked: string;
  chatModel: string;
  visionModel: string;
  sttModel: string;
  ttsModel: string;
  ttsVoice: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  capabilities: { chat: boolean; vision: boolean; stt: boolean; tts: boolean };
}

export interface ProviderTestResult {
  ok: boolean;
  message: string;
  modelsCheck: string;
  modelsCount: number;
  sampleModels: string[];
  model: string;
  modelFound: boolean | null;
  chatOk: boolean;
  chatError: { code: string; message: string; detail?: string } | null;
}
