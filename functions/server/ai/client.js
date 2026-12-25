import { AppError, mapUpstreamError } from '../errors.js';

function joinUrl(baseUrl, suffix) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) {
    throw new AppError('The provider Base URL must start with http:// or https://', { code: 'BAD_BASE_URL' });
  }
  if (base.endsWith(suffix)) return base;
  return base + suffix;
}

function authHeaders(apiKey) {
  const headers = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

async function safeFetch(url, options, timeoutMs = 90000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new AppError('The AI provider did not respond in time. Try again or use a faster model.', {
        status: 504, code: 'UPSTREAM_TIMEOUT',
      });
    }
    throw new AppError('Could not reach the AI provider. Check your network and the Base URL.', {
      status: 502, code: 'NETWORK_ERROR', detail: String(err?.message || err).slice(0, 200),
    });
  } finally {
    clearTimeout(timer);
  }
}

async function handleResponse(res) {
  if (res.ok) return res;
  const text = await res.text().catch(() => '');
  throw mapUpstreamError(res.status, text);
}

/** Chat completion against an OpenAI-compatible /chat/completions endpoint. */
export async function chatCompletion({ provider, model, messages, temperature = 0.6, maxTokens = 4096, timeoutMs }) {
  const url = joinUrl(provider.baseUrl, '/chat/completions');
  const body = {
    model,
    messages,
    temperature,
  };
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
    text = content.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('');
  }
  if (!text || !text.trim()) {
    throw new AppError('The model returned an empty response. Try again, or select another model.', {
      status: 502, code: 'EMPTY_RESPONSE',
    });
  }
  return { text: text.trim(), model: data?.model || model, usage: data?.usage || null, finishReason: data?.choices?.[0]?.finish_reason || null };
}

/** List models for a connection test. */
export async function listModels({ provider }) {
  const url = joinUrl(provider.baseUrl, '/models');
  const res = await safeFetch(
    url,
    { method: 'GET', headers: { ...authHeaders(provider.apiKey) } },
    20000
  );
  await handleResponse(res);
  const data = await res.json().catch(() => ({}));
  const list = Array.isArray(data?.data) ? data.data.map((m) => m.id).filter(Boolean) : [];
  return { models: list, count: list.length };
}

/** Speech-to-text against /audio/transcriptions. */
export async function transcribeAudio({ provider, model, buffer, mimeType, filename, language }) {
  const url = joinUrl(provider.baseUrl, '/audio/transcriptions');
  const form = new FormData();
  const blob = new Blob([buffer], { type: mimeType || 'audio/webm' });
  form.append('file', blob, filename || 'recording.webm');
  form.append('model', model);
  form.append('response_format', 'json');
  if (language && language !== 'auto') form.append('language', normalizeSttLanguage(language));
  const res = await safeFetch(
    url,
    { method: 'POST', headers: { ...authHeaders(provider.apiKey) }, body: form },
    120000
  );
  await handleResponse(res);
  const data = await res.json().catch(() => null);
  const text = (data?.text || data?.transcription || '').trim();
  if (!text) {
    throw new AppError('No speech was recognized in the recording. Try again and speak clearly.', {
      status: 422, code: 'EMPTY_TRANSCRIPTION',
    });
  }
  return { text, model };
}

function normalizeSttLanguage(lang) {
  // Speech APIs expect ISO-639-1 codes. Map UI values.
  const map = {
    'en-IN': 'en', 'en-US': 'en', 'en-GB': 'en', ta: 'ta', 'ta-IN': 'ta',
    hi: 'hi', 'hi-IN': 'hi', te: 'te', ml: 'ml', kn: 'kn',
  };
  return map[lang] || lang.split('-')[0];
}

/** Text-to-speech against /audio/speech. Returns { buffer, contentType }. */
export async function synthesizeSpeech({ provider, model, voice, input, format = 'mp3' }) {
  const url = joinUrl(provider.baseUrl, '/audio/speech');
  const body = { model, input, voice: voice || 'alloy', response_format: format };
  const res = await safeFetch(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(provider.apiKey) },
      body: JSON.stringify(body),
    },
    90000
  );
  await handleResponse(res);
  const ab = await res.arrayBuffer();
  if (!ab || ab.byteLength < 100) {
    throw new AppError('The speech service returned no audio.', { status: 502, code: 'EMPTY_AUDIO' });
  }
  return { buffer: Buffer.from(ab), contentType: res.headers.get('content-type') || 'audio/mpeg' };
}
