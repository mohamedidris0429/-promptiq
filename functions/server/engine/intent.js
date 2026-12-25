/** Intent detection, requirement extraction and missing-information detection. */

const INTENTS = [
  { id: 'website', label: 'Website / Web App', patterns: [/\b(website|web site|web app|webapp|landing page|portfolio site|e-?commerce site|web portal|saas)\b/i] },
  { id: 'mobile', label: 'Mobile App', patterns: [/\b(mobile app|android app|ios app|iphone app|flutter|react native|apk|play store|app store)\b/i] },
  { id: 'software', label: 'Software / System', patterns: [/\b(software|desktop app|system|erp|crm|management system|platform|tool|saas platform)\b/i] },
  { id: 'hardware', label: 'Hardware / IoT', patterns: [/\b(arduino|raspberry pi|esp32|esp8266|circuit|sensor|iot|robot|pcb|microcontroller|hardware)\b/i] },
  { id: 'image_generation', label: 'Image Generation', patterns: [/\b(image prompt|midjourney|stable diffusion|dall[ -]?e|flux|generate (an? )?(image|picture|art)|image generation|illustration|poster|logo design)\b/i] },
  { id: 'image_editing', label: 'Image Editing', patterns: [/\b(edit (the |this )?(image|photo)|remove background|retouch|upscale|color grade|inpaint|photoshop)\b/i] },
  { id: 'video', label: 'Video Creation', patterns: [/\b(video|reel|youtube|cinematic|animation|sora|runway|veo|kling|short film)\b/i] },
  { id: 'business', label: 'Business Idea', patterns: [/\b(business|startup|shop|store|company|revenue|selling|product launch|invest)\b/i] },
  { id: 'research', label: 'Research', patterns: [/\b(research|study|survey|literature review|compare|comparison|analysis report|thesis|paper)\b/i] },
  { id: 'education', label: 'Education', patterns: [/\b(learn|teach|explain|study plan|course|syllabus|tutorial|exam|lesson|homework)\b/i] },
  { id: 'programming', label: 'Programming', patterns: [/\b(code|program|function|algorithm|script|debug|error|bug|python|javascript|java|c\+\+|sql query)\b/i] },
  { id: 'technical', label: 'Technical Problem', patterns: [/\b(error|not working|fix|troubleshoot|issue|problem|crash|slow|broken|fails?)\b/i] },
  { id: 'creative', label: 'Creative Concept', patterns: [/\b(story|screenplay|poem|song|novel|content|script|creative|brand name|slogan)\b/i] },
];

export function detectIntent(text) {
  const input = String(text || '');
  let best = { id: 'general', label: 'General Request', confidence: 0.4, matches: 0 };
  for (const intent of INTENTS) {
    const matches = intent.patterns.filter((re) => re.test(input)).length;
    if (matches > 0) {
      const confidence = Math.min(0.98, 0.55 + matches * 0.15);
      if (confidence > best.confidence) best = { id: intent.id, label: intent.label, confidence, matches };
    }
  }
  return { id: best.id, label: best.label, confidence: Number(best.confidence.toFixed(2)) };
}

const FEATURE_WORDS = [
  'login', 'signup', 'sign up', 'register', 'authentication', 'auth', 'dashboard', 'chat', 'payment',
  'voice assistant', 'voice', 'upload', 'image', 'search', 'filter', 'notification', 'email', 'admin',
  'profile', 'cart', 'order', 'booking', 'report', 'analytics', 'database', 'api', 'dark mode',
  'multi-language', 'multiplayer', 'live', 'realtime', 'real-time', 'map', 'gps', 'camera', 'qr code',
];

export function extractRequirements(text) {
  const input = String(text || '');
  const lower = input.toLowerCase();
  const features = FEATURE_WORDS.filter((w) => lower.includes(w));
  const languages = ['tamil', 'tanglish', 'english', 'hindi', 'french', 'german', 'japanese', 'korean']
    .filter((l) => lower.includes(l));
  const tech = ['react', 'next.js', 'nextjs', 'vue', 'angular', 'node', 'express', 'python', 'django', 'flask',
    'fastapi', 'flutter', 'react native', 'mysql', 'postgres', 'mongodb', 'sqlite', 'firebase', 'supabase',
    'tailwind', 'typescript', 'java', 'spring', 'php', 'laravel', 'wordpress', 'arduino', 'esp32', 'raspberry pi']
    .filter((t) => lower.includes(t));
  const platforms = ['web', 'android', 'ios', 'windows', 'mac', 'linux', 'desktop', 'mobile', 'tablet']
    .filter((p) => lower.includes(p));
  const wordCount = input.trim().split(/\s+/).filter(Boolean).length;
  return {
    features,
    languages,
    tech,
    platforms,
    wordCount,
    hasBudgetMention: /(budget|₹|rs\.?|rupee|\$|dollar|cheap|free)/i.test(input),
    hasDeadline: /(deadline|week|month|day|days|today|tomorrow|urgent)/i.test(input),
  };
}

/** Detect what important information is missing and needs an assumption or a question. */
export function detectMissing(intent, reqs, moduleName) {
  const missing = [];
  if (moduleName === 'architect') {
    if (reqs.wordCount < 6) missing.push('Project goal and scope');
    if (!reqs.platforms.length) missing.push('Target platform (web, mobile, desktop)');
    if (!reqs.tech.length) missing.push('Preferred technology stack');
    if (!reqs.features.length) missing.push('Must-have features');
  } else if (moduleName === 'planner' || moduleName === 'app') {
    if (reqs.wordCount < 5) missing.push('Project goal and scope');
    if (!reqs.platforms.length && !['hardware', 'research', 'business'].includes(intent.id)) {
      missing.push('Target platform (web, mobile, desktop)');
    }
    if (!reqs.tech.length) missing.push('Preferred technology stack');
  } else if (moduleName === 'research') {
    if (reqs.wordCount < 4) missing.push('Research question and scope');
  } else {
    if (reqs.wordCount < 3) missing.push('The main goal of the request');
    if (['website', 'mobile', 'software'].includes(intent.id) && !reqs.features.length) {
      missing.push('Key features the user wants');
    }
  }
  return missing;
}

/** A request is too vague to answer well. Ask for clarification instead of guessing. */
export function needsClarification(intent, reqs, moduleName) {
  if (moduleName !== 'generator') return false;
  return reqs.wordCount < 3;
}

/** Which effort level the user asked for: quick / balanced / expert. */
export function normalizeMode(mode) {
  return ['quick', 'balanced', 'expert'].includes(mode) ? mode : 'balanced';
}

export function normalizeLanguage(lang) {
  const allowed = ['auto', 'english', 'tamil', 'tanglish', 'hindi'];
  return allowed.includes(lang) ? lang : 'auto';
}
