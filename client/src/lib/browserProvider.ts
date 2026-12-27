import type { FetchModelsResult, ProviderItem, ProviderModel, ProviderTestResult, RouteSummary } from './api';
import { mapUpstreamError } from '../engine/errors.js';

class AppError extends Error {
  status: number;
  code: string;
  detail: string | null;
  constructor(message: string, { status = 400, code = 'BAD_REQUEST', detail = null }: { status?: number; code?: string; detail?: string | null } = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

/**
 * Browser-mode provider store for the static site.
 * No backend: the provider list and API keys live in this browser only
 * (localStorage) and chat requests go straight from this browser to the provider.
 * Some providers block browser calls (CORS). Groq and OpenRouter allow them.
 */

const STORE_KEY = 'promptiq-providers-v1';

interface StoredProvider {
  id: number;
  providerId: string;
  apiType: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  models: ProviderModel[];
  chatModel: string;
  visionModel: string;
  sttModel: string;
  ttsModel: string;
  ttsVoice: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export function slugifyProviderId(value: unknown): string {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

function parseModels(raw: unknown): ProviderModel[] {
  if (!raw) return [];
  let arr: any = raw;
  if (typeof raw === 'string') {
    try { arr = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: ProviderModel[] = [];
  for (const item of arr) {
    const id = (typeof item === 'string' ? item.trim() : String(item?.id || '').trim()).slice(0, 200);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      reasoning: typeof item === 'object' && item ? item.reasoning === true : false,
      image: typeof item === 'object' && item ? item.image === true : false,
    });
  }
  return out.slice(0, 2000);
}

const REASONING_RE = /(^|[/_-])(o1|o3|o4|r1|reason|reasoner|reasoning|think|thinking|qwq|deepseek-r|magistral|gpt-5|gpt-6)([/_.-]|$)/i;
const IMAGE_RE = /(gpt-4o|gpt-4\.1|gpt-4\.5|gpt-5|gpt-6|vision|4o|gemini|claude-(3|4)|sonnet|opus|llava|pixtral|qwen.*vl|qwen.*vision|internvl|moondream|minicpm-v|gemma-3|glm-4v|step-1v|o3|o4)/i;
const TEXT_ONLY_RE = /(whisper|tts|embed|embedding|moderation|audio|realtime|dall-e|imagen|rerank|transcribe|speech|codex-mini|guard|orpheus|classifier|stable-diffusion|sdxl)/i;

export function guessCapabilities(id: string): { reasoning: boolean; image: boolean } {
  if (TEXT_ONLY_RE.test(id)) return { reasoning: false, image: false };
  return { reasoning: REASONING_RE.test(id), image: IMAGE_RE.test(id) };
}

function readAll(): StoredProvider[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(items: StoredProvider[]): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(items));
  } catch {
    /* storage blocked or full */
  }
}

function maskKey(key: string): string {
  const k = String(key || '');
  if (!k) return '';
  return k.length <= 4 ? '••••' : `••••••••${k.slice(-4)}`;
}

export function countProviders(): number {
  return readAll().length;
}

function publicProvider(p: StoredProvider): ProviderItem {
  return {
    id: p.id,
    providerId: p.providerId,
    apiType: p.apiType,
    models: p.models,
    name: p.name,
    baseUrl: p.baseUrl,
    hasKey: !!p.apiKey,
    keyMasked: p.apiKey ? maskKey(p.apiKey) : '',
    chatModel: p.chatModel,
    visionModel: p.visionModel,
    sttModel: p.sttModel,
    ttsModel: p.ttsModel,
    ttsVoice: p.ttsVoice,
    isActive: p.isActive,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    capabilities: {
      chat: !!p.chatModel,
      vision: !!(p.visionModel || p.chatModel),
      stt: !!p.sttModel,
      tts: !!p.ttsModel,
    },
  };
}

export function listProvidersPublic(): ProviderItem[] {
  return readAll().map(publicProvider);
}

export function getRawProvider(id: number): StoredProvider {
  const p = readAll().find((x) => x.id === id);
  if (!p) throw new AppError('Provider configuration not found.', { status: 404, code: 'PROVIDER_NOT_FOUND' });
  return p;
}

export function getActiveProvider(): StoredProvider & { apiKey: string } {
  const all = readAll();
  if (!all.length) {
    throw new AppError('No AI provider is configured yet. Open API Settings and add a provider first.', {
      status: 400, code: 'NO_PROVIDER',
    });
  }
  const p = all.find((x) => x.isActive) || all[0];
  return p;
}

function validateBaseUrl(baseUrl: string): string {
  const clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) {
    throw new AppError('Enter the provider Base URL, for example https://api.groq.com/openai/v1.', { code: 'BAD_BASE_URL' });
  }
  if (clean.length > 2048) throw new AppError('The Base URL is too long.', { code: 'BAD_BASE_URL' });
  if (!/^https?:\/\/[^\s]+$/i.test(clean)) {
    throw new AppError('Base URL must start with https:// (or http:// for a local server) and have no spaces.', { code: 'BAD_BASE_URL' });
  }
  let url: URL;
  try {
    url = new URL(clean);
  } catch {
    throw new AppError('Enter a valid Base URL, for example https://api.groq.com/openai/v1.', { code: 'BAD_BASE_URL' });
  }
  if (!url.hostname) throw new AppError('Enter a valid Base URL with a host name.', { code: 'BAD_BASE_URL' });
  if (url.username || url.password) {
    throw new AppError('Remove the username and password from the Base URL. Put the API key in the API key field instead.', { code: 'BAD_BASE_URL' });
  }
  if (url.protocol === 'http:' && typeof window !== 'undefined' && window.location.protocol === 'https:') {
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname);
    if (!local) {
      throw new AppError('This page is secure (HTTPS), so the browser blocks an http:// provider URL. Use an https:// Base URL.', { code: 'BAD_BASE_URL' });
    }
  }
  return clean;
}

function buildProvider(input: any, existing?: StoredProvider) {
  const baseUrl = validateBaseUrl(input.baseUrl);
  const name = String(input.name || '').trim().slice(0, 80) || 'My Provider';
  const providerId = slugifyProviderId(input.providerId || input.slug) || slugifyProviderId(name) || 'custom-provider';
  const apiType = 'openai';
  const models = parseModels(input.models);
  const chatModel = String(input.chatModel || '').trim().slice(0, 200);
  if (!chatModel) throw new AppError('A chat model name is required.', { code: 'BAD_MODEL' });
  const rawKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  if (rawKey.length > 4096) throw new AppError('The API key is too long. Paste only the key value.', { code: 'BAD_API_KEY' });
  const apiKey = rawKey || existing?.apiKey || '';
  return {
    name, providerId, apiType, baseUrl, apiKey, models,
    chatModel,
    visionModel: String(input.visionModel || '').trim().slice(0, 200),
    sttModel: String(input.sttModel || '').trim().slice(0, 200),
    ttsModel: String(input.ttsModel || '').trim().slice(0, 200),
    ttsVoice: String(input.ttsVoice || '').trim().slice(0, 80),
  };
}

export function createProvider(input: any): { id: number; providers: ProviderItem[] } {
  const data = buildProvider(input);
  const all = readAll();
  const makeActive = input?.isActive === true || all.length === 0;
  if (makeActive) all.forEach((p) => { p.isActive = false; });
  const now = new Date().toISOString();
  const id = all.reduce((m, p) => Math.max(m, p.id), 0) + 1;
  all.push({ ...data, id, isActive: makeActive, createdAt: now, updatedAt: now });
  writeAll(all);
  return { id, providers: listProvidersPublic() };
}

export function updateProvider(id: number, input: any): { providers: ProviderItem[] } {
  const all = readAll();
  const existing = all.find((p) => p.id === id);
  if (!existing) throw new AppError('Provider configuration not found.', { status: 404, code: 'PROVIDER_NOT_FOUND' });
  const data = buildProvider(input, existing);
  if (input?.isActive === true) all.forEach((p) => { p.isActive = false; });
  Object.assign(existing, data, {
    isActive: input?.isActive === true ? true : existing.isActive,
    updatedAt: new Date().toISOString(),
  });
  writeAll(all);
  return { providers: listProvidersPublic() };
}

export function activateProvider(id: number): { providers: ProviderItem[] } {
  const all = readAll();
  const existing = all.find((p) => p.id === id);
  if (!existing) throw new AppError('Provider configuration not found.', { status: 404, code: 'PROVIDER_NOT_FOUND' });
  all.forEach((p) => { p.isActive = p.id === id; });
  existing.updatedAt = new Date().toISOString();
  writeAll(all);
  return { providers: listProvidersPublic() };
}

export function removeProvider(id: number): { providers: ProviderItem[] } {
  const all = readAll();
  const existing = all.find((p) => p.id === id);
  if (!existing) throw new AppError('Provider configuration not found.', { status: 404, code: 'PROVIDER_NOT_FOUND' });
  const next = all.filter((p) => p.id !== id);
  if (existing.isActive) {
    const first = next.slice().sort((a, b) => a.id - b.id)[0];
    if (first) first.isActive = true;
  }
  writeAll(next);
  return { providers: listProvidersPublic() };
}

export function routeSummary(): RouteSummary {
  try {
    const p = getActiveProvider();
    const models = Array.isArray(p.models) ? p.models : [];
    const imageModel = models.find((m) => m.image)?.id || '';
    const reasoningModel = models.find((m) => m.reasoning)?.id || '';
    return {
      configured: true,
      provider: p.name,
      chatModel: p.chatModel,
      reasoningModel,
      visionModel: p.visionModel || imageModel || (p.chatModel ? `${p.chatModel} (fallback)` : ''),
      sttModel: p.sttModel,
      // Browser mode reads answers with the browser voice; server TTS is not used here.
      ttsModel: '',
      hasVision: !!(p.visionModel || p.chatModel),
      hasStt: !!p.sttModel,
      hasTts: false,
    };
  } catch {
    return {
      configured: false, provider: null, chatModel: '', visionModel: '', sttModel: '', ttsModel: '',
      hasVision: false, hasStt: false, hasTts: false,
    };
  }
}

// ---------- Direct provider calls from the browser ----------

interface ProviderCreds { baseUrl: string; apiKey?: string; name?: string; id?: number | string }

function joinUrl(baseUrl: string, suffix: string): string {
  const base = validateBaseUrl(baseUrl);
  if (base.endsWith(suffix)) return base;
  return base + suffix;
}

function authHeaders(apiKey?: string): Record<string, string> {
  return apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
}

async function safeFetch(url: string, options: RequestInit, timeoutMs = 90000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new AppError('The AI provider did not respond in time. Try again or use a faster model.', {
        status: 504, code: 'UPSTREAM_TIMEOUT',
      });
    }
    throw new AppError('Could not reach the AI provider from this browser. Check your network, the Base URL, and whether the provider allows browser (CORS) calls.', {
      status: 502, code: 'NETWORK_ERROR', detail: String(err?.message || err).slice(0, 200),
    });
  } finally {
    window.clearTimeout(timer);
  }
}

async function handleResponse(res: Response): Promise<void> {
  if (res.ok) return;
  const text = await res.text().catch(() => '');
  throw mapUpstreamError(res.status, text);
}

export async function listModelsDirect(baseUrl: string, apiKey?: string): Promise<string[]> {
  const url = joinUrl(baseUrl, '/models');
  const res = await safeFetch(url, { method: 'GET', headers: { ...authHeaders(apiKey) } }, 20000);
  await handleResponse(res);
  const data = await res.json().catch(() => ({}));
  return Array.isArray(data?.data) ? data.data.map((m: any) => m.id).filter(Boolean) : [];
}

export async function chatCompletion({ provider, model, messages, temperature = 0.6, maxTokens = 4096, timeoutMs }: {
  provider: ProviderCreds;
  model: string;
  messages: any[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}) {
  const url = joinUrl(provider.baseUrl, '/chat/completions');
  const body: Record<string, unknown> = { model, messages, temperature };
  if (maxTokens) body.max_tokens = maxTokens;
  const res = await safeFetch(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(provider.apiKey) },
      body: JSON.stringify(body),
    },
    timeoutMs
  );
  await handleResponse(res);
  const data = await res.json().catch(() => null);
  const content = data?.choices?.[0]?.message?.content;
  let text = '';
  if (typeof content === 'string') text = content;
  else if (Array.isArray(content)) {
    text = content.map((p: any) => (typeof p === 'string' ? p : p?.text || '')).join('');
  }
  if (!text || !text.trim()) {
    throw new AppError('The model returned an empty response. Try again, or select another model.', {
      status: 502, code: 'EMPTY_RESPONSE',
    });
  }
  return {
    text: text.trim(),
    model: data?.model || model,
    usage: data?.usage || null,
    finishReason: data?.choices?.[0]?.finish_reason || null,
  };
}

function normalizeSttLanguage(lang: string): string {
  const map: Record<string, string> = {
    'en-IN': 'en', 'en-US': 'en', 'en-GB': 'en', ta: 'ta', 'ta-IN': 'ta',
    hi: 'hi', 'hi-IN': 'hi', te: 'te', ml: 'ml', kn: 'kn',
  };
  return map[lang] || String(lang || '').split('-')[0];
}

export async function transcribeDirect({ provider, model, blob, filename, language }: {
  provider: ProviderCreds;
  model: string;
  blob: Blob;
  filename?: string;
  language?: string;
}): Promise<{ text: string; model: string }> {
  const url = joinUrl(provider.baseUrl, '/audio/transcriptions');
  const form = new FormData();
  form.append('file', blob, filename || 'recording.webm');
  form.append('model', model);
  form.append('response_format', 'json');
  if (language && language !== 'auto') form.append('language', normalizeSttLanguage(language));
  const res = await safeFetch(url, { method: 'POST', headers: { ...authHeaders(provider.apiKey) }, body: form }, 120000);
  await handleResponse(res);
  const data = await res.json().catch(() => null);
  const text = String(data?.text || data?.transcription || '').trim();
  if (!text) {
    throw new AppError('No speech was recognized in the recording. Try again and speak clearly.', {
      status: 422, code: 'EMPTY_TRANSCRIPTION',
    });
  }
  return { text, model };
}

// ---------- API Settings handlers (shape matches the server routes) ----------

function resolveCreds(body: any): { baseUrl: string; apiKey?: string } {
  let baseUrl = String(body?.baseUrl || '').trim().replace(/\/+$/, '');
  let apiKey = typeof body?.apiKey === 'string' && body.apiKey.trim() ? body.apiKey.trim() : '';
  if (body?.providerId && (!baseUrl || !apiKey)) {
    const stored = getRawProvider(Number(body.providerId));
    baseUrl = baseUrl || stored.baseUrl;
    apiKey = apiKey || stored.apiKey;
  }
  return { baseUrl: validateBaseUrl(baseUrl), apiKey };
}

export async function fetchModelsHandler(body: any): Promise<FetchModelsResult> {
  const { baseUrl, apiKey } = resolveCreds(body);
  try {
    const ids = await listModelsDirect(baseUrl, apiKey);
    const models: ProviderModel[] = ids.map((id) => ({ id, ...guessCapabilities(id) }));
    return {
      ok: true,
      count: models.length,
      models,
      message: models.length
        ? `Found ${models.length} model${models.length === 1 ? '' : 's'} from the provider.`
        : 'The provider returned an empty model list. Type the model name manually.',
    };
  } catch (err: any) {
    return {
      ok: false,
      count: 0,
      models: [],
      message: err?.message || 'Could not load the model list.',
      code: err?.code || 'CONNECTION_FAILED',
    };
  }
}

export async function testHandler(body: any): Promise<ProviderTestResult> {
  const { baseUrl, apiKey } = resolveCreds(body);
  const model = String(body?.model || body?.chatModel || '').trim();
  let models: string[] = [];
  let modelsCheck = 'ok';
  try {
    models = await listModelsDirect(baseUrl, apiKey);
  } catch (err: any) {
    if (err?.code === 'MODEL_OR_ENDPOINT_NOT_FOUND' && model) {
      modelsCheck = 'unsupported';
    } else {
      return {
        ok: false, modelsCheck: 'error', modelsCount: 0, sampleModels: [], model, modelFound: null,
        chatOk: false,
        chatError: { code: err?.code || 'CONNECTION_FAILED', message: err?.message || 'Connection failed.', detail: err?.detail || '' },
        message: err?.message || 'Connection failed.',
      };
    }
  }
  let chatOk = false;
  let chatError: ProviderTestResult['chatError'] = null;
  if (model) {
    try {
      await chatCompletion({
        provider: { baseUrl, apiKey },
        model,
        messages: [{ role: 'user', content: 'Reply with the single word: ok' }],
        temperature: 0,
        maxTokens: 5,
        timeoutMs: 30000,
      });
      chatOk = true;
    } catch (err: any) {
      chatError = { code: err?.code || 'UPSTREAM_ERROR', message: err?.message || 'Chat request failed.', detail: err?.detail || '' };
    }
  }
  const modelFound = model ? (models.length ? models.includes(model) : null) : null;
  const ok = chatOk && modelsCheck !== 'error';
  return {
    ok,
    modelsCheck,
    modelsCount: models.length,
    sampleModels: models.slice(0, 12),
    model,
    modelFound,
    chatOk,
    chatError,
    message: ok
      ? modelFound === false
        ? `Connected. The key works, but "${model}" was not in the provider model list. If generation fails, check the exact model name.`
        : `Connected successfully. Model "${model}" responded.`
      : chatError?.message || 'Connection failed.',
  };
}
