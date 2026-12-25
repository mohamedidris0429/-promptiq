import { runChat } from '../ai/router.js';
import { selectSkills, skillNames } from './skills.js';
import { detectIntent, extractRequirements, detectMissing, normalizeMode, normalizeLanguage } from './intent.js';
import { validateOutput } from './quality.js';
import { AppError } from '../errors.js';

const LANGUAGE_NOTE = 'Reply in the language the user used. If Tanglish, reply in Tanglish. Keep technical terms, code, tool names and product names in English.';

const MAX_TOKENS = 8192;

function plannerSystem({ skills, language, level, mode }) {
  const langLine = language === 'auto' ? LANGUAGE_NOTE : `Write the answer in ${language}. Keep technical terms and code in English.`;
  return [
    'You are PROMPTIQ, a senior software architect and project planner.',
    'Never invent facts, prices or capabilities. Mark time-sensitive or unverified information as UNVERIFIED. Clearly label assumptions.',
    `- ${langLine}`,
    `- ${mode === 'quick' ? 'Keep it compact but complete.' : 'Be thorough, practical and specific.'}`,
    'ACTIVE SKILLS:',
    ...skills.map((s) => `- [${s.name}] ${s.instruction}`),
  ].join('\n');
}

const PROJECT_SECTIONS = `Use exactly these numbered sections (all 19):
## 1. Project Overview
## 2. Problem Statement
## 3. Objectives
## 4. Proposed Solution
## 5. Features
## 6. Functional Requirements
## 7. Non-Functional Requirements
## 8. Frontend Architecture
## 9. Backend Architecture
## 10. Database Design
## 11. API Requirements
## 12. Authentication
## 13. Recommended Technologies
## 14. Development Tools
## 15. Development Workflow
## 16. Testing Strategy
## 17. Security
## 18. Deployment
## 19. Future Improvements
Keep each section focused. For sections that do not apply (for example a pure hardware project), write one line that says it does not apply and why.`;

const APP_STEP_FORMAT = `Each step MUST have this exact mini-format:
#### Step N — <short title>
- **Objective:** ...
- **Required tools:** ...
- **Required files:** ...
- **Instructions:** numbered list
- **Code or implementation:** fenced code block (real, runnable code; no placeholders like "// TODO")
- **Expected output:** ...
- **Testing instructions:** ...
- **Common mistakes:** ...`;

const APP_SECTIONS = `You are in APPLICATION DEVELOPMENT MODE. Produce a build guide in 3 stages:
## Stage A — Frontend
## Stage B — Backend
## Stage C — Integration
In each stage include only the steps that apply. Cover: project setup, folder structure, UI/UX, layout, navigation, components, features, responsive design, testing (Stage A); server setup, database connection, schema, API, authentication if needed, business logic, validation, error handling, testing (Stage B); connecting frontend and backend, API integration, environment configuration, end-to-end testing, bug fixing (Stage C).
${APP_STEP_FORMAT}
End with:
## Running the Project (exact commands)
## Environment Variables
## Known Limitations`;

export async function planProject({ input, moduleName = 'planner', mode, language, appDevLevel = 'beginner', action = 'new', previousOutput = '', modelOverride }) {
  const text = String(input || '').trim();
  if (!text) throw new AppError('Describe your project first.', { code: 'EMPTY_INPUT' });
  mode = normalizeMode(mode);
  language = normalizeLanguage(language || 'auto');
  const isApp = moduleName === 'app';
  const level = appDevLevel === 'advanced' ? 'advanced' : 'beginner';

  const intent = detectIntent(text);
  const reqs = extractRequirements(text);
  const missing = detectMissing(intent, reqs, moduleName);
  const skills = selectSkills(`${text} ${isApp ? 'fullstack frontend backend' : 'software planning'}`);

  const system = plannerSystem({ skills, language, level, mode });
  const levelRule = isApp
    ? (level === 'beginner'
      ? 'LEVEL: BEGINNER. Explain each step in simple words. Say where to run each command and where each file goes. Do not assume prior experience.'
      : 'LEVEL: ADVANCED. Be concise on basics. Add architecture notes, edge cases, performance and security details.')
    : '';
  const sections = isApp ? APP_SECTIONS : PROJECT_SECTIONS;

  const context = [
    `DETECTED CONTEXT: intent=${intent.label}; platforms=${reqs.platforms.join(', ') || 'not stated'}; tech=${reqs.tech.join(', ') || 'not stated'}; features=${reqs.features.join(', ') || 'not stated'}`,
    missing.length ? `MISSING INFORMATION (state assumptions): ${missing.join('; ')}` : '',
  ].filter(Boolean).join('\n');

  const userContent = action === 'new'
    ? `${context}\n\nUSER PROJECT REQUEST:\n${text}\n\n${levelRule}\n\n${sections}`
    : `${context}\n\nORIGINAL REQUEST:\n${text}\n\nPREVIOUS OUTPUT:\n${previousOutput}\n\nTASK: ${
      action === 'regenerate' ? 'Regenerate with a fresh approach, same requirements.'
      : action === 'detailed' ? 'Expand with more detail and concrete code.'
      : 'Improve clarity, completeness and correctness.'
    }\n\n${levelRule}\n\n${sections}`;

  const result = await runChat(isApp ? 'coding' : 'planner', {
    messages: [{ role: 'system', content: system }, { role: 'user', content: userContent }],
    temperature: action === 'regenerate' ? 0.9 : 0.5,
    maxTokens: MAX_TOKENS,
    timeoutMs: 180000,
    modelOverride,
  });

  const { text: cleanText, quality } = validateOutput(result.text, { intent, moduleName, skills });
  quality.missingInfo = missing;
  if (isApp) {
    const low = cleanText.toLowerCase();
    const stages = [low.includes('stage a'), low.includes('stage b'), low.includes('stage c')];
    if (!stages.every(Boolean)) {
      quality.issues.push({ level: 'warning', message: 'Not all three stages (A, B, C) were found in the output. Use Regenerate or Make More Detailed.' });
      quality.score = Math.max(0, quality.score - 15);
    }
  }
  return {
    output: cleanText,
    meta: {
      intent, skills: skillNames(skills), missing, language, mode, action, level,
      model: result.model, provider: result.providerName, usage: result.usage, quality,
    },
  };
}
