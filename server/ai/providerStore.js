import { db } from '../db.js';
import { encryptSecret, decryptSecret, maskSecret } from '../crypto.js';
import { AppError } from '../errors.js';

/** Provider record with the API key decrypted. For server-side use only. */
export function slugifyProviderId(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** Parse the stored model list. Each model can be marked for reasoning and image use. */
export function parseModels(raw) {
  if (!raw) return [];
  let arr = raw;
  if (typeof raw === 'string') {
    try { arr = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const id = typeof item === 'string' ? item.trim() : String(item?.id || '').trim();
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

export function getProviderSecret(id) {
  const row = db.prepare('SELECT * FROM providers WHERE id = ?').get(id);
  if (!row) throw new AppError('Provider configuration not found.', { status: 404, code: 'PROVIDER_NOT_FOUND' });
  let apiKey = null;
  try {
    apiKey = decryptSecret(row.api_key_enc);
  } catch {
    throw new AppError('Stored API key could not be decrypted. Re-enter the key in API Settings.', {
      status: 500, code: 'KEY_DECRYPT_FAILED',
    });
  }
  return {
    id: row.id,
    slug: row.slug || `provider-${row.id}`,
    apiType: row.api_type || 'openai',
    models: parseModels(row.models_json),
    name: row.name,
    baseUrl: row.base_url,
    apiKey,
    chatModel: row.chat_model || '',
    visionModel: row.vision_model || '',
    sttModel: row.stt_model || '',
    ttsModel: row.tts_model || '',
    ttsVoice: row.tts_voice || '',
    isActive: !!row.is_active,
  };
}

/** Safe provider shape for the frontend. API keys are never sent to the client. */
export function publicProvider(row) {
  return {
    id: row.id,
    providerId: row.slug || `provider-${row.id}`,
    apiType: row.api_type || 'openai',
    models: parseModels(row.models_json),
    name: row.name,
    baseUrl: row.base_url,
    hasKey: !!row.api_key_enc,
    keyMasked: row.api_key_enc ? row.api_key_masked || '••••••••' : '',
    chatModel: row.chat_model || '',
    visionModel: row.vision_model || '',
    sttModel: row.stt_model || '',
    ttsModel: row.tts_model || '',
    ttsVoice: row.tts_voice || '',
    isActive: !!row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    capabilities: {
      chat: !!row.chat_model,
      vision: !!(row.vision_model || row.chat_model),
      stt: !!row.stt_model,
      tts: !!row.tts_model,
    },
  };
}

export function listProvidersPublic() {
  const rows = db.prepare('SELECT * FROM providers ORDER BY id ASC').all();
  return rows.map((r) => {
    let masked = '';
    try {
      masked = row_masked(r);
    } catch {
      masked = '••••••••';
    }
    return publicProvider({ ...r, api_key_masked: masked });
  });
}

function row_masked(row) {
  try {
    return maskSecret(decryptSecret(row.api_key_enc));
  } catch {
    return '••••••••';
  }
}

export function getActiveProvider() {
  const row = db.prepare('SELECT * FROM providers WHERE is_active = 1 ORDER BY id ASC LIMIT 1').get();
  if (!row) {
    // If exactly one provider exists, use it as active.
    const any = db.prepare('SELECT * FROM providers ORDER BY id ASC LIMIT 1').get();
    if (!any) {
      throw new AppError('No AI provider is configured yet. Open API Settings and add a provider first.', {
        status: 400, code: 'NO_PROVIDER',
      });
    }
    return getProviderSecret(any.id);
  }
  return getProviderSecret(row.id);
}

export function saveProviderNative(input, existing = null) {
  const baseUrl = String(input.baseUrl || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(baseUrl)) {
    throw new AppError('Base URL must start with http:// or https://', { code: 'BAD_BASE_URL' });
  }
  const name = String(input.name || '').trim() || 'My Provider';
  const slug = slugifyProviderId(input.providerId || input.slug) || slugifyProviderId(name) || 'custom-provider';
  const apiType = ['openai'].includes(String(input.apiType || '').trim()) ? String(input.apiType).trim() : 'openai';
  const models = parseModels(input.models);
  const chatModel = String(input.chatModel || '').trim();
  if (!chatModel) throw new AppError('A chat model name is required.', { code: 'BAD_MODEL' });
  const visionModel = String(input.visionModel || '').trim();
  const sttModel = String(input.sttModel || '').trim();
  const ttsModel = String(input.ttsModel || '').trim();
  const ttsVoice = String(input.ttsVoice || '').trim();

  let enc;
  if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
    enc = encryptSecret(input.apiKey.trim());
  } else if (existing) {
    enc = existing; // keep the stored key when the field is left blank on edit
  } else {
    enc = null;
  }
  return { name, slug, apiType, models, baseUrl, enc, chatModel, visionModel, sttModel, ttsModel, ttsVoice };
}
