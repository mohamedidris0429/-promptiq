/**
 * Prompt Studio: chat-style prompt builder.
 * Sessions and versions are stored in this browser (localStorage).
 * In demo mode (static preview) the prompt is built from local templates.
 */

export interface StudioMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  at: string;
  kind?: 'plan' | 'prompt';
}

export interface StudioVersion {
  id: string;
  at: string;
  label: string;
  prompt: string;
}

export interface StudioSettings {
  template: string;
  tone: string;
  length: string;
  language: string;
  mode: string;
  system: string;
  workMode: 'build' | 'plan';
}

export interface StudioSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: StudioMessage[];
  versions: StudioVersion[];
  settings: StudioSettings;
  pendingPlan?: string;
  projectId?: string | null;
}

export interface StudioProjectContext {
  name?: string;
  instructions?: string;
  notes?: string;
}

export interface StudioTemplate {
  id: string;
  label: string;
  hint: string;
  example: string;
}

export const STUDIO_TEMPLATES: StudioTemplate[] = [
  { id: 'general', label: 'General Prompt', hint: 'Any idea', example: 'Create a prompt for planning a small business launch' },
  { id: 'website', label: 'Website / Web App', hint: 'Landing pages, dashboards', example: 'A landing page for a local gym with class booking and WhatsApp contact' },
  { id: 'mobile', label: 'Mobile App', hint: 'Android / iOS app', example: 'A To-Do app with login, reminders and dark mode' },
  { id: 'image', label: 'Image Prompt', hint: 'AI image generation', example: 'A futuristic Chennai skyline at monsoon sunset, cinematic' },
  { id: 'code', label: 'Code / Developer', hint: 'Components, APIs, scripts', example: 'A React dashboard with charts and filters' },
  { id: 'content', label: 'Content / Marketing', hint: 'Posts, ads, emails', example: 'An Instagram ad for a handmade jewellery shop' },
  { id: 'research', label: 'Research', hint: 'Briefs and analysis plans', example: 'Impact of AI voice assistants on small shops in Tamil Nadu' },
];

export const STUDIO_TONES: Array<{ value: string; label: string }> = [
  { value: 'professional', label: 'Professional' },
  { value: 'friendly', label: 'Friendly' },
  { value: 'simple', label: 'Simple' },
  { value: 'technical', label: 'Technical' },
  { value: 'persuasive', label: 'Persuasive' },
];

export const STUDIO_LENGTHS: Array<{ value: string; label: string; instruction: string }> = [
  { value: 'short', label: 'Short', instruction: 'Keep the prompt compact: only the needed lines.' },
  { value: 'standard', label: 'Standard', instruction: 'Give clear, practical detail — enough to use as-is.' },
  { value: 'detailed', label: 'Detailed', instruction: 'Add rich detail: edge cases, examples and acceptance criteria.' },
];

export const STUDIO_LANGUAGES = [
  { value: 'auto', label: 'Auto' },
  { value: 'english', label: 'English' },
  { value: 'tamil', label: 'Tamil' },
  { value: 'tanglish', label: 'Tanglish' },
  { value: 'hindi', label: 'Hindi' },
];

export const STUDIO_MODES = [
  { value: 'quick', label: 'Quick — short result' },
  { value: 'balanced', label: 'Balanced — standard result' },
  { value: 'expert', label: 'Expert — deep result' },
];

const STORE_KEY = 'promptiq-studio-v1';

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function defaultStudioSettings(): StudioSettings {
  return { template: 'general', tone: 'professional', length: 'standard', language: 'auto', mode: 'balanced', system: '', workMode: 'build' };
}

export function studioTitleFromText(text: string): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (!clean) return 'New session';
  return clean.length > 46 ? `${clean.slice(0, 43)}…` : clean;
}

function readSessions(): StudioSession[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Older saved sessions may not have workMode yet.
    return (parsed as StudioSession[]).map((s) => ({
      ...s,
      settings: { ...defaultStudioSettings(), ...s.settings },
    }));
  } catch {
    return [];
  }
}

function writeSessions(sessions: StudioSession[]): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(sessions));
  } catch {
    /* storage blocked or full */
  }
}

export function studioList(): StudioSession[] {
  return readSessions().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function studioGet(id: string): StudioSession | null {
  return readSessions().find((s) => s.id === id) || null;
}

export function studioCreate(templateId = 'general', projectId: string | null = null): StudioSession {
  const now = nowIso();
  const session: StudioSession = {
    id: uid(),
    title: 'New session',
    createdAt: now,
    updatedAt: now,
    messages: [],
    versions: [],
    settings: { ...defaultStudioSettings(), template: templateId },
    projectId,
  };
  const sessions = readSessions();
  sessions.push(session);
  writeSessions(sessions);
  return session;
}

export function studioUpdate(id: string, patch: Partial<Pick<StudioSession, 'title' | 'messages' | 'versions' | 'settings' | 'pendingPlan' | 'projectId'>>): StudioSession | null {
  const sessions = readSessions();
  const session = sessions.find((s) => s.id === id);
  if (!session) return null;
  if (patch.title !== undefined) session.title = patch.title;
  if (patch.messages !== undefined) session.messages = patch.messages;
  if (patch.versions !== undefined) session.versions = patch.versions;
  if (patch.settings !== undefined) session.settings = patch.settings;
  if (patch.pendingPlan !== undefined) session.pendingPlan = patch.pendingPlan;
  if (patch.projectId !== undefined) session.projectId = patch.projectId;
  session.updatedAt = nowIso();
  writeSessions(sessions);
  return session;
}

/** Add a session from an imported JSON file. Returns the new session or null when invalid. */
export function studioImportSession(data: unknown): StudioSession | null {
  if (!data || typeof data !== 'object') return null;
  const raw = data as Partial<StudioSession>;
  if (!Array.isArray(raw.messages) || !Array.isArray(raw.versions) || !raw.settings) return null;
  const now = nowIso();
  const baseTitle = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 60) : 'Imported session';
  const session: StudioSession = {
    id: uid(),
    title: `${baseTitle} (imported)`,
    createdAt: now,
    updatedAt: now,
    messages: raw.messages.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'),
    versions: raw.versions.filter((v) => v && typeof v.prompt === 'string').map((v, i) => ({
      id: uid(),
      at: typeof v.at === 'string' ? v.at : now,
      label: typeof v.label === 'string' ? v.label : `v${i + 1}`,
      prompt: v.prompt,
    })),
    settings: { ...defaultStudioSettings(), ...raw.settings },
    projectId: null,
  };
  if (session.messages.length === 0 && session.versions.length === 0) return null;
  const sessions = readSessions();
  sessions.push(session);
  writeSessions(sessions);
  return session;
}

export function studioDelete(id: string): void {
  writeSessions(readSessions().filter((s) => s.id !== id));
}

export function studioMessage(role: StudioMessage['role'], content: string, kind?: StudioMessage['kind']): StudioMessage {
  return { id: uid(), role, content, at: nowIso(), kind };
}

export function studioVersion(index: number, prompt: string): StudioVersion {
  return { id: uid(), at: nowIso(), label: `v${index}`, prompt };
}

// ---------- Prompt builder ----------

const TEMPLATE_ROLES: Record<string, string> = {
  general: 'You are an expert prompt engineer and product planner.',
  website: 'You are a senior product designer and full-stack web developer.',
  mobile: 'You are a senior mobile app developer and UX designer.',
  image: 'You are a professional AI image prompt engineer.',
  code: 'You are a senior software engineer and code reviewer.',
  content: 'You are an expert copywriter and brand strategist.',
  research: 'You are a careful research analyst.',
};

const TEMPLATE_FORMATS: Record<string, string[]> = {
  general: ['Short summary of the goal', 'Step-by-step plan', 'Ready-to-use content', 'Assumptions and open questions'],
  website: ['Site goal and target user', 'Page sections in order (hero, features, contact)', 'Copy suggestions for each section', 'Tech and SEO notes', 'Acceptance checklist'],
  mobile: ['App goal and main user', 'Screen list and navigation flow', 'Data to store', 'Edge cases (offline, permissions)', 'Acceptance checklist'],
  image: ['Main subject and setting', 'Composition, camera and lighting', 'Style and mood', 'Colour palette', 'Negative prompt (what to avoid)', 'One-line final prompt'],
  code: ['Goal and inputs/outputs', 'File and function outline', 'Code with comments', 'Edge cases and error handling', 'Test checklist'],
  content: ['Audience and platform', 'Hook (first line)', 'Body copy', 'Call to action', 'Hashtags or keywords', 'Two alternate versions'],
  research: ['Main question', 'Sub-questions', 'Key facts with sources', 'Conflicting views', 'Open questions and next steps'],
};

const LANGUAGE_NOTES: Record<string, string> = {
  tamil: 'Write the final result in Tamil. Keep technical terms in English.',
  tanglish: 'Write the final result in Tanglish (Tamil + English, Roman script).',
  hindi: 'Write the final result in Hindi. Keep technical terms in English.',
};

function extractRequirements(messages: StudioMessage[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const msg of messages) {
    if (msg.role !== 'user') continue;
    const parts = msg.content.split(/\n|(?<=[.!?])\s+/);
    for (const part of parts) {
      const text = part.trim().replace(/^[-*•]\s*/, '');
      if (text.length < 4) continue;
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(text);
      if (out.length >= 8) return out;
    }
  }
  return out.length > 0 ? out : ['Deliver the idea in a clear, usable result'];
}

function previousExcerpt(prompt: string): string {
  const clean = prompt.trim();
  if (clean.length <= 1200) return clean;
  return `${clean.slice(0, 1200)}\n…`;
}

export interface StudioBuildInput {
  messages: StudioMessage[];
  settings: StudioSettings;
  previousPrompt?: string;
  pluginInstructions?: string[];
  projectContext?: StudioProjectContext;
}

/** Local template builder used in demo mode (static preview). */
export function buildStudioPrompt({ messages, settings, previousPrompt = '', pluginInstructions = [], projectContext }: StudioBuildInput): string {
  const userMsgs = messages.filter((m) => m.role === 'user').map((m) => m.content.trim()).filter(Boolean);
  const idea = userMsgs[0] || '';
  const refinements = userMsgs.slice(1);
  const template = STUDIO_TEMPLATES.find((t) => t.id === settings.template) || STUDIO_TEMPLATES[0];
  const role = TEMPLATE_ROLES[template.id] || TEMPLATE_ROLES.general;
  const tone = STUDIO_TONES.find((t) => t.value === settings.tone)?.label || settings.tone;
  const length = STUDIO_LENGTHS.find((l) => l.value === settings.length) || STUDIO_LENGTHS[1];
  const format = TEMPLATE_FORMATS[template.id] || TEMPLATE_FORMATS.general;
  const langNote = LANGUAGE_NOTES[settings.language] || '';

  const heading = /prompt$/i.test(template.label) ? template.label : `${template.label} Prompt`;
  const parts: string[] = [];
  parts.push(`# ${heading}`);
  parts.push(`## Role\n${role}`);
  parts.push(`## Task\n${idea || 'Describe the idea in one sentence.'}`);
  if (refinements.length > 0) {
    parts.push(`## Refinement requests\n${refinements.map((r) => `- ${r}`).join('\n')}`);
  }
  if (settings.system.trim()) {
    parts.push(`## System instruction\n${settings.system.trim()}`);
  }
  if (projectContext?.instructions?.trim()) {
    parts.push(`## Project instructions${projectContext.name ? ` (${projectContext.name})` : ''}\n${projectContext.instructions.trim()}`);
  }
  if (projectContext?.notes?.trim()) {
    parts.push(`## Project notes\n${projectContext.notes.trim()}`);
  }
  parts.push(`## Requirements\n${extractRequirements(messages).map((r) => `- ${r}`).join('\n')}`);
  if (pluginInstructions.length > 0) {
    parts.push(`## Plugin requirements\n${pluginInstructions.map((line) => `- ${line}`).join('\n')}`);
  }
  parts.push(`## Tone and style\n- Tone: ${tone}\n- ${length.instruction}`);
  parts.push(`## Output format\n${format.map((f, i) => `${i + 1}. ${f}`).join('\n')}`);
  parts.push('## Constraints\n- Do not invent facts about time-sensitive topics.\n- State assumptions clearly instead of guessing.\n- Prefer simple, well-known tools and plain language.\n- Mark any unverified claim as UNVERIFIED.');
  if (langNote) parts.push(`## Language\n${langNote}`);
  if (previousPrompt.trim()) {
    parts.push(`## Previous draft to improve\nKeep what works, fix gaps, and apply the refinement requests.\n\n${previousExcerpt(previousPrompt)}`);
  }
  const checklist = [
    'The goal is clear in one sentence.',
    'Every requirement is testable.',
    'Assumptions are written down.',
    'The next step is obvious for a beginner.',
  ];
  if (settings.mode === 'expert') {
    checklist.push('Edge cases and risks are covered.', 'Acceptance criteria are measurable.');
  }
  parts.push(`## Acceptance checklist\n${checklist.map((c) => `- [ ] ${c}`).join('\n')}`);

  return `${parts.join('\n\n')}\n`;
}

/** Text instruction sent to the real AI backend (full app mode). */
export function buildStudioInput({ messages, settings, previousPrompt = '', pluginInstructions = [], projectContext }: StudioBuildInput): string {
  const template = STUDIO_TEMPLATES.find((t) => t.id === settings.template) || STUDIO_TEMPLATES[0];
  const tone = STUDIO_TONES.find((t) => t.value === settings.tone)?.label || settings.tone;
  const length = STUDIO_LENGTHS.find((l) => l.value === settings.length) || STUDIO_LENGTHS[1];
  const convo = messages
    .filter((m) => m.role === 'user')
    .map((m) => `User: ${m.content.trim()}`)
    .join('\n');
  const lines = [
    `Build one professional prompt using the Prompt Studio.`,
    `Template: ${template.label}. Tone: ${tone}. Length: ${length.label} — ${length.instruction}`,
  ];
  if (settings.system.trim()) lines.push(`System instruction from the user: ${settings.system.trim()}`);
  if (projectContext?.instructions?.trim()) lines.push(`Project instructions${projectContext.name ? ` (${projectContext.name})` : ''}: ${projectContext.instructions.trim()}`);
  if (projectContext?.notes?.trim()) lines.push(`Project notes: ${projectContext.notes.trim()}`);
  if (pluginInstructions.length > 0) lines.push(`Plugins active (add these requirements to the prompt):\n${pluginInstructions.map((p) => `- ${p}`).join('\n')}`);
  lines.push(`Conversation so far:\n${convo}`);
  if (previousPrompt.trim()) lines.push(`Previous draft (improve it and apply the latest request):\n${previousExcerpt(previousPrompt)}`);
  lines.push('Return only the final prompt in Markdown.');
  return lines.join('\n\n');
}

// ---------- Slash commands, @mentions, plan mode, diff ----------

export const STUDIO_COMMANDS: Array<{ cmd: string; hint: string }> = [
  { cmd: '/improve', hint: 'Make the prompt better and more complete' },
  { cmd: '/shorten', hint: 'Shorten the prompt to the key parts' },
  { cmd: '/translate', hint: 'Translate the prompt: /translate tamil | tanglish | hindi | english' },
  { cmd: '/checklist', hint: 'Add a clear acceptance checklist at the end' },
  { cmd: '/plan', hint: 'Switch to Plan mode (review steps first)' },
  { cmd: '/build', hint: 'Switch to Build mode (write the prompt directly)' },
];

export const STUDIO_MENTIONS: Array<{ token: string; template: string; hint: string }> = STUDIO_TEMPLATES.map((t) => ({
  token: `@${t.id}`,
  template: t.id,
  hint: t.label,
}));

export interface ParsedStudioInput {
  /** Text stored as the user message and used to build the prompt. */
  effectiveText: string;
  settingsPatch: Partial<StudioSettings>;
  /** True when the input only changed settings (for example just /plan). */
  settingsOnly: boolean;
}

export function parseStudioInput(raw: string, customCommands: Array<{ trigger: string; instruction: string }> = []): ParsedStudioInput {
  let text = raw.trim();
  const settingsPatch: Partial<StudioSettings> = {};
  const additions: string[] = [];

  // @template mentions anywhere in the message.
  for (const mention of STUDIO_MENTIONS) {
    const re = new RegExp(`${mention.token}\\b`, 'gi');
    if (re.test(text)) {
      settingsPatch.template = mention.template;
      text = text.replace(re, ' ').replace(/\s{2,}/g, ' ').trim();
    }
  }

  // Leading slash command.
  const match = text.match(/^\/([a-z]+)\b\s*(.*)$/i);
  if (match) {
    const cmd = `/${match[1].toLowerCase()}`;
    const rest = match[2].trim();
    text = rest;
    if (cmd === '/improve') {
      additions.push('Improve the prompt: make it clearer, fill the gaps, and add practical checks.');
    } else if (cmd === '/shorten') {
      settingsPatch.length = 'short';
      additions.push('Shorten the prompt and keep only what matters.');
    } else if (cmd === '/checklist') {
      additions.push('Add a clear acceptance checklist at the end.');
    } else if (cmd === '/translate') {
      const first = rest.split(/\s+/)[0]?.toLowerCase() || 'tamil';
      const lang = ['tamil', 'tanglish', 'hindi', 'english'].includes(first) ? first : 'tamil';
      settingsPatch.language = lang;
      additions.push(`Translate the prompt to ${lang}.`);
      if (['tamil', 'tanglish', 'hindi', 'english'].includes(first)) {
        text = rest.split(/\s+/).slice(1).join(' ').trim();
      }
    } else if (cmd === '/plan') {
      settingsPatch.workMode = 'plan';
      additions.push('');
    } else if (cmd === '/build') {
      settingsPatch.workMode = 'build';
      additions.push('');
    } else {
      const custom = customCommands.find((c) => c.trigger === match[1].toLowerCase());
      if (custom) additions.push(custom.instruction);
      else text = match[0].trim(); // unknown command: keep the text as typed
    }
  }

  const effectiveText = [additions.filter(Boolean).join(' '), text].filter(Boolean).join(' ').trim();
  return { effectiveText, settingsPatch, settingsOnly: !effectiveText && Object.keys(settingsPatch).length > 0 };
}

/** Plan shown in Plan mode before the prompt is written. */
export function buildStudioPlan({ messages, settings, pluginInstructions = [], projectContext }: { messages: StudioMessage[]; settings: StudioSettings; pluginInstructions?: string[]; projectContext?: StudioProjectContext }): string {
  const userMsgs = messages.filter((m) => m.role === 'user').map((m) => m.content.trim()).filter(Boolean);
  const idea = userMsgs[0] || '';
  const refinements = userMsgs.slice(1);
  const template = STUDIO_TEMPLATES.find((t) => t.id === settings.template) || STUDIO_TEMPLATES[0];
  const requirements = extractRequirements(messages);
  const lines = [
    '**Plan only — the prompt is not written yet.**',
    '',
    `- Template: ${template.label}`,
    `- Tone: ${STUDIO_TONES.find((t) => t.value === settings.tone)?.label || settings.tone}`,
    `- Length: ${STUDIO_LENGTHS.find((l) => l.value === settings.length)?.label || settings.length}`,
    `- Language: ${settings.language}`,
    '',
    '**Idea**',
    idea || 'Describe the idea in one sentence.',
  ];
  if (refinements.length > 0) {
    lines.push('', '**Refinements so far**', ...refinements.map((r) => `- ${r}`));
  }
  if (projectContext?.instructions?.trim()) {
    lines.push('', `**Project instructions${projectContext.name ? ` (${projectContext.name})` : ''}**`, projectContext.instructions.trim());
  }
  if (projectContext?.notes?.trim()) {
    lines.push('', '**Project notes**', projectContext.notes.trim());
  }
  lines.push('', '**Steps**', '1. Read the idea and the notes in this session.', `2. Use the ${template.label} structure.`, '3. Cover the requirements below.', '4. Write the prompt with an output format and checklist.');
  lines.push('', '**Requirements found**', ...requirements.map((r) => `- ${r}`));
  if (pluginInstructions.length > 0) {
    lines.push('', '**Plugins that will be applied**', ...pluginInstructions.map((p) => `- ${p}`));
  }
  lines.push('', 'Change anything you want, then press **Build prompt** below.');
  return lines.join('\n');
}

export interface DiffLine {
  type: 'same' | 'added' | 'removed';
  text: string;
}

/** Simple line-by-line diff (LCS). Long inputs are capped at 400 lines per side. */
export function diffLines(before: string, after: string): DiffLine[] {
  const A = before.split('\n').slice(0, 400);
  const B = after.split('\n').slice(0, 400);
  const n = A.length;
  const m = B.length;
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { out.push({ type: 'same', text: A[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ type: 'removed', text: A[i] }); i++; }
    else { out.push({ type: 'added', text: B[j] }); j++; }
  }
  while (i < n) out.push({ type: 'removed', text: A[i++] });
  while (j < m) out.push({ type: 'added', text: B[j++] });
  return out;
}

export function textStats(text: string): { words: number; chars: number; lines: number } {
  const trimmed = text.trim();
  return {
    words: trimmed ? trimmed.split(/\s+/).length : 0,
    chars: text.length,
    lines: text.split('\n').length,
  };
}
