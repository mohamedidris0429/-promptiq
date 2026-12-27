import { AppError } from '../errors.js';
import { getActiveProvider } from './providerStore.js';
import { chatCompletion, transcribeAudio, synthesizeSpeech } from './client.js';

/**
 * Model Router
 * Picks the active provider and the right model for each task.
 * Tasks: 'prompt' | 'coding' | 'research' | 'planner' | 'vision' | 'stt' | 'tts'
 */
export function resolveRoute(task) {
  const provider = getActiveProvider();
  if (task === 'vision') {
    // Use the Image model when set; otherwise the Main model, as the settings page says.
    const model = provider.visionModel || provider.chatModel;
    if (!model) {
      throw new AppError('No vision-capable model is configured. Add a vision model in API Settings.', {
        code: 'NO_VISION_MODEL',
      });
    }
    return { provider, model, task, fallback: !provider.visionModel };
  }
  if (task === 'stt') {
    if (!provider.sttModel) {
      throw new AppError('No speech-to-text model is configured. Add an STT model (for example whisper-1) in API Settings, or use Browser speech recognition in the Voice page.', {
        code: 'NO_STT_MODEL',
      });
    }
    return { provider, model: provider.sttModel, task };
  }
  if (task === 'tts') {
    if (!provider.ttsModel) {
      throw new AppError('No text-to-speech model is configured. Add a TTS model in API Settings, or use the browser voice.', {
        code: 'NO_TTS_MODEL',
      });
    }
    return { provider, model: provider.ttsModel, task };
  }
  if (!provider.chatModel) {
    throw new AppError('No chat model is configured. Add a model in API Settings.', { code: 'NO_CHAT_MODEL' });
  }
  // Always use the Main model for prompt, research, planner and coding tasks.
  return { provider, model: provider.chatModel, task };
}

export async function runChat(task, { messages, temperature, maxTokens, timeoutMs, modelOverride }) {
  const route = resolveRoute(task);
  const model = modelOverride && modelOverride.trim() ? modelOverride.trim() : route.model;
  const result = await chatCompletion({
    provider: route.provider,
    model,
    messages,
    temperature,
    maxTokens,
    timeoutMs,
  });
  return { ...result, providerName: route.provider.name, providerId: route.provider.id, fallback: !!route.fallback };
}

export async function runTranscription({ buffer, mimeType, filename, language }) {
  const route = resolveRoute('stt');
  const result = await transcribeAudio({
    provider: route.provider,
    model: route.model,
    buffer,
    mimeType,
    filename,
    language,
  });
  return { ...result, providerName: route.provider.name };
}

export async function runSpeech({ input, voice }) {
  const route = resolveRoute('tts');
  const result = await synthesizeSpeech({
    provider: route.provider,
    model: route.model,
    voice: voice || route.provider.ttsVoice || 'alloy',
    input,
  });
  return { ...result, providerName: route.provider.name };
}

export function routeSummary() {
  try {
    const p = getActiveProvider();
    return {
      configured: true,
      provider: p.name,
      chatModel: p.chatModel,
      visionModel: p.visionModel || (p.chatModel ? `${p.chatModel} (fallback)` : ''),
      sttModel: p.sttModel,
      ttsModel: p.ttsModel,
      hasVision: !!(p.visionModel || p.chatModel),
      hasStt: !!p.sttModel,
      hasTts: !!p.ttsModel,
    };
  } catch {
    return {
      configured: false, provider: null, chatModel: '', visionModel: '', sttModel: '', ttsModel: '',
      hasVision: false, hasStt: false, hasTts: false,
    };
  }
}
