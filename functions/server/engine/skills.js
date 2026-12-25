/**
 * Automatic Skill Activation
 * Each skill has real trigger patterns and a structured instruction block that is
 * injected into the AI system prompt when the request matches.
 */
export const SKILLS = [
  {
    id: 'frontend',
    name: 'Frontend Development',
    patterns: [/\b(frontend|front-end|react|vue|angular|svelte|html|css|tailwind|ui component|landing page|web page|website|web app|webapp)\b/i],
    instruction: 'Apply frontend engineering: component structure, state management, accessibility (WCAG AA), responsive breakpoints, performance budgets, and semantic HTML.',
  },
  {
    id: 'backend',
    name: 'Backend Development',
    patterns: [/\b(backend|back-end|api|server|express|node\.?js|django|flask|fastapi|rest|graphql|microservice|endpoint|login|sign[ -]?up|authentication)\b/i],
    instruction: 'Apply backend engineering: route design, validation, error handling, authentication, rate limiting, logging, and clean separation of concerns.',
  },
  {
    id: 'fullstack',
    name: 'Full-Stack Development',
    patterns: [/\b(full[ -]?stack|end[ -]to[ -]end app|complete app|whole app|entire app)\b/i],
    instruction: 'Apply full-stack engineering: define the contract between client and server, environment configuration, data flow, and integration testing.',
  },
  {
    id: 'uiux',
    name: 'UI/UX Design',
    patterns: [/\b(ui|ux|design system|wireframe|mockup|prototype|user experience|user interface|layout|typography|color palette)\b/i],
    instruction: 'Apply UI/UX design: layout grid, visual hierarchy, spacing scale, contrast, interaction states, and mobile-first ergonomics.',
  },
  {
    id: 'database',
    name: 'Database Architecture',
    patterns: [/\b(database|sql|sqlite|postgres|mysql|mongodb|schema|table|query|orm|migration|redis)\b/i],
    instruction: 'Apply database architecture: entity modelling, normalization, primary/foreign keys, indexes, constraints, migrations, and backup strategy.',
  },
  {
    id: 'api-integration',
    name: 'API Integration',
    patterns: [/\b(integrat\w*|third[ -]?party|webhook|oauth|payment gateway|stripe|razorpay|openai api|rest api|sdk)\b/i],
    instruction: 'Apply API integration practice: keep secrets on the server, handle retries/timeouts, validate responses, and document keys and quotas.',
  },
  {
    id: 'ai-ml',
    name: 'AI/ML Development',
    patterns: [/\b(machine learning|deep learning|neural|llm|model|dataset|training|embedding|rag|fine[ -]?tun\w*|ai agent|chatbot)\b/i],
    instruction: 'Apply AI/ML engineering: define the task and metric, data pipeline, evaluation, guardrails, cost/latency trade-offs, and a fallback path.',
  },
  {
    id: 'voice-ai',
    name: 'Voice AI Engineering',
    patterns: [/\b(voice assistant|voice ai|speech|microphone|voice control|voice chat|spoken|conversational ai|tts|stt)\b/i],
    instruction: 'Apply voice AI engineering: capture pipeline, voice activity detection, silence timeout, transcription correction step, barge-in, and clear session state.',
  },
  {
    id: 'speech-recognition',
    name: 'Speech Recognition',
    patterns: [/\b(speech[ -]to[ -]text|transcri\w*|whisper|speech recognition|dictation)\b/i],
    instruction: 'Apply speech recognition practice: choose a model for the language (Tamil, English, Tanglish), handle noise and unclear speech, never invent missing words, and always allow transcription editing.',
  },
  {
    id: 'text-to-speech',
    name: 'Text-to-Speech',
    patterns: [/\b(text[ -]to[ -]speech|read aloud|spoken response|voice output|speak the answer)\b/i],
    instruction: 'Apply text-to-speech practice: choose a natural voice per language, chunk long text, provide play/pause/stop, and keep a text-only fallback.',
  },
  {
    id: 'image-analysis',
    name: 'Image Analysis',
    patterns: [/\b(image analysis|analy[sz]e (this |the )?image|describe (this |the )?(image|photo|picture)|vision|what is in this (image|photo))\b/i],
    instruction: 'Apply image analysis: report only visible evidence, separate certain details from guesses, and list visible text exactly.',
  },
  {
    id: 'image-prompt',
    name: 'Image Prompt Engineering',
    patterns: [/\b(image prompt|midjourney|stable diffusion|dall[ -]?e|flux|generate an image|image generation|ai art|illustration prompt)\b/i],
    instruction: 'Apply image prompt engineering: subject, composition, lens/camera, lighting, color palette, style references, material detail, and aspect ratio / negative constraints.',
  },
  {
    id: 'video-prompt',
    name: 'Video Prompt Engineering',
    patterns: [/\b(video prompt|video generation|sora|runway|veo|kling|cinematic video|reel|short film|animation)\b/i],
    instruction: 'Apply video prompt engineering: shot list, camera movement, subject action, duration per shot, lighting, lens, pacing, and audio cues.',
  },
  {
    id: 'hardware',
    name: 'Hardware Project Planning',
    patterns: [/\b(arduino|raspberry pi|esp32|esp8266|circuit|sensor|pcb|microcontroller|iot|robot|hardware|electronics)\b/i],
    instruction: 'Apply hardware planning: components (BOM), wiring diagram, power budget, pin map, firmware steps, enclosure, safety, and test procedure per stage.',
  },
  {
    id: 'software-planning',
    name: 'Software Project Planning',
    patterns: [/\b(project plan|planning|roadmap|milestone|sprint|mvp|build (a|an|me) (app|website|software|system)|develop (a|an))\b/i],
    instruction: 'Apply software project planning: scope, requirements, architecture, phased milestones, risks, and acceptance criteria.',
  },
  {
    id: 'research',
    name: 'Research and Analysis',
    patterns: [/\b(research|study|literature|survey|compare|comparison|market analysis|report|paper|thesis)\b/i],
    instruction: 'Apply research practice: define the question, scope, sub-questions, method, evidence quality, counter-arguments, and clearly mark anything unverified.',
  },
  {
    id: 'business',
    name: 'Business Planning',
    patterns: [/\b(business|startup|revenue|pricing|marketing|customer|sales|profit|subscription|mvp launch|monetiz\w*)\b/i],
    instruction: 'Apply business planning: target customer, problem, value proposition, revenue model, cost structure, go-to-market, and realistic first-year targets.',
  },
  {
    id: 'testing',
    name: 'Testing and Debugging',
    patterns: [/\b(test\w*|debug\w*|bug|fix (the |this )?error|exception|stack trace|failing|unit test|e2e)\b/i],
    instruction: 'Apply testing and debugging: reproduce, isolate, state root cause, propose the minimal fix, and add a regression check. Mark untested fixes clearly.',
  },
  {
    id: 'security',
    name: 'Security Analysis',
    patterns: [/\b(security|secure|vulnerab\w*|auth\w*|password|encrypt\w*|hack|xss|sql injection|csrf|privacy|jwt|oauth)\b/i],
    instruction: 'Apply security analysis: threat model, input validation, secret handling, authentication/authorization, encryption, and least privilege.',
  },
  {
    id: 'documentation',
    name: 'Technical Documentation',
    patterns: [/\b(document\w*|readme|user guide|manual|api doc|specification|srs)\b/i],
    instruction: 'Apply technical documentation standards: audience, purpose, prerequisites, numbered steps, examples, and expected results.',
  },
  {
    id: 'optimization',
    name: 'Code Optimization',
    patterns: [/\b(optimi[sz]\w*|performance|speed up|refactor|latency|memory|cache|slow)\b/i],
    instruction: 'Apply optimization practice: measure first, find the bottleneck, propose the smallest change with the largest gain, and state the expected impact.',
  },
];

/** Pick only the skills relevant to the request. Always returns at least one skill. */
export function selectSkills(text) {
  const input = String(text || '');
  const matched = [];
  for (const skill of SKILLS) {
    if (skill.patterns.some((re) => re.test(input))) matched.push(skill);
  }
  if (matched.length === 0) {
    return [SKILLS.find((s) => s.id === 'software-planning')];
  }
  // Cap to keep the prompt focused.
  return matched.slice(0, 6);
}

export function skillNames(skills) {
  return skills.map((s) => s.name);
}
