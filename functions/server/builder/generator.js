import { runChat } from '../ai/router.js';
import { AppError } from '../errors.js';

/**
 * AI code generation for the builder. All project files come from the
 * configured model. This module only validates the shape, limits and paths.
 */

const MAX_FILES = 60;
const MAX_FILE_BYTES = 160 * 1024;
const MAX_TOTAL_BYTES = 1_200_000;

const ALLOWED_EXT = new Set(['.html', '.css', '.js', '.mjs', '.cjs', '.json', '.sql', '.md', '.txt', '.svg', '.env', '.example', '.gitignore']);
const ALLOWED_NAMES = new Set(['.gitignore', '.env.example', 'Dockerfile', 'Procfile', 'README']);

export function isSafeProjectPath(p) {
  if (typeof p !== 'string') return false;
  const s = p.trim();
  if (!s || s.length > 160) return false;
  if (s.includes('\\') || s.includes('\0') || s.startsWith('/') || /^[a-zA-Z]:/.test(s)) return false;
  if (s.split('/').some((seg) => seg === '..' || seg === '.' || seg === '')) return false;
  if (/(^|\/)node_modules(\/|$)/.test(s) || /(^|\/)\.git(\/|$)/.test(s)) return false;
  const base = s.split('/').pop();
  if (ALLOWED_NAMES.has(base)) return true;
  const lower = base.toLowerCase();
  if (lower === '.env' || lower.startsWith('.env.') && !lower.endsWith('.example')) return false;
  const dot = base.lastIndexOf('.');
  if (dot <= 0 && !ALLOWED_NAMES.has(base)) return false;
  return ALLOWED_EXT.has(base.slice(dot).toLowerCase());
}

export function classifyFile(filePath, content = '') {
  const p = filePath.toLowerCase();
  const base = p.split('/').pop();
  if (/(^|\/)(tests?|__tests__)\//.test(p) || /\.test\.[cm]?js$/.test(p) || /\.spec\.[cm]?js$/.test(p)) return 'test';
  if (p.endsWith('.sql') || /(^|\/)(db|database|schema|migrations?)\b/.test(p) || /node:sqlite|CREATE TABLE|sqlite/i.test(content)) return 'database';
  if (/(^|\/)(server|api|backend|routes|controllers|services|lib|src\/server)(\/|\.|$)/.test(p) && !p.endsWith('.html') && !p.endsWith('.css')) return 'backend';
  if (p.endsWith('.html') || p.endsWith('.css') || /(^|\/)(public|client|frontend|static)\//.test(p)) return 'frontend';
  if (p.endsWith('.md') || base === '.gitignore' || base === '.env.example' || base.includes('docker') || base === 'procfile') return 'docs';
  if (p.endsWith('.json')) return 'config';
  return 'app';
}

/** Extract the first JSON object from model text (tolerates code fences and extra prose). */
export function extractJson(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [];
  if (fenced) candidates.push(fenced[1].trim());
  candidates.push(raw);
  const first = raw.indexOf('{');
  const last = raw.lastIndexOf('}');
  if (first >= 0 && last > first) candidates.push(raw.slice(first, last + 1));
  for (const c of candidates) {
    try {
      const obj = JSON.parse(c);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
    } catch { /* try next */ }
  }
  return null;
}

/** Validate and normalise a file list from the model. Throws AppError on hard problems. */
function validateFiles(files) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new AppError('The AI response did not include any project files.', { code: 'BUILDER_NO_FILES' });
  }
  if (files.length > MAX_FILES) {
    throw new AppError(`The AI returned ${files.length} files. The limit is ${MAX_FILES}.`, { code: 'BUILDER_TOO_MANY_FILES' });
  }
  const out = [];
  const seen = new Set();
  let total = 0;
  for (const f of files) {
    const p = String(f?.path || '').trim().replace(/^\.\//, '');
    if (!isSafeProjectPath(p)) {
      throw new AppError(`The AI returned an unsafe or unsupported file path: ${String(f?.path || '').slice(0, 80)}`, { code: 'BUILDER_BAD_PATH' });
    }
    if (seen.has(p)) throw new AppError(`The AI returned the file twice: ${p}`, { code: 'BUILDER_DUPLICATE_FILE' });
    let content = typeof f?.content === 'string' ? f.content : '';
    const bytes = Buffer.byteLength(content, 'utf8');
    if (bytes > MAX_FILE_BYTES) throw new AppError(`File ${p} is too large (${bytes} bytes). The limit is ${MAX_FILE_BYTES}.`, { code: 'BUILDER_FILE_TOO_LARGE' });
    total += bytes;
    seen.add(p);
    out.push({ path: p, content });
  }
  if (total > MAX_TOTAL_BYTES) throw new AppError('The generated project is too large.', { code: 'BUILDER_PROJECT_TOO_LARGE' });
  return out;
}

function systemPrompt(plan, level) {
  return [
    'You are PROMPTIQ Autonomous Builder: a senior full-stack engineer who writes complete, runnable, tested software.',
    'You must reply with ONE valid JSON object only. No markdown fences, no prose outside JSON.',
    'JSON shape: {"summary":"one line","howToRun":"exact commands","files":[{"path":"relative/path","content":"full file text"}]}',
    'HARD RULES:',
    '- Write real, working code. No placeholders, no TODO comments, no fake success messages, no hardcoded demo data pretending to be real data.',
    '- Every button and form in the UI must work end to end.',
    '- Prefer zero-dependency Node.js 24 (built-in node:http, node:sqlite, node:test, node:crypto) and vanilla HTML/CSS/JS, so `node --test` and `node server.mjs` work with no npm install. Use another stack only if the plan or user constraints explicitly require it; then include a complete package.json with exact dependencies and a working npm test script.',
    '- Include at least one automated test file (tests/*.test.mjs) using node:test. Tests must start the real server/app on an ephemeral port, exercise the main user workflow through real HTTP requests, check validation errors, and (when a database exists) confirm data persists after reopening the database. Never write tests that only check trivial truths.',
    '- Database: use node:sqlite DatabaseSync with CREATE TABLE IF NOT EXISTS, parameterised queries, constraints and indexes. The import is exactly `import { DatabaseSync } from "node:sqlite";`. Never write `node:sqlite3` or another module name. Store the database file under process.env.DATABASE_PATH || path.join(process.cwd(), "data", "app.db"); allow ":memory:" only in tests when passed explicitly.',
    '- Imports: before you answer, check that every import is a real Node.js 24 built-in module (node:http, node:sqlite, node:test, node:crypto, node:fs, node:path, node:assert, node:url) or a file you included. Do not import packages that are not installed (for example express, dotenv, sqlite3).',
    '- Server: read PORT from process.env.PORT (default 3000), export the server factory (for tests) or start only when run directly. Serve static files from public/ and JSON API under /api. Return JSON errors as {error:{code,message}} and never leak stack traces.',
    '- Security: validate input on the server, hash passwords with crypto.scrypt when accounts exist, escape user text in the DOM (use textContent, never innerHTML with user data), no secrets in code.',
    '- Accessibility and responsiveness are required: labels on inputs, keyboard usable, responsive CSS with no horizontal overflow on a 375px screen, plus loading, error and empty states.',
    '- Android WebView rule: when Android output is requested, the frontend must work inside a Capacitor WebView. Never hardcode localhost or a development URL. On the web use relative /api paths; when running natively (window.Capacitor?.isNativePlatform?.()) use offline local storage or a configurable API base URL. All asset paths must work from the page root.',
    '- Also include README.md (how to run, how to test, folder structure, build instructions, env vars) and .env.example if any env var is used.',
    `Project plan (deterministic, already approved): ${JSON.stringify(plan)}`,
    `Depth: ${level === 'advanced' ? 'Professional. Full validation, clear module structure, comments on non-obvious logic.' : 'Beginner. Clean, readable code with short helpful comments.'}`,
    '- Keep total project size reasonable (usually 6 to 20 files). Return every file in full.',
  ].join('\n');
}

function userPrompt(job, plan) {
  return [
    `IDEA: ${job.idea}`,
    job.constraints ? `EXTRA CONSTRAINTS: ${job.constraints}` : '',
    `PROJECT TITLE: ${plan.title}`,
    `FEATURE TARGETS: Essential: ${plan.features.essential.join(', ')}. Recommended (include when simple): ${plan.features.recommended.slice(0, 3).join(', ')}.`,
    `AUTH REQUIRED: ${plan.authRequired ? 'yes' : 'no'}. DATABASE REQUIRED: ${plan.databaseRequired ? 'yes' : 'no'}.`,
    `STACK GUIDANCE: Frontend: ${plan.stack.frontend}. Backend: ${plan.stack.backend}. Database: ${plan.stack.database}.`,
    'Write the complete project files now as JSON only.',
  ].filter(Boolean).join('\n');
}

async function callBuilder(messages, { temperature = 0.2, maxTokens = 12000 } = {}) {
  try {
    return await runChat('coding', { messages, temperature, maxTokens, timeoutMs: 180000 });
  } catch (err) {
    // Keep the router's own NO_CHAT_MODEL message; only rewrite the no-provider case.
    if (err instanceof AppError && err.code === 'NO_PROVIDER') {
      throw new AppError('No AI provider is configured. Add a provider and chat model in API Settings. The builder cannot write real code without a model.', { status: 400, code: 'NO_PROVIDER' });
    }
    throw err;
  }
}

/** Generate a complete project from one idea. Returns { files, summary, howToRun, model, provider }. */
export async function generateProject({ job, plan, level }) {
  const result = await callBuilder(
    [
      { role: 'system', content: systemPrompt(plan, level) },
      { role: 'user', content: userPrompt(job, plan) },
    ],
    { temperature: 0.2, maxTokens: 12000 }
  );
  let obj = extractJson(result.text);
  if (!obj) {
    // One retry asking for valid JSON only.
    const retry = await callBuilder(
      [
        { role: 'system', content: systemPrompt(plan, level) },
        { role: 'user', content: `${userPrompt(job, plan)}\n\nYour previous reply was not valid JSON. Return ONLY the JSON object with the full "files" array.` },
      ],
      { temperature: 0, maxTokens: 12000 }
    );
    obj = extractJson(retry.text);
    if (!obj) throw new AppError('The AI did not return a valid JSON project. Try again or switch to a stronger model.', { code: 'BUILDER_BAD_JSON' });
  }
  const files = validateFiles(obj.files);
  return {
    files,
    summary: String(obj.summary || '').slice(0, 500),
    howToRun: String(obj.howToRun || '').slice(0, 800),
    model: result.model,
    providerName: result.providerName,
    usage: result.usage || null,
  };
}

/** Ask the model to fix concrete errors. Returns { files, rootCause, fixSummary }. */
export async function repairProject({ job, plan, level, files, errors, attempt }) {
  const trimmed = files.map((f) => ({ path: f.path, content: f.content.length > MAX_FILE_BYTES ? `${f.content.slice(0, MAX_FILE_BYTES)}\n/* truncated */` : f.content }));
  const result = await callBuilder(
    [
      {
        role: 'system',
        content: [
          'You are PROMPTIQ Builder repair engineer. Real test/build commands failed on the project files given below.',
          'Find the REAL root cause from the command output, then return a JSON object only:',
          '{"rootCause":"why it failed","fixSummary":"what you changed","files":[{"path":"relative/path","content":"complete corrected file"}]}',
          'Rules: return complete corrected files for every file you change (not diffs). Keep all other features working. Do not delete or weaken tests to make them pass, do not hide errors, do not add fake assertions. Fix the application code, or add the missing feature the plan requires. Only change test expectations when the test itself contradicts the plan.',
          'Prefer zero-dependency Node.js 24. JSON only, no prose.',
        ].join('\n'),
      },
      {
        role: 'user',
        content: JSON.stringify({ idea: job.idea, constraints: job.constraints, attempt, errors, requiredByPlan: { database: plan.databaseRequired, auth: plan.authRequired, backend: plan.backendRequired }, files: trimmed }),
      },
    ],
    { temperature: 0.1, maxTokens: 12000 }
  );
  let obj = extractJson(result.text);
  if (!obj) throw new AppError('The AI repair reply was not valid JSON.', { code: 'BUILDER_BAD_JSON' });
  const filesOut = validateFiles(obj.files || []);
  return {
    files: filesOut,
    rootCause: String(obj.rootCause || '').slice(0, 2000),
    fixSummary: String(obj.fixSummary || '').slice(0, 2000),
    model: result.model,
    providerName: result.providerName,
  };
}
