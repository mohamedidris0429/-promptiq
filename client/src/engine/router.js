import { AppError } from './errors.js';
import { getActiveProvider, chatCompletion } from '../lib/browserProvider';

/**
 * Browser version of the model router.
 * Picks the active browser-stored provider and the right model for each task.
 */
export function resolveRoute(task) {
  const provider = getActiveProvider();
  const models = Array.isArray(provider.models) ? provider.models : [];
  if (task === 'vision') {
    const imageModel = models.find((m) => m.image)?.id || '';
    const model = provider.visionModel || imageModel || provider.chatModel;
    if (!model) {
      throw new AppError('No vision-capable model is configured. Add a vision model in API Settings.', {
        code: 'NO_VISION_MODEL',
      });
    }
    return { provider, model, task, fallback: !provider.visionModel && !imageModel };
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
  const isTextTask = ['prompt', 'research', 'planner', 'coding'].includes(task);
  if (isTextTask) {
    const reasoningModel = models.find((m) => m.reasoning && m.id)?.id;
    if (reasoningModel && !models.some((m) => m.reasoning && m.id === provider.chatModel)) {
      return { provider, model: reasoningModel, task };
    }
  }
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
