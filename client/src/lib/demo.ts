import type { ModuleName, PromptItem, ResultMeta } from './api';

/**
 * Demo mode for the static frontend preview.
 * No backend: results come from local templates and are stored in this browser.
 */

const STORE_KEY = 'promptiq-demo-v1';
const DEMO_MODEL = 'Demo template (browser)';
const DEMO_PROVIDER = 'Demo mode — no AI';

interface DemoVersion {
  id: number;
  created_at: string;
  output: string;
}

interface DemoRecord extends PromptItem {
  versions: DemoVersion[];
}

function readAll(): DemoRecord[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(items: DemoRecord[]): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(items));
  } catch {
    /* storage blocked or full */
  }
}

function strip(record: DemoRecord): PromptItem {
  const { versions: _versions, ...item } = record;
  return item;
}

function nextId(items: DemoRecord[]): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}

function nextVersionId(): number {
  return Date.now();
}

export function demoList(filter: 'history' | 'saved', q: string, module: string) {
  let items = readAll();
  if (filter === 'saved') items = items.filter((item) => item.isSaved);
  if (module) items = items.filter((item) => item.module === module);
  const query = q.trim().toLowerCase();
  if (query) {
    items = items.filter((item) =>
      item.title.toLowerCase().includes(query) ||
      item.userInput.toLowerCase().includes(query) ||
      item.output.toLowerCase().includes(query)
    );
  }
  items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { total: items.length, items: items.map(strip) };
}

export function demoStats(): { history: number; saved: number } {
  const all = readAll();
  return { history: all.length, saved: all.filter((item) => item.isSaved).length };
}

export function demoRecent(limit = 5): PromptItem[] {
  return readAll()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, limit)
    .map(strip);
}

export function demoGet(id: number): { item: PromptItem; versions: Array<{ id: number; created_at: string }> } | null {
  const record = readAll().find((item) => item.id === id);
  if (!record) return null;
  return {
    item: strip(record),
    versions: record.versions.map((v) => ({ id: v.id, created_at: v.created_at })),
  };
}

export function demoCreate(input: {
  module: ModuleName;
  title: string;
  userInput: string;
  output: string;
  language: string;
  mode: string;
  meta: ResultMeta | null;
  model?: string;
  providerName?: string;
}): PromptItem {
  const items = readAll();
  const now = new Date().toISOString();
  const record: DemoRecord = {
    id: nextId(items),
    module: input.module,
    title: input.title,
    userInput: input.userInput,
    output: input.output,
    language: input.language,
    mode: input.mode,
    model: input.model || DEMO_MODEL,
    providerName: input.providerName || DEMO_PROVIDER,
    isSaved: false,
    createdAt: now,
    updatedAt: now,
    meta: input.meta,
    versions: [],
  };
  items.push(record);
  writeAll(items);
  return strip(record);
}

export function demoUpdate(id: number, patch: { output?: string; isSaved?: boolean; meta?: ResultMeta | null }): { item: PromptItem } | null {
  const items = readAll();
  const record = items.find((item) => item.id === id);
  if (!record) return null;
  if (typeof patch.output === 'string' && patch.output !== record.output) {
    record.versions.unshift({ id: nextVersionId(), created_at: record.updatedAt, output: record.output });
    record.output = patch.output;
  }
  if (typeof patch.isSaved === 'boolean') record.isSaved = patch.isSaved;
  if (patch.meta !== undefined) record.meta = patch.meta;
  record.updatedAt = new Date().toISOString();
  writeAll(items);
  return { item: strip(record) };
}

export function demoVersion(id: number, versionId: number): { output: string } | null {
  const record = readAll().find((item) => item.id === id);
  if (!record) return null;
  const version = record.versions.find((v) => v.id === versionId);
  return version ? { output: version.output } : null;
}

export function demoDelete(id: number): void {
  writeAll(readAll().filter((item) => item.id !== id));
}

export function demoClearHistory(): number {
  const items = readAll();
  const keep = items.filter((item) => item.isSaved);
  writeAll(keep);
  return items.length - keep.length;
}

export function demoRestoreVersion(id: number, versionId: number): boolean {
  const items = readAll();
  const record = items.find((item) => item.id === id);
  if (!record) return false;
  const version = record.versions.find((v) => v.id === versionId);
  if (!version) return false;
  record.versions.unshift({ id: nextVersionId(), created_at: record.updatedAt, output: record.output });
  record.versions = record.versions.filter((v) => v.id !== versionId);
  record.output = version.output;
  record.updatedAt = new Date().toISOString();
  writeAll(items);
  return true;
}

// ---------- Template generator ----------

export interface DemoGenerateInput {
  module: ModuleName;
  input: string;
  language?: string;
  mode?: string;
  action?: string;
  previousOutput?: string;
}

export interface DemoGenerateResult {
  title: string;
  output: string;
  meta: ResultMeta;
}

const MODULE_LABELS: Record<ModuleName, string> = {
  generator: 'Prompt Generator',
  architect: 'Project Architect',
  planner: 'Project Planner',
  app: 'App Development Planner',
  research: 'Research Assistant',
  voice: 'Voice Assistant',
  image: 'Image Analyzer',
};

const LANGUAGE_NOTE: Record<string, string> = {
  tamil: 'தமிழில் பதிலளிக்கவும் (respond in Tamil; keep technical terms in English).',
  tanglish: 'Respond in Tanglish (Tamil + English, Roman script).',
  hindi: 'हिन्दी में उत्तर दें (respond in Hindi; keep technical terms in English).',
};

function cleanInput(input: string): string {
  return input.trim().replace(/\s+/g, ' ');
}

function titleFromInput(input: string, fallback: string): string {
  const clean = cleanInput(input);
  if (!clean) return fallback;
  return clean.length > 64 ? `${clean.slice(0, 61)}…` : clean;
}

function demoMeta(module: ModuleName, language: string, mode: string): ResultMeta {
  return {
    model: DEMO_MODEL,
    provider: DEMO_PROVIDER,
    language,
    mode,
    intent: { label: MODULE_LABELS[module], confidence: 1 },
    quality: {
      score: 60,
      issues: [
        {
          level: 'info',
          message: 'Demo mode: this result is built from a local template in your browser. It is not AI output.',
        },
      ],
    },
  };
}

function langLine(language: string): string {
  return LANGUAGE_NOTE[language] ? `\n**Language:** ${LANGUAGE_NOTE[language]}\n` : '';
}

function detailLine(mode: string): string {
  if (mode === 'quick') return 'Keep the answer short and focused on the MVP.';
  if (mode === 'expert') return 'Go deep: include edge cases, risks, and measurable acceptance criteria.';
  return 'Give a clear, practical answer with enough detail to start building.';
}

function generatorTemplate(input: string, language: string, mode: string): string {
  const idea = cleanInput(input);
  return `# Professional Prompt (Demo)

> Demo mode: this prompt is built from a local template, not AI. Use it as a starting point.

## Role
You are an expert product planner and prompt engineer.

## Task
${idea}

## Context
The user wants a professional, ready-to-use result for the idea above. ${detailLine(mode)}

## Requirements
- Understand the main goal and the people who will use it.
- List the core features needed for a first working version (MVP).
- Name the platform, main screens, and data to store.
- Point out missing details and state any assumptions clearly.
- Keep the solution simple, testable, and easy to explain.
${langLine(language)}
## Constraints
- Do not invent facts about time-sensitive topics.
- Prefer simple, well-known tools over complex ones.
- Mark any unverified claim as UNVERIFIED.

## Output format
1. Short summary
2. Requirements list
3. Step-by-step plan
4. Starter content or prompt text
5. Assumptions and open questions
6. Acceptance checklist

## Quality checklist
- [ ] The goal is clear in one sentence.
- [ ] Every requirement is testable.
- [ ] Assumptions are written down.
- [ ] The next step is obvious for a beginner.
`;
}

function architectTemplate(input: string, language: string, mode: string): string {
  const idea = cleanInput(input);
  return `# Project Blueprint (Demo)

> Demo mode: this short blueprint is built from a local template, not AI. The full app produces a 34-section blueprint with validation and repair.

## 1. Idea summary
${idea}

## 2. Users and roles
- Primary user: the person who completes the main task.
- Admin: manages content, users, and reports.

## 3. MVP features
- Sign in and sign up with basic roles.
- Create, read, update, and delete the main item.
- Search and filter the list.
- Simple dashboard with key counts.

## 4. Technology stack
- Frontend: React with TypeScript and Tailwind CSS.
- Backend: Node.js with Express.
- Database: SQLite for local use, PostgreSQL for production.
- Hosting: any Node.js host with HTTPS.

## 5. System architecture
Browser (React) → REST API (Express) → Database. Keep one clear API layer and validate all input on the server.

## 6. Database tables (starter schema)
- users(id, name, email, password_hash, role, created_at)
- items(id, owner_id, title, details, status, created_at, updated_at)

## 7. API endpoints
- POST /api/auth/register, POST /api/auth/login
- GET /api/items, POST /api/items
- PUT /api/items/:id, DELETE /api/items/:id

## 8. Roadmap
1. Setup and project skeleton
2. Database tables and API
3. Main screens and forms
4. Search, filters, and dashboard
5. Testing and bug fixes
6. Deployment and backup

## 9. Testing
- Unit tests for validation and API handlers.
- Manual flow tests for the main task from start to end.
- Empty state, error state, and permission checks.

## 10. Security
- Hash passwords. Never store plain text.
- Validate and limit every request body.
- Check owner on every read and write.
- Use HTTPS and security headers.

## 11. Deployment
Build the frontend, run the server behind a TLS proxy, set environment variables, and back up the database daily.

## 12. Risks and assumptions
- Assumption: small team and modest traffic at launch.
- Risk: unclear requirements. Write them as testable statements before coding.
${langLine(language)}
${mode === 'quick' ? '> Quick mode: focus only on sections 1–4 and 8.\n' : ''}`;
}

function plannerTemplate(input: string, language: string, mode: string): string {
  const idea = cleanInput(input);
  return `# Project Plan (Demo)

> Demo mode: this plan is built from a local template, not AI.

## 1. Problem statement
${idea}

## 2. Goals
- Solve the main problem with the smallest useful product.
- Make the result easy to test and easy to extend.

## 3. Target users
- End users who do the main task.
- Admin who manages data.

## 4. Scope (MVP)
- Core workflow from start to end.
- Login and roles.
- Simple reporting view.

## 5. Out of scope (first version)
- Payments, mobile apps, and advanced analytics.

## 6. Features
| Feature | Priority | Notes |
| --- | --- | --- |
| Login | Must | Email and password |
| Main workflow | Must | Create, edit, delete |
| Search | Should | Filter by keyword |
| Reports | Could | Basic counts only |

## 7. Architecture
Client → API → Database. Keep modules small and names clear.

## 8. Data model
- User: id, name, email, role.
- Main record: id, owner, title, details, status, timestamps.

## 9. API design
REST endpoints with JSON. Validate input. Return clear error codes and messages.

## 10. UI screens
Login, main list, create/edit form, detail view, settings.

## 11. Security
Password hashing, input limits, role checks, HTTPS, regular backups.

## 12. Testing plan
Unit tests for rules, API tests for endpoints, manual flow test before each release.

## 13. Deployment
Node.js host with HTTPS, environment variables, and a daily database backup.

## 14. Timeline (example)
Week 1: setup and API. Week 2: screens. Week 3: testing and deployment.

## 15. Risks
- Scope creep: keep the MVP list fixed until launch.
- Missing details: write assumptions before coding.

## 16. Assumptions
- Single server is enough for launch.
- Users have modern browsers.
${langLine(language)}
${mode === 'quick' ? '> Quick mode: sections 1–4 and 14 are enough to start.\n' : ''}`;
}

function appTemplate(input: string, language: string, mode: string): string {
  const idea = cleanInput(input);
  return `# App Development Guide (Demo)

> Demo mode: this guide is built from a local template, not AI.

## Idea
${idea}

## Stage A — Frontend
1. Create the project and page layout.
2. Build the main screens: list, create/edit form, detail.
3. Add loading, empty, and error states.
- Test: type the main task in each screen and check validation.

## Stage B — Backend
1. Create the database tables and models.
2. Add API endpoints with input validation.
3. Add login and role checks.
- Test: call each endpoint with good and bad input.

## Stage C — Integration
1. Connect the frontend to the API.
2. Handle errors and show clear messages.
3. Run the full workflow from sign-up to delete.
- Test: complete the main task as a new user.

## Common mistakes
- Saving secrets in frontend code.
- Skipping server-side validation.
- No loading or error states.
${mode === 'advanced' ? '- Add rate limits, logs, and database indexes early.\n' : ''}
${langLine(language)}`;
}

function researchTemplate(input: string, language: string, mode: string): string {
  const topic = cleanInput(input);
  return `# Research Brief (Demo)

> Demo mode: this brief is built from a local template, not AI. It has no live web access — verify every source yourself.

## Topic
${topic}

## Main question
What are the key facts, options, and trade-offs about: ${topic}?

## Sub-questions
1. What is already known, and who reported it?
2. Which methods or solutions exist today?
3. What are the costs, limits, and risks?
4. What is still unclear and needs primary research?

## Research method
- Search official docs, papers, and trusted reports.
- Record the source, date, and key claim for every fact.
- Compare at least three sources before you trust a claim.

## Ready-to-use research prompt
> Act as a careful research assistant. Build a structured review of "${topic}". Separate confirmed facts from opinions. Cite a source, date, and link for every fact. Mark uncertain or time-sensitive claims as UNVERIFIED. End with open questions and next steps.

## Evaluation checklist
- [ ] Every fact has a source.
- [ ] Opposing views are listed.
- [ ] Time-sensitive facts are marked UNVERIFIED.
${langLine(language)}
${mode === 'quick' ? '> Quick mode: answer sub-questions 1 and 3 first.\n' : ''}`;
}

function demoBody(module: ModuleName, input: string, language: string, mode: string): string {
  switch (module) {
    case 'architect':
      return architectTemplate(input, language, mode);
    case 'planner':
      return plannerTemplate(input, language, mode);
    case 'app':
      return appTemplate(input, language, mode);
    case 'research':
      return researchTemplate(input, language, mode);
    case 'generator':
    default:
      return generatorTemplate(input, language, mode);
  }
}

function transformDemo(action: string, previousOutput: string, input: string, language: string, mode: string): string {
  const base = previousOutput.trim();
  if (!base) return demoBody('generator', input, language, mode);

  if (action === 'improve') {
    return `${base}

## Improvements applied (Demo)

- Clarified the goal and the target user.
- Made each requirement testable.
- Added missing assumptions and open questions.
- Kept the language simple and direct.`;
  }

  if (action === 'detailed') {
    return `${base}

## More detail (Demo)

### Edge cases
- Empty input, very long input, and duplicate entries.
- Slow network or failed request: show a clear message and a retry option.
- Permission denied: hide actions the user cannot use.

### Acceptance criteria
- The main task can be completed from start to end.
- Every error message tells the user what to do next.
- The result is easy to test by a second person.
${langLine(language)}
${mode === 'expert' ? '\n### Measurement\n- Add simple timing and error logs before launch.\n' : ''}`;
  }

  if (action === 'simplify') {
    const lines = base.split('\n').filter((line) => line.trim());
    const bullets = lines
      .filter((line) => /^([-*]|\d+\.)\s/.test(line.trim()))
      .slice(0, 6)
      .map((line) => line.replace(/^([-*]|\d+\.)\s/, '- '));
    const summary = bullets.length > 0 ? bullets.join('\n') : `- ${cleanInput(input) || 'Main task'}`;
    return `# Simplified Version (Demo)

${summary}

*Demo mode: this is a shortened local summary, not AI output.*`;
  }

  // regenerate
  return `${demoBody('generator', input, language, mode).replace('# Professional Prompt (Demo)', '# Professional Prompt (Demo — variant 2)')}`;
}

export function demoGenerate({ module, input, language = 'auto', mode = 'balanced', action = 'new', previousOutput = '' }: DemoGenerateInput): DemoGenerateResult {
  const meta = demoMeta(module, language, mode);
  if (action !== 'new' && previousOutput.trim()) {
    const output = transformDemo(action, previousOutput, input, language, mode);
    return { title: titleFromInput(input, MODULE_LABELS[module]), output, meta };
  }
  return {
    title: titleFromInput(input, MODULE_LABELS[module]),
    output: demoBody(module, input, language, mode),
    meta,
  };
}
