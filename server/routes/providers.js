import { Router } from 'express';
import { db } from '../db.js';
import { AppError, mapUpstreamError } from '../errors.js';
import { listModels, chatCompletion } from '../ai/client.js';
import {
  listProvidersPublic, getProviderSecret, saveProviderNative, parseModels,
} from '../ai/providerStore.js';

export const providersRouter = Router();

// Heuristic capability guess for a model name. The user can change every flag in the UI.
const REASONING_RE = /(^|[\/_-])(o1|o3|o4|r1|reason|reasoner|reasoning|think|thinking|qwq|deepseek-r|magistral|gpt-5|gpt-6)([\/_.-]|$)/i;
const IMAGE_RE = /(gpt-4o|gpt-4\.1|gpt-4\.5|gpt-5|gpt-6|vision|4o|gemini|claude-(3|4)|sonnet|opus|llava|pixtral|qwen.*vl|qwen.*vision|internvl|moondream|minicpm-v|gemma-3|glm-4v|step-1v|o3|o4)/i;
const TEXT_ONLY_RE = /(whisper|tts|embed|embedding|moderation|audio|realtime|dall-e|imagen|rerank|transcribe|speech|codex-mini|guard|orpheus|classifier|stable-diffusion|sdxl)/i;

function guessCapabilities(id) {
  const name = String(id || '');
  if (TEXT_ONLY_RE.test(name)) return { reasoning: false, image: false };
  return { reasoning: REASONING_RE.test(name), image: IMAGE_RE.test(name) };
}

providersRouter.get('/', (_req, res) => {
  res.json({ providers: listProvidersPublic() });
});

providersRouter.post('/', (req, res) => {
  const b = req.body || {};
  const data = saveProviderNative(b);
  const count = db.prepare('SELECT COUNT(*) AS c FROM providers').get().c;
  const makeActive = b.isActive === true || count === 0;
  if (makeActive) db.prepare('UPDATE providers SET is_active = 0').run();
  const info = db.prepare(
    `INSERT INTO providers (name, slug, api_type, models_json, base_url, api_key_enc, chat_model, vision_model, stt_model, tts_model, tts_voice, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(data.name, data.slug, data.apiType, JSON.stringify(data.models), data.baseUrl, data.enc, data.chatModel, data.visionModel, data.sttModel, data.ttsModel, data.ttsVoice, makeActive ? 1 : 0);
  res.status(201).json({ id: Number(info.lastInsertRowid), providers: listProvidersPublic() });
});

providersRouter.put('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM providers WHERE id = ?').get(id);
  if (!existing) throw new AppError('Provider configuration not found.', { status: 404, code: 'PROVIDER_NOT_FOUND' });
  const b = req.body || {};
  const data = saveProviderNative(b, existing.api_key_enc);
  if (b.isActive === true) db.prepare('UPDATE providers SET is_active = 0').run();
  db.prepare(
    `UPDATE providers SET name = ?, slug = ?, api_type = ?, models_json = ?, base_url = ?, api_key_enc = ?,
       chat_model = ?, vision_model = ?, stt_model = ?, tts_model = ?, tts_voice = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    data.name, data.slug, data.apiType, JSON.stringify(data.models), data.baseUrl, data.enc, data.chatModel, data.visionModel,
    data.sttModel, data.ttsModel, data.ttsVoice, b.isActive === true ? 1 : existing.is_active, id
  );
  res.json({ providers: listProvidersPublic() });
});

providersRouter.post('/:id/activate', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM providers WHERE id = ?').get(id);
  if (!existing) throw new AppError('Provider configuration not found.', { status: 404, code: 'PROVIDER_NOT_FOUND' });
  db.prepare('UPDATE providers SET is_active = 0').run();
  db.prepare("UPDATE providers SET is_active = 1, updated_at = datetime('now') WHERE id = ?").run(id);
  res.json({ providers: listProvidersPublic() });
});

/**
 * Fetch the model list for a provider. Accepts the Base URL + API key from the form,
 * or reuses the stored key when editing an existing provider (providerId = stored row id).
 */
providersRouter.post('/fetch-models', async (req, res) => {
  const b = req.body || {};
  let baseUrl = String(b.baseUrl || '').trim().replace(/\/+$/, '');
  let apiKey = typeof b.apiKey === 'string' && b.apiKey.trim() ? b.apiKey.trim() : null;

  if (b.providerId && (!baseUrl || !apiKey)) {
    const stored = getProviderSecret(Number(b.providerId));
    baseUrl = baseUrl || stored.baseUrl;
    apiKey = apiKey || stored.apiKey;
  }
  if (!/^https?:\/\//i.test(baseUrl)) {
    throw new AppError('Enter a valid Base URL that starts with http:// or https://', { code: 'BAD_BASE_URL' });
  }
  try {
    const r = await listModels({ provider: { baseUrl, apiKey } });
    const models = r.models.map((id) => ({ id, ...guessCapabilities(id) }));
    res.json({
      ok: true,
      count: models.length,
      models,
      message: models.length
        ? `Found ${models.length} model${models.length === 1 ? '' : 's'} from the provider.`
        : 'The provider returned an empty model list. Type the model name manually.',
    });
  } catch (err) {
    const code = err instanceof AppError ? err.code : 'CONNECTION_FAILED';
    const message = err instanceof AppError ? err.message : 'Could not load the model list.';
    res.json({ ok: false, count: 0, models: [], message, code });
  }
});

providersRouter.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM providers WHERE id = ?').get(id);
  if (!existing) throw new AppError('Provider configuration not found.', { status: 404, code: 'PROVIDER_NOT_FOUND' });
  db.prepare('DELETE FROM providers WHERE id = ?').run(id);
  if (existing.is_active) {
    const next = db.prepare('SELECT id FROM providers ORDER BY id ASC LIMIT 1').get();
    if (next) db.prepare('UPDATE providers SET is_active = 1 WHERE id = ?').run(next.id);
  }
  res.json({ providers: listProvidersPublic() });
});

/**
 * Connection test. Uses the posted Base URL + key + model, or the stored key when
 * editing an existing provider and the key field is left blank.
 */
providersRouter.post('/test', async (req, res) => {
  const b = req.body || {};
  let baseUrl = String(b.baseUrl || '').trim().replace(/\/+$/, '');
  let apiKey = typeof b.apiKey === 'string' && b.apiKey.trim() ? b.apiKey.trim() : null;
  const model = String(b.model || b.chatModel || '').trim();

  if (b.providerId && (!baseUrl || !apiKey)) {
    const stored = getProviderSecret(Number(b.providerId));
    baseUrl = baseUrl || stored.baseUrl;
    apiKey = apiKey || stored.apiKey;
  }
  if (!/^https?:\/\//i.test(baseUrl)) {
    throw new AppError('Enter a valid Base URL that starts with http:// or https://', { code: 'BAD_BASE_URL' });
  }
  const provider = { baseUrl, apiKey };

  let models = [];
  let modelsCheck = 'ok';
  try {
    const r = await listModels({ provider });
    models = r.models;
  } catch (err) {
    // Some compatible gateways do not implement GET /models. Fall back to a tiny chat request.
    if (err.code === 'MODEL_OR_ENDPOINT_NOT_FOUND' && model) {
      modelsCheck = 'unsupported';
    } else {
      const code = err instanceof AppError ? err.code : 'CONNECTION_FAILED';
      const message = err instanceof AppError ? err.message : 'Connection failed.';
      return res.json({
        ok: false, modelsCheck: 'error', modelsCount: 0, sampleModels: [], model, modelFound: null,
        chatOk: false, chatError: { code, message, detail: err?.detail || '' }, message,
      });
    }
  }

  let chatOk = false;
  let chatError = null;
  if (model) {
    try {
      await chatCompletion({
        provider,
        model,
        messages: [{ role: 'user', content: 'Reply with the single word: ok' }],
        temperature: 0,
        maxTokens: 5,
        timeoutMs: 30000,
      });
      chatOk = true;
    } catch (err) {
      chatError = err instanceof AppError ? { code: err.code, message: err.message, detail: err.detail } : mapUpstreamError(500, String(err));
      if (!(chatError instanceof AppError) && chatError?.message) {
        // keep serializable shape
      }
    }
  }

  const modelFound = model ? (models.length ? models.includes(model) : null) : null;
  const ok = chatOk && modelsCheck !== 'error';
  res.json({
    ok,
    modelsCheck,
    modelsCount: models.length,
    sampleModels: models.slice(0, 12),
    model,
    modelFound,
    chatOk,
    chatError: chatError ? { code: chatError.code, message: chatError.message, detail: chatError.detail || '' } : null,
    message: ok
      ? modelFound === false
        ? `Connected. The key works, but "${model}" was not in the provider model list. If generation fails, check the exact model name.`
        : `Connected successfully. Model "${model}" responded.`
      : chatError?.message || 'Connection failed.',
  });
});
