import { runChat } from './router.js';
import { selectSkills, skillNames } from './skills.js';
import { validateOutput } from './quality.js';
import { AppError } from './errors.js';

const MIME_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Check the real file signature, not only the declared MIME type. */
function toBytes(buffer) {
  if (buffer instanceof Uint8Array) return buffer;
  if (buffer instanceof ArrayBuffer) return new Uint8Array(buffer);
  return new Uint8Array(0);
}

function toBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function detectImageType(buffer) {
  const b = toBytes(buffer);
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

export const ALLOWED_IMAGE_TYPES = Object.keys(MIME_EXT);

export async function analyzeImage({ buffer, declaredMime, userNote = '', purpose = 'auto', language = 'auto', modelOverride }) {
  const realMime = detectImageType(buffer);
  if (!realMime) {
    throw new AppError('Unsupported or invalid image file. Use JPG, JPEG, PNG or WEBP.', { status: 415, code: 'INVALID_IMAGE' });
  }
  if (declaredMime && MIME_EXT[declaredMime] && declaredMime !== realMime) {
    // Trust the real content, but keep going with the correct type.
  }
  const mime = realMime;
  const dataUrl = `data:${mime};base64,${toBase64(toBytes(buffer))}`;

  const skills = selectSkills(`${purpose === 'edit' ? 'image editing' : 'image generation'} prompt ${userNote}`);
  const langNote = language === 'auto' || language === 'tanglish'
    ? 'Reply in the language of the user note. If there is no note, reply in English. Keep prompt text in English (image models work best in English), but you may add a short native-language explanation if the user wrote in Tamil.'
    : `Reply in ${language}. Keep the image prompt itself in English for best model results.`;

  const purposeRule = purpose === 'edit'
    ? 'OUTPUT B must be an IMAGE EDITING prompt: state exactly what to keep unchanged and what to change.'
    : purpose === 'generate'
      ? 'OUTPUT B must be an IMAGE GENERATION prompt (a new image inspired by the reference).'
      : 'Decide from the user note whether OUTPUT B is a generation prompt or an editing prompt. State which one it is.';

  const system = [
    'You are PROMPTIQ, a vision analyst and image prompt engineer.',
    'Analyze ONLY what is visible in the image. Never invent hidden details, brand names, locations or text that you cannot actually read. If something is unclear, write "not clearly visible".',
    langNote,
    'ACTIVE SKILLS:',
    ...skills.map((s) => `- [${s.name}] ${s.instruction}`),
    `OUTPUT FORMAT (Markdown):
## Output A — Image Analysis
### Main Subject
### Objects
### Background
### Colors
### Lighting
### Composition and Perspective
### Style
### Visible Text
### Important Details
(For "Visible Text", list the text exactly as seen; write "No readable text" if none.)

## Output B — ${purpose === 'edit' ? 'Image Editing Prompt' : purpose === 'generate' ? 'Image Generation Prompt' : 'Professional Image Prompt'}
(One ready-to-paste prompt in a fenced code block. Include subject, composition, camera/lens, lighting, color palette, style, fine details, aspect ratio, and a Negative Prompt line.)
${purposeRule}`,
  ].join('\n');

  const userContent = [
    { type: 'text', text: userNote ? `User note: ${userNote}\n\nAnalyze this image now.` : 'Analyze this image now.' },
    { type: 'image_url', image_url: { url: dataUrl } },
  ];

  const result = await runChat('vision', {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: userContent },
    ],
    temperature: 0.4,
    maxTokens: 3000,
    timeoutMs: 120000,
    modelOverride,
  });

  const { text, quality } = validateOutput(result.text, {
    intent: { label: 'Image Analysis' },
    moduleName: 'image',
    skills,
  });
  if (result.fallback) {
    quality.issues.push({ level: 'info', message: 'No separate vision model is configured. The chat model was used and may not support images.' });
  }
  return {
    output: text,
    meta: {
      intent: { label: 'Image Analysis', confidence: 0.9 },
      skills: skillNames(skills),
      purpose,
      language,
      model: result.model,
      provider: result.providerName,
      imageType: mime,
      usage: result.usage,
      quality,
    },
  };
}
