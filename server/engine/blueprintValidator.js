/**
 * Architecture Consistency Validator & Blueprint Quality Evaluator.
 *
 * Deterministic, rule-based checks on a generated Project Architect blueprint.
 * Nothing here calls an AI model. The score is an estimate from real content
 * checks (not from asking the model to grade itself) and it is labelled as an
 * AI-assisted rule-based estimate in the UI.
 */

export const BLUEPRINT_SECTIONS = [
  'Project Overview',
  'Problem Statement',
  'Project Goals',
  'Target Users',
  'User Roles',
  'Requirements Analysis',
  'Assumptions and Constraints',
  'Functional Requirements',
  'Non-Functional Requirements',
  'Feature Discovery Matrix',
  'MVP Scope',
  'Recommended Features',
  'Advanced and Future Features',
  'User Workflows',
  'System Architecture',
  'Technology Stack',
  'Technology Alternatives and Trade-offs',
  'Frontend Architecture',
  'Backend Architecture',
  'Database Design',
  'API Specification',
  'External Integrations',
  'Skills Required',
  'Beginner Learning Roadmap',
  'Folder Structure',
  'Development Roadmap',
  'Testing Strategy',
  'Security Plan',
  'Deployment Architecture',
  'Cost and Complexity Estimate',
  'Risks and Challenges',
  'Acceptance Criteria',
  'Production Readiness Checklist',
  'Final Technical Recommendation',
];

const ALIASES = {
  'final professional recommendation': 'Final Technical Recommendation',
  'final recommendation': 'Final Technical Recommendation',
  'recommended technology stack': 'Technology Stack',
  'technology stack recommendation': 'Technology Stack',
  'technology alternatives and tradeoffs': 'Technology Alternatives and Trade-offs',
  'technology alternatives tradeoffs': 'Technology Alternatives and Trade-offs',
  'database architecture': 'Database Design',
  'database schema': 'Database Design',
  'api requirements': 'API Specification',
  'api design': 'API Specification',
  'folder structure and project architecture': 'Folder Structure',
  'development roadmap and implementation plan': 'Development Roadmap',
  'security and quality engineering': 'Security Plan',
  'security requirements': 'Security Plan',
  'testing and quality assurance': 'Testing Strategy',
  'deployment and production readiness': 'Deployment Architecture',
  'risks challenges and mitigation': 'Risks and Challenges',
  'estimated complexity': 'Cost and Complexity Estimate',
  'cost and complexity': 'Cost and Complexity Estimate',
};

const SECTION_WEIGHTS = { // rubric weights (sum = 100)
  relevance: 8,
  completeness: 10,
  features: 10,
  technology: 10,
  architecture: 8,
  database: 8,
  api: 8,
  security: 8,
  testing: 6,
  roadmap: 8,
  readiness: 8,
  readability: 8,
};

export const RUBRIC = [
  { id: 'relevance', label: 'Requirement understanding & project relevance', weight: SECTION_WEIGHTS.relevance },
  { id: 'completeness', label: 'Section completeness', weight: SECTION_WEIGHTS.completeness },
  { id: 'features', label: 'Requirements & feature discovery', weight: SECTION_WEIGHTS.features },
  { id: 'technology', label: 'Technology selection accuracy', weight: SECTION_WEIGHTS.technology },
  { id: 'architecture', label: 'Architecture consistency', weight: SECTION_WEIGHTS.architecture },
  { id: 'database', label: 'Database design quality', weight: SECTION_WEIGHTS.database },
  { id: 'api', label: 'API specification quality', weight: SECTION_WEIGHTS.api },
  { id: 'security', label: 'Security coverage', weight: SECTION_WEIGHTS.security },
  { id: 'testing', label: 'Testing coverage', weight: SECTION_WEIGHTS.testing },
  { id: 'roadmap', label: 'Roadmap practicality', weight: SECTION_WEIGHTS.roadmap },
  { id: 'readiness', label: 'Implementation readiness', weight: SECTION_WEIGHTS.readiness },
  { id: 'readability', label: 'Clarity & beginner readability', weight: SECTION_WEIGHTS.readability },
];

// ---------- helpers ----------

function norm(s) {
  return String(s || '').toLowerCase().replace(/&/g, ' and ')
    .replace(/^(?:section\s+)?\d+\s*[.):\-–—]?\s*/i, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

const NORM_TO_SECTION = new Map(BLUEPRINT_SECTIONS.map((t) => [norm(t), t]));
for (const [alias, target] of Object.entries(ALIASES)) NORM_TO_SECTION.set(norm(alias), target);

function matchSection(heading) {
  const n = norm(heading);
  if (NORM_TO_SECTION.has(n)) return NORM_TO_SECTION.get(n);
  for (const [key, target] of NORM_TO_SECTION) {
    if (key.length > 7 && (n.includes(key) || key.includes(n)) && Math.abs(n.length - key.length) <= 14) return target;
  }
  return null;
}

/** Split a blueprint into its numbered H2 sections. */
export function splitBlueprint(markdown) {
  const text = String(markdown || '');
  const lines = text.split('\n');
  const sections = [];
  let current = null;
  let inFence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    const m = !inFence ? line.match(/^(#{1,2})\s+(.+?)\s*#*\s*$/) : null;
    if (m) {
      const title = m[2].trim();
      const canonical = matchSection(title);
      if (current) sections.push(current);
      current = { heading: title, title: canonical || title, canonical, content: '', level: m[1].length };
      continue;
    }
    if (current) current.content += line + '\n';
  }
  if (current) sections.push(current);
  for (const s of sections) {
    s.content = s.content.trim();
    s.words = countWords(s.content);
  }
  return sections;
}

function countWords(s) {
  return String(s || '').replace(/```[\s\S]*?```/g, ' ').replace(/[|`*_#>()[\]{}:;,\-–—]/g, ' ').split(/\s+/).filter(Boolean).length;
}

function sectionMap(sections) {
  const map = new Map();
  for (const s of sections) {
    if (!s.canonical) continue;
    const existing = map.get(s.canonical);
    if (!existing || s.words > existing.words) map.set(s.canonical, s);
  }
  return map;
}

function sectionContent(map, title) {
  return map.get(title)?.content || '';
}

function fillerAnalysis(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l.length >= 25 && !l.startsWith('|'));
  const seen = new Map();
  const repeated = [];
  for (const l of lines) {
    const key = l.toLowerCase();
    if (seen.has(key)) repeated.push(l.slice(0, 80));
    else seen.set(key, 1);
  }
  const fillerPhrases = [
    /lorem ipsum/i, /\bTODO\b/, /\bTBD\b/, /placeholder/i, /as an ai\b/i,
    /in today'?s (?:fast[- ]paced|digital) world/i, /it is important to note that/i,
    /this section (?:will )?covers/i, /insert .* here/i,
  ];
  const found = fillerPhrases.filter((re) => re.test(text)).map((re) => re.source);
  const plain = text.replace(/```[\s\S]*?```/g, ' ');
  const sentences = plain.split(/[.!?]\s+/).map((s) => s.trim()).filter((s) => s.length > 20);
  return { repeated, fillerPhrases: found, sentences };
}

function extractEndpoints(text) {
  const re = /\b(GET|POST|PUT|PATCH|DELETE)\b\s*[`|]?\s*(\/api\/[A-Za-z0-9_\-/:{}]+|\/[A-Za-z0-9_\-/:{}]+)/g;
  const out = [];
  let m;
  while ((m = re.exec(text))) out.push({ method: m[1], path: m[2] });
  return out;
}

function extractTables(text) {
  const names = new Set();
  const createRe = /CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+[`"[]?([a-zA-Z_][a-zA-Z0-9_]*)[`"\]]?/gi;
  let m;
  while ((m = createRe.exec(text))) names.add(m[1].toLowerCase());
  // Markdown table first-column names ending in common patterns, or explicit names like `users` table.
  const tableRe = /\b([a-z][a-z0-9_]{2,})\s*(?:`|\*\*)?\s*(?:table|collection)\b/gi;
  while ((m = tableRe.exec(text))) {
    if (!['the', 'a', 'each', 'every', 'this', 'one', 'your', 'new', 'single', 'sql'].includes(m[1].toLowerCase())) names.add(m[1].toLowerCase());
  }
  return [...names];
}

function countTech(text, patterns) {
  return patterns.filter((re) => re.test(text)).length;
}

const FRONTEND_TECHS = [/react\b/i, /next\.?js/i, /vue\b/i, /angular/i, /svelte/i, /html\b/i, /flutter/i, /react native/i, /tailwind/i, /typescript/i, /javascript/i];
const BACKEND_TECHS = [/\bnode(?:\.js)?\b/i, /express/i, /fastapi/i, /\bflask\b/i, /django/i, /\bspring\b/i, /laravel/i, /\bphp\b/i, /supabase/i, /firebase/i, /serverless/i, /\basp\.?net/i, /\bgo\b|golang/i];
const DB_TECHS = [/postgres(?:ql)?/i, /mysql/i, /sqlite/i, /mongodb/i, /mariadb/i, /firebase/i, /supabase/i, /dynamodb/i, /\bredis\b/i];

function detectContradictions(text, sections, map, analysis) {
  const contradictions = [];
  const low = text.toLowerCase();
  const dbContent = sectionContent(map, 'Database Design');
  const apiContent = sectionContent(map, 'API Specification');
  const endpoints = extractEndpoints(apiContent || text);
  const tables = extractTables(dbContent || text);
  const hasLoginNeed = /\b(login|sign ?up|authentication|user accounts?|user roles?|admin dashboard|roles?)\b/i.test(analysis?.categoryLabel + ' ' + (analysis?.functionalRequirements || []).map((f) => f.name).join(' '));
  const authMentionedInInput = (analysis?.userMentions || []).some((m) => /login|roles|multi-user/i.test(m.label));

  if (/\b(no backend|backend[- ]less|frontend[- ]only|without a backend)\b/i.test(text) && (apiContent.length > 120 || tables.length > 0 || /\bauthentication\b/i.test(text))) {
    contradictions.push({ level: 'high', message: 'The blueprint says there is no backend, but it also defines API endpoints, database tables or authentication.', fix: 'Decide on one: a static site with no server, or a backend with the listed API and database.' });
  }
  if (/\b(no database|without a database|no data storage|no persistence)\b/i.test(text) && (tables.length > 0 || /CREATE\s+TABLE/i.test(text))) {
    contradictions.push({ level: 'high', message: 'The blueprint says no database is needed, but it defines database tables.', fix: 'Remove the database or remove the "no database" claim.' });
  }
  // Only flag a positive recommendation to store plain-text passwords, not a warning or a "common mistake" line.
  const plainPasswordRe = /\bplain[- ]?text passwords?\b|\bpasswords?\s+(?:are\s+|will be\s+|should be\s+)?(?:stored|saved|kept)\s+(?:in\s+|as\s+)?plain\b|\bstore\s+passwords?\s+(?:as|in)\s+plain/i;
  const avoidRe = /\b(avoid|never|do not|don't|mistake|mistakes|bad|wrong|insecure|unsafe|not recommended|must not|cannot|should not|instead of|rather than)\b/i;
  const sentencesForPlain = text.replace(/\n+/g, ' ').split(/(?<=[.!?])\s+/);
  const plainHits = sentencesForPlain.some((sentence) => plainPasswordRe.test(sentence) && !avoidRe.test(sentence));
  if (plainHits) {
    contradictions.push({ level: 'high', message: 'Passwords appear to be stored in plain text.', fix: 'Hash passwords with bcrypt, scrypt or Argon2 and never store the raw password.' });
  }
  if (/\bno (?:authentication|login)\b/i.test(text) && /\|\s*(?:POST|GET|PUT|DELETE)\s*\|\s*[^|]*\/?(?:login|auth|register)\b/i.test(apiContent)) {
    contradictions.push({ level: 'high', message: 'The blueprint says there is no authentication, but the API includes login or auth endpoints.', fix: 'Keep authentication and remove the "no authentication" statement.' });
  }
  // React Native recommended for a web-only project.
  const techContent = `${sectionContent(map, 'Technology Stack')}\n${sectionContent(map, 'Frontend Architecture')}`;
  const webOnly = analysis?.platformStated && analysis.platform.includes('Web') && !analysis.platform.includes('Mobile');
  if (webOnly && /react native|flutter/i.test(techContent) && !/\b(optional|alternative|not recommended|if you later add mobile|future)\b/i.test(techContent)) {
    contradictions.push({ level: 'medium', message: 'A mobile framework (React Native / Flutter) is recommended, but the target platform is web only.', fix: 'Use a web framework for the web app and list mobile frameworks as future alternatives.' });
  }
  // Auth flow inconsistency: JWT vs server sessions claimed as both primary.
  if (/\bjwt\b/i.test(text) && /server[- ]side session/i.test(text) && !/\b(instead of|rather than|versus|vs\.?)\b/i.test(text)) {
    contradictions.push({ level: 'medium', message: 'Both JWT and server-side sessions are described as the primary authentication method.', fix: 'Choose one primary session mechanism and explain the trade-off.' });
  }
  // Endpoint / table mismatch.
  const resources = [...new Set(endpoints.map((e) => {
    const seg = e.path.replace(/^\/api\/?/, '').split('/').filter(Boolean);
    const first = seg[0] || '';
    return first.replace(/[^a-z]/gi, '').toLowerCase();
  }).filter((s) => s.length > 1))];
  if (resources.length >= 2 && tables.length >= 1) {
    const dbLow = (dbContent || text).toLowerCase();
    const matchCount = resources.filter((r) => {
      const stem = r.replace(/s$/, '');
      return stem.length > 2 && dbLow.includes(stem);
    }).length;
    if (matchCount / resources.length < 0.6) {
      contradictions.push({ level: 'medium', message: `API resources (${resources.slice(0, 6).join(', ')}) do not clearly match the database tables (${tables.slice(0, 6).join(', ') || 'none found'}).`, fix: 'Align endpoint resource names with table names, or add the missing tables / endpoints.' });
    }
  }
  // Login feature without auth in backend/API.
  if (authMentionedInInput && !/\b(auth|login|session|jwt|oauth)\b/i.test(sectionContent(map, 'Backend Architecture') + apiContent)) {
    contradictions.push({ level: 'medium', message: 'The user asked for login or roles, but the backend/API sections do not describe authentication.', fix: 'Add an authentication flow (register, login, logout, session/JWT, role checks).' });
  }
  return contradictions;
}

function unsupportedClaims(text) {
  const out = [];
  const low = text.toLowerCase();
  if (/\b(guaranteed|100% secure|100% safe|fully secure|unhackable|never fails|completely free forever|unlimited free)\b/i.test(text)) {
    out.push('Contains absolute security or cost claims that cannot be guaranteed.');
  }
  if (/\b(?:security|encryption|authentication)\b[^.\n]{0,60}\b(?:is|are)\s+(?:fully\s+)?implemented\b/i.test(text)) {
    out.push('States that a security control "is implemented". A plan cannot prove that a control is implemented; mark it as planned until it is tested.');
  }
  if (/(?:₹|\$|€|£)\s?\d|(?:price|costs?)\s+(?:is|are|starts? at)\s+\$?\d/i.test(text) && !/unverified|verify|approx|depending on/i.test(text)) {
    out.push('Mentions specific prices or costs without marking them UNVERIFIED.');
  }
  if (/\b(latest version|current version|as of 20\d\d|newest model)\b/i.test(low) && !/unverified/i.test(low)) {
    out.push('Mentions time-sensitive versions without marking them UNVERIFIED.');
  }
  return out;
}

function complexStackMisuse(text, analysis) {
  const warnings = [];
  if (!analysis?.scaleIsSmall) return warnings;
  const sentences = text.split(/(?<=[.!?\n])\s+/);
  const complex = /(kubernetes|k8s|microservices?|service mesh|kafka|multi[- ]region|sharding)/i;
  for (const s of sentences) {
    if (complex.test(s) && !/\b(not needed|not recommended|avoid|overkill|unnecessary|do not use|only if|only when|when you (?:grow|scale)|at scale|later|future|instead of|without)\b/i.test(s)) {
      // Only flag when sentence looks like a recommendation.
      if (/\b(use|recommend|introduce|deploy|adopt|should)\b/i.test(s)) {
        warnings.push(`Recommends a complex technology for a small first release without a stated reason: "${s.trim().slice(0, 140)}"`);
      }
    }
  }
  return warnings.slice(0, 3);
}

// ---------- main validator ----------

export function validateBlueprint(output, { analysis = null, level = 'beginner' } = {}) {
  const text = String(output || '').trim();
  const sections = splitBlueprint(text);
  const map = sectionMap(sections);
  const foundTitles = new Set(sections.map((s) => s.canonical).filter(Boolean));
  const missingSections = BLUEPRINT_SECTIONS.filter((t) => !foundTitles.has(t));
  const filler = fillerAnalysis(text);
  const lower = text.toLowerCase();
  const issues = []; // {level: error|warning|info, message, fix?}
  const suggestions = [];
  const checks = [];
  const addCheck = (id, label, status, detail) => {
    checks.push({ id, label, status, detail });
  };

  const section = (t) => sectionContent(map, t);
  const techSec = section('Technology Stack');
  const altSec = section('Technology Alternatives and Trade-offs');
  const dbSec = section('Database Design');
  const apiSec = section('API Specification');
  const secSec = section('Security Plan');
  const testSec = section('Testing Strategy');
  const roadSec = section('Development Roadmap');
  const readSec = section('Production Readiness Checklist');
  const accSec = section('Acceptance Criteria');
  const folderSec = section('Folder Structure');
  const featureSec = `${section('Feature Discovery Matrix')}\n${section('MVP Scope')}\n${section('Recommended Features')}\n${section('Advanced and Future Features')}\n${section('Functional Requirements')}`;
  const archSec = `${section('System Architecture')}\n${section('Frontend Architecture')}\n${section('Backend Architecture')}`;
  const endpoints = extractEndpoints(apiSec || text);
  const tables = extractTables(dbSec || text);
  const contradictions = detectContradictions(text, sections, map, analysis);
  const unsupported = unsupportedClaims(text);
  const complexityWarnings = complexStackMisuse(text, analysis);

  // ---- 1. Relevance (8)
  let rel = SECTION_WEIGHTS.relevance;
  const catWords = analysis?.category === 'generic' ? [] : [
    analysis?.categoryLabel || '',
    ...(analysis?.keywords || []),
  ].join(' ').toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4);
  const catHits = analysis?.category === 'generic' ? 1 : catWords.filter((w) => lower.includes(w)).length;
  if (analysis && analysis.category !== 'generic' && catHits === 0) {
    rel -= 3;
    issues.push({ level: 'warning', message: 'The blueprint does not clearly reflect the detected project type.', fix: 'Regenerate so the blueprint stays focused on this project.' });
  }
  const ideaTokens = analysis?.ideaTokens || [];
  const tokenHits = ideaTokens.filter((t) => lower.includes(t)).length;
  if (ideaTokens.length >= 3 && tokenHits / ideaTokens.length < 0.35) {
    rel -= 2;
    issues.push({ level: 'warning', message: 'Many words from the original idea do not appear in the blueprint. The answer may be too generic.', fix: 'Regenerate or Improve to stay closer to the user request.' });
  }
  if (filler.repeated.length > 2) {
    rel -= 2;
    issues.push({ level: 'warning', message: `Found ${filler.repeated.length} repeated lines in the blueprint.`, fix: 'Remove repeated content and regenerate.' });
  }
  if (filler.fillerPhrases.length > 0) {
    rel -= Math.min(2, filler.fillerPhrases.length);
    issues.push({ level: 'warning', message: 'The blueprint contains placeholder or filler phrases (for example TODO, TBD or "Lorem ipsum").', fix: 'Replace placeholders with real, project-specific content.' });
  }
  rel = Math.max(0, rel);
  addCheck('relevance', 'Project-specific content (no filler)', rel >= 6 ? 'pass' : rel >= 4 ? 'warn' : 'fail', `${catHits} project keywords found, ${filler.repeated.length} repeated lines, ${filler.fillerPhrases.length} filler phrases`);

  // ---- 2. Completeness (10)
  const foundCount = BLUEPRINT_SECTIONS.length - missingSections.length;
  const substantial = BLUEPRINT_SECTIONS.filter((t) => (map.get(t)?.words || 0) >= 15).length;
  const completenessScore = (foundCount / BLUEPRINT_SECTIONS.length) * 8 + (substantial / BLUEPRINT_SECTIONS.length) * 2;
  if (missingSections.length) {
    issues.push({ level: missingSections.length > 8 ? 'error' : 'warning', message: `Missing ${missingSections.length} of ${BLUEPRINT_SECTIONS.length} sections: ${missingSections.slice(0, 6).join(', ')}${missingSections.length > 6 ? ', …' : ''}.`, fix: 'Regenerate or use More Detailed to get the full 34-section blueprint.' });
  }
  const thinSections = BLUEPRINT_SECTIONS.filter((t) => map.has(t) && map.get(t).words < 15);
  if (thinSections.length > 3) {
    issues.push({ level: 'warning', message: `${thinSections.length} sections contain only a heading or a few words.`, fix: 'Use More Detailed to expand thin sections.' });
  }
  addCheck('completeness', 'All 34 required sections present', missingSections.length === 0 ? 'pass' : 'fail', `${foundCount}/${BLUEPRINT_SECTIONS.length} sections found, ${substantial} with real content`);

  // ---- 3. Features (10)
  let feat = 0;
  const levelsPresent = ['Essential', 'Recommended', 'Advanced', 'Future'].filter((lv) => new RegExp(`\\b${lv}\\b`, 'i').test(featureSec)).length;
  feat += (levelsPresent / 4) * 2;
  if (levelsPresent < 4) {
    issues.push({ level: 'warning', message: `Feature priority levels missing: ${['Essential', 'Recommended', 'Advanced', 'Future'].filter((lv) => !new RegExp(`\\b${lv}\\b`, 'i').test(featureSec)).join(', ')}.`, fix: 'Group features into Essential, Recommended, Advanced/Future with clear reasons.' });
  }
  const matrixSec = section('Feature Discovery Matrix');
  const tableRows = (matrixSec.match(/^\|.*\|\s*$/gm) || []).length;
  const dataRows = Math.max(0, tableRows - 2);
  feat += dataRows >= 8 ? 3 : dataRows >= 4 ? 2 : dataRows >= 1 ? 0.75 : 0;
  if (dataRows < 4) {
    issues.push({ level: 'warning', message: 'The feature discovery matrix has fewer than 4 feature rows.', fix: 'Add a feature table with purpose, how it works, priority, dependencies and complexity.' });
  }
  const matrixFields = ['Purpose', 'How it works', 'Dependencies', 'Complexity', 'Priority'].filter((k) => new RegExp(k.replace(' ', '\\s+'), 'i').test(matrixSec));
  feat += (matrixFields.length / 5) * 2;
  const reqFields = ['problem', 'user interaction|workflow', 'technical requirement', 'implementation phase|development phase|MVP'];
  const matrixPlus = `${matrixSec}\n${section('Functional Requirements')}\n${section('MVP Scope')}`;
  const reqHits = reqFields.filter((p) => new RegExp(p, 'i').test(matrixPlus)).length;
  feat += (reqHits / reqFields.length) * 1;
  const stateWords = [
    ['edge cases', /edge case/i], ['error states', /error state|error message/i], ['empty states', /empty state/i],
    ['loading states', /loading state|skeleton|spinner/i], ['accessibility', /accessib/i],
  ];
  const stateHits = stateWords.filter(([, re]) => re.test(text)).length;
  feat += (stateHits / stateWords.length) * 1.25;
  if (stateHits < 3) {
    issues.push({ level: 'info', message: `Only ${stateHits}/5 UX quality topics found (edge cases, error states, empty states, loading states, accessibility).`, fix: 'Ask for More Detailed to cover these states.' });
  }
  const mvpOk = (map.get('MVP Scope')?.words || 0) >= 15 || /\bMVP\b/i.test(text);
  feat += mvpOk ? 0.75 : 0;
  const missingReq = [];
  for (const m of analysis?.userMentions || []) {
    let re;
    try { re = new RegExp(m.synonym, 'i'); } catch { re = new RegExp(m.label, 'i'); }
    if (!re.test(text)) missingReq.push(m.label);
  }
  for (const m of analysis?.mustCover || []) {
    if (!m.pattern.test(text)) missingReq.push(m.label);
  }
  const uniqueMissingReq = [...new Set(missingReq)];
  if (uniqueMissingReq.length) {
    feat = Math.max(0, feat - Math.min(2.5, uniqueMissingReq.length * 0.75));
    issues.push({ level: 'warning', message: `Requirements not clearly covered: ${uniqueMissingReq.join(', ')}.`, fix: 'Add these requirements to the functional requirements, features, database and API.' });
  }
  feat = Math.max(0, Math.min(10, feat));
  addCheck('features', 'Feature discovery & requirement coverage', feat >= 8 ? 'pass' : feat >= 5.5 ? 'warn' : 'fail', `${dataRows} feature rows, ${levelsPresent}/4 priority levels, ${stateHits}/5 UX states, ${uniqueMissingReq.length} uncovered requirements`);

  // ---- 4. Technology (10)
  let tech = 0;
  const fe = countTech(techSec, FRONTEND_TECHS);
  const be = countTech(techSec, BACKEND_TECHS);
  const db = countTech(techSec, DB_TECHS);
  tech += (fe > 0 ? 1 : 0) + (be > 0 ? 1 : 0) + (db > 0 ? 1 : 0);
  if (!fe || !be || !db) {
    issues.push({ level: 'warning', message: 'The technology stack does not clearly name a frontend, backend and database choice.', fix: 'Add one primary technology for each area.' });
  }
  const whyHits = (techSec.match(/\b(why|because|suitable|fits?|chosen|reason|advantage)\b/gi) || []).length;
  tech += whyHits >= 3 ? 1.5 : whyHits >= 1 ? 0.75 : 0;
  const altHits = ['alternative', 'trade-?off', 'pros?', 'cons?', 'disadvantage'].filter((p) => new RegExp(p, 'i').test(altSec)).length;
  tech += altHits >= 3 ? 2 : altHits >= 1 ? 1 : 0;
  if (altSec.split(/\s+/).length < 20) {
    issues.push({ level: 'info', message: 'Technology alternatives and trade-offs are thin.', fix: 'Compare at least the main alternatives with advantages and disadvantages.' });
  }
  const techFields = [
    ['advantages', /advantage|pros?\b/i], ['disadvantages', /disadvantage|cons?\b|limitation/i],
    ['mvp decision', /mvp|not required|optional|necessary/i], ['operational cost', /cost|pricing|operational|free tier/i],
  ];
  tech += (techFields.filter(([, re]) => re.test(`${techSec}\n${altSec}`)).length / techFields.length) * 1.5;
  const simple = analysis?.scaleIsSmall;
  if (simple && /kubernetes|k8s/i.test(techSec) && countTech(techSec, FRONTEND_TECHS) + countTech(techSec, BACKEND_TECHS) > 0) {
    // Only a problem when not explicitly rejected; complexStackMisuse gives the detailed warnings.
  }
  if (complexityWarnings.length) {
    tech = Math.max(0, tech - 2 * Math.min(2, complexityWarnings.length));
    issues.push({ level: 'warning', message: 'Complex technology recommended for a small project without a clear reason.', fix: 'Prefer the simplest architecture that meets the requirements.' });
  }
  if (unsupported.length) {
    tech = Math.max(0, tech - Math.min(1.5, unsupported.length * 0.75));
    for (const u of unsupported) issues.push({ level: 'warning', message: u, fix: 'Remove the claim or mark it as unverified.' });
  }
  tech = Math.max(0, Math.min(10, tech));
  addCheck('technology', 'Technology choices, reasons and trade-offs', tech >= 8 ? 'pass' : tech >= 5.5 ? 'warn' : 'fail', `Frontend ${fe}, backend ${be}, database ${db} technologies named; ${complexityWarnings.length} complexity warnings`);

  // ---- 5. Architecture consistency (8)
  let arch = 0;
  const archSections = ['System Architecture', 'Frontend Architecture', 'Backend Architecture'];
  const archPresent = archSections.filter((t) => (map.get(t)?.words || 0) >= 20).length;
  arch += (archPresent / 3) * 2.5;
  if (archPresent < 3) issues.push({ level: 'warning', message: 'System, frontend or backend architecture section is missing or too short.', fix: 'Regenerate or use More Detailed.' });
  const respOk = /fetch|api|http|backend/i.test(section('Frontend Architecture')) && /route|endpoint|api|validation/i.test(section('Backend Architecture'));
  arch += respOk ? 1.5 : 0.5;
  if (!respOk) issues.push({ level: 'info', message: 'Frontend and backend responsibilities are not clearly connected.', fix: 'Describe how the frontend calls the backend API.' });
  const endpointsCount = endpoints.length;
  arch += endpointsCount >= 4 ? 1.5 : endpointsCount >= 1 ? 0.75 : 0;
  arch = Math.max(0, arch - Math.min(4, contradictions.length * 1.5));
  const highContradictions = contradictions.filter((c) => c.level === 'high');
  const authConsistent = !authMentioned(analysis) || (/\b(auth|login|session|jwt|oauth|role)/i.test(archSec) && /\b(auth|login|session|jwt|public)/i.test(apiSec));
  arch += authConsistent ? 1 : 0;
  if (!authConsistent) issues.push({ level: 'warning', message: 'Authentication is not consistently described across features, backend and API.', fix: 'Add matching auth endpoints and backend checks.' });
  // Frontend/backend tech compatibility: React Native/Flutter with Express API is fine; skip hard incompatibility guesses.
  const langMix = /\b(react|vue|angular|next\.?js)\b/i.test(techSec) && /\bphp\b/i.test(techSec) && !/alternative|instead|vs\.?|trade/i.test(techSec);
  if (langMix) {
    issues.push({ level: 'info', message: 'Frontend and backend technologies are mixed in the primary recommendation. Check that the stack is one coherent choice.', fix: 'Separate the primary stack from alternatives.' });
  }
  arch = Math.max(0, Math.min(8, arch));
  addCheck('architecture', 'Architecture consistency & responsibility split', highContradictions.length ? 'fail' : contradictions.length ? 'warn' : arch >= 6 ? 'pass' : 'warn', `${archPresent}/3 architecture sections, ${endpointsCount} endpoints, ${contradictions.length} contradiction(s)`);

  // ---- 6. Database (8)
  let dbScore = 0;
  const dbWords = map.get('Database Design')?.words || 0;
  dbScore += dbWords >= 40 ? 1 : dbWords >= 15 ? 0.5 : 0;
  const dbTableCount = tables.length;
  dbScore += dbTableCount >= 3 ? 2.5 : dbTableCount === 2 ? 1.75 : dbTableCount === 1 ? 1 : 0;
  const mdTableRows = (dbSec.match(/^\|.*\|\s*$/gm) || []).length;
  if (dbTableCount < 2) {
    issues.push({ level: 'warning', message: dbTableCount === 0 ? 'No database tables could be identified in the database design.' : 'Only one database table could be identified.', fix: 'List each table with columns, types, keys and constraints (SQL or a clear table).' });
  }
  const typeHits = ['varchar', 'text', 'integer', 'bigint', 'uuid', 'timestamp', 'datetime', 'date', 'boolean', 'decimal', 'json', 'serial'].filter((ty) => new RegExp(`\\b${ty}\\b`, 'i').test(dbSec)).length;
  dbScore += typeHits >= 4 ? 1.5 : typeHits >= 2 ? 0.75 : 0;
  const keyHits = [/\bprimary key\b|\bPK\b/i, /\bforeign key\b|\bFK\b/i, /\bindex(?:es)?\b/i, /\bunique\b|\bnot null\b|\bconstraint/i].filter((re) => re.test(dbSec)).length;
  dbScore += (keyHits / 4) * 1.5;
  dbScore += /\brelationship|one[- ]to[- ]many|many[- ]to[- ]many|references\b/i.test(dbSec) ? 0.75 : 0;
  dbScore += /\bmigrat/i.test(text) && /\bbackup/i.test(text) ? 0.75 : /\bmigrat/i.test(text) || /\bbackup/i.test(text) ? 0.4 : 0;
  if (typeHits < 2 || keyHits < 2) {
    issues.push({ level: 'info', message: 'The database design needs clearer column data types, keys, constraints or index recommendations.', fix: 'Use More Detailed to expand the database blueprint.' });
  }
  dbScore = Math.max(0, Math.min(8, dbScore));
  addCheck('database', 'Database design completeness', dbScore >= 6 ? 'pass' : dbScore >= 4 ? 'warn' : 'fail', `${dbTableCount} tables, ${typeHits} data types, ${keyHits}/4 key/constraint topics, ${mdTableRows} table rows`);

  // ---- 7. API (8)
  let apiScore = 0;
  const epCount = endpoints.length;
  apiScore += epCount >= 6 ? 2.5 : epCount >= 4 ? 2 : epCount >= 2 ? 1 : 0;
  if (epCount < 3) {
    issues.push({ level: 'warning', message: epCount === 0 ? 'No API endpoints could be found in the API specification.' : `Only ${epCount} API endpoints were found.`, fix: 'List endpoints with method, path, auth, request, response, validation and errors.' });
  }
  const apiAuth = /\b(auth|login|public|admin|role)\b/i.test(apiSec);
  apiScore += apiAuth ? 1 : 0;
  const apiReqRes = /\brequest\b/i.test(apiSec) && /\bresponse\b/i.test(apiSec);
  apiScore += apiReqRes ? 1.5 : 0.5;
  const apiValidation = /\bvalidation\b|\brequired\b|\bschema\b/i.test(apiSec);
  apiScore += apiValidation ? 1 : 0;
  const apiErrors = /\b(400|401|403|404|409|422|500)\b/.test(apiSec) || /\berror response/i.test(apiSec);
  apiScore += apiErrors ? 1 : 0;
  const restOk = endpoints.filter((e) => /^\/api\b/.test(e.path) || /\//.test(e.path)).length >= Math.max(1, Math.floor(epCount * 0.7));
  apiScore += restOk && /\b(json)\b/i.test(apiSec) ? 1 : 0;
  if (!apiReqRes || !apiErrors) {
    issues.push({ level: 'info', message: 'API request/response shapes or error responses are not clearly specified.', fix: 'Add request/response examples and a consistent error format.' });
  }
  apiScore = Math.max(0, Math.min(8, apiScore));
  addCheck('api', 'API specification quality', apiScore >= 6 ? 'pass' : apiScore >= 4 ? 'warn' : 'fail', `${epCount} endpoints, auth ${apiAuth ? '✓' : '✗'}, request/response ${apiReqRes ? '✓' : '✗'}, errors ${apiErrors ? '✓' : '✗'}`);

  // ---- 8. Security (8)
  const secTopics = [
    ['input validation', /\bvalidat\w*/i],
    ['authentication', /\bauthenticat\w*/i],
    ['authorization', /\bauthori[sz]ation|access control|permission/i],
    ['password hashing', /bcrypt|argon2|scrypt|password hash|hashed password|hash\w* password/i],
    ['secrets / env vars', /secret|environment variable|\.env|api key/i],
    ['HTTPS', /\bhttps\b|tls\b/i],
    ['injection / XSS / CSRF', /sql injection|xss|csrf|sanitis|sanitiz|output encoding|parameteri[sz]ed/i],
    ['rate limiting', /rate[- ]limit/i],
    ['privacy / encryption', /encrypt\w*|privacy|gdpr|sensitive data/i],
  ];
  const needsAuth = authMentioned(analysis) || /\b(user|account|admin|role|login)\b/i.test(text);
  const secApplicable = secTopics.filter(([label]) => !( ['password hashing', 'authentication', 'authorization'].includes(label) && !needsAuth));
  const secHits = secApplicable.filter(([, re]) => re.test(secSec) || re.test(text)).length;
  let securityScore = (secHits / secApplicable.length) * 6;
  if (secSec.split(/\s+/).length < 25) {
    securityScore = Math.min(securityScore, 2.5);
    issues.push({ level: 'warning', message: 'The security plan is missing or very short.', fix: 'Add project-specific security controls.' });
  }
  const sensitiveOk = !needsAuth || collectsPassword(text) ? (/bcrypt|argon2|scrypt|hash/i.test(text) && /\b(session|jwt|token|cookie)\b/i.test(text) ? 1.5 : 0) : 1.5;
  if (sensitiveOk < 1.5) {
    issues.push({ level: 'warning', message: 'Login/user data is part of the project, but password hashing or session handling is not clearly covered.', fix: 'Specify password hashing and session or token handling.' });
  }
  securityScore += sensitiveOk;
  const plannedMark = /\b(planned|not (?:yet )?implemented|to be implemented|verify before release|not verified)\b/i.test(secSec);
  securityScore += plannedMark ? 0.5 : 0;
  if (!plannedMark) {
    issues.push({ level: 'info', message: 'The security plan does not say that controls are planned (not yet implemented).', fix: 'Mark security controls as planned until they are implemented and tested.' });
  }
  securityScore = Math.max(0, Math.min(8, securityScore));
  addCheck('security', 'Security coverage for sensitive workflows', securityScore >= 6 ? 'pass' : securityScore >= 4 ? 'warn' : 'fail', `${secHits}/${secApplicable.length} security topics covered${needsAuth ? ', auth flow ' + (sensitiveOk >= 1.5 ? 'covered' : 'weak') : ''}`);

  // ---- 9. Testing (6)
  const testTypes = [
    ['unit', /\bunit test/i], ['integration', /\bintegration test/i], ['API', /\bapi test|contract test/i],
    ['frontend/UI', /\b(frontend|ui|component) test/i], ['end-to-end', /\be2e\b|end[- ]to[- ]end/i],
    ['accessibility', /\baccessibility test|a11y/i], ['performance', /\bperformance test|load test/i], ['security', /\bsecurity test|penetration/i],
  ];
  const testHits = testTypes.filter(([, re]) => re.test(testSec) || re.test(text)).length;
  let testScore = (testHits / testTypes.length) * 4.5;
  const accepts = /\b(expected (?:behaviou?r|result)|acceptance criteria|pass(?:es)? when|test case)\b/i.test(testSec);
  testScore += accepts ? 1.5 : 0;
  if (testHits < 4) {
    issues.push({ level: 'warning', message: `The testing plan covers only ${testHits}/8 test types.`, fix: 'Add unit, integration, API, UI, end-to-end, accessibility, performance and security tests.' });
  }
  testScore = Math.max(0, Math.min(6, testScore));
  addCheck('testing', 'Testing strategy coverage', testScore >= 4.5 ? 'pass' : testScore >= 3 ? 'warn' : 'fail', `${testHits}/8 test types, acceptance criteria ${accepts ? '✓' : '✗'}`);

  // ---- 10. Roadmap (8)
  let road = 0;
  const stageCount = new Set((roadSec.match(/\bStage\s*(\d+)\b/gi) || []).map((s) => s.replace(/\D/g, ''))).size;
  road += stageCount >= 12 ? 3 : stageCount >= 8 ? 2 : stageCount >= 4 ? 1 : 0;
  const stageFields = [
    ['objective', /\bobjective\b/i], ['tasks', /\btasks?\b|\bstep/i], ['skills', /\bskills?\b/i],
    ['dependencies', /\bdependenc/i], ['deliverables', /\bdeliverables?\b/i], ['completion criteria', /completion criteria|definition of done/i],
    ['common mistakes', /common mistakes|pitfalls/i], ['testing requirements', /testing requirement|test requirement|testing\b/i],
  ];
  const stageFieldsHit = stageFields.filter(([, re]) => re.test(roadSec)).length;
  road += (stageFieldsHit / stageFields.length) * 2.5;
  const criticalPath = /critical path/i.test(roadSec);
  road += criticalPath ? 1 : 0;
  const effort = /\b\d+\s*(?:[–\-]|to)\s*\d+\s*(?:day|week|hour|month|sprint)/i.test(roadSec + ' ' + section('Cost and Complexity Estimate'));
  road += effort ? 1 : 0;
  const depsOrderOk = !(/API development/i.test(roadSec) && /backend foundation/i.test(roadSec)) || roadSec.search(/backend foundation|database design/i) < roadSec.search(/api development/i) + 2000;
  road += depsOrderOk ? 0.5 : 0;
  if (stageCount < 10 || stageFieldsHit < 5) {
    issues.push({ level: 'warning', message: `The roadmap has ${stageCount} stages and ${stageFieldsHit}/8 required stage fields.`, fix: 'Include all stages with objective, tasks, skills, dependencies, deliverables, completion criteria, common mistakes and testing.' });
  }
  if (!effort) issues.push({ level: 'info', message: 'No effort ranges were found. Estimates should be ranges with stated assumptions.', fix: 'Add effort ranges in weeks/days with the assumptions behind them.' });
  road = Math.max(0, Math.min(8, road));
  addCheck('roadmap', 'Roadmap stages & dependencies', road >= 6 ? 'pass' : road >= 4 ? 'warn' : 'fail', `${stageCount} stages, ${stageFieldsHit}/8 stage fields, critical path ${criticalPath ? '✓' : '✗'}, effort range ${effort ? '✓' : '✗'}`);

  // ---- 11. Readiness (8)
  let ready = 0;
  const checklist = readSec || section('Production Readiness Checklist');
  ready += (checklist.match(/^\s*[-*]\s*\[[ x]\]/gim) || []).length >= 5 || /\b(checklist|ready|verify)\b/i.test(checklist) && checklist.split(/\s+/).length > 30 ? 1.5 : 0.5;
  ready += /environment variable|\.env/i.test(text) ? 1 : 0;
  const dep = section('Deployment Architecture');
  const hostingHits = [/\bfrontend\b/i, /\bbackend\b/i, /\b(database|postgres|mysql|sqlite|mongodb|supabase|firebase|hosted)\b/i].filter((re) => re.test(dep)).length;
  ready += (hostingHits / 3) * 1.5;
  const opsTopics = [/\bmigrat/i, /\brollback|roll back\b/i, /\bmonitor/i, /\bbackup/i, /\blogging|logs\b/i];
  const opsHits = opsTopics.filter((re) => re.test(dep) || re.test(text)).length;
  ready += (opsHits / opsTopics.length) * 2;
  ready += /```[\s\S]*?```/.test(folderSec) ? 1 : 0;
  const accWords = map.get('Acceptance Criteria')?.words || 0;
  ready += accWords >= 20 ? 1 : accWords >= 10 ? 0.5 : 0;
  if (folderSec.split(/\s+/).length < 15) issues.push({ level: 'info', message: 'The folder structure is missing or too short.', fix: 'Add a folder tree in a code block with a short explanation.' });
  if (accWords < 20) issues.push({ level: 'info', message: 'Acceptance criteria are missing or too short.', fix: 'Add testable acceptance criteria for the main user journeys.' });
  if (opsHits < 3) issues.push({ level: 'info', message: 'Production operations are not fully covered (migrations, rollback, monitoring, backup, logging).', fix: 'Add these to the deployment plan.' });
  ready = Math.max(0, Math.min(8, ready));
  addCheck('readiness', 'Implementation & production readiness', ready >= 6 ? 'pass' : ready >= 4 ? 'warn' : 'fail', `Hosting areas ${hostingHits}/3, ops topics ${opsHits}/5, folder tree ${folderSec ? '✓' : '✗'}`);

  // ---- 12. Readability (8)
  let read = 0;
  const words = countWords(text);
  const avgSentence = filler.sentences.length ? filler.sentences.reduce((a, s) => a + s.split(/\s+/).length, 0) / filler.sentences.length : 0;
  read += avgSentence === 0 || avgSentence <= 32 ? 2 : avgSentence <= 40 ? 1.25 : 0.5;
  const tablesCount = (text.match(/^\|.*\|\s*$/gm) || []).length;
  const codeBlocks = (text.match(/^```/gm) || []).length / 2;
  const listItems = (text.match(/^\s*[-*]\s+/gm) || []).length;
  read += tablesCount >= 6 && codeBlocks >= 2 ? 2 : tablesCount >= 3 || codeBlocks >= 2 ? 1.25 : 0.5;
  const explain = level === 'advanced'
    ? /\btrade-?off/i.test(text) && /\bscalab/i.test(text)
    : /\bmeans\b|\bis a\b|\brefers to\b|\bfor example\b/i.test(text);
  read += explain ? 1.5 : 0.5;
  const maxSectionWords = Math.max(0, ...sections.map((s) => s.words));
  read += maxSectionWords <= 1200 ? 1 : 0.4;
  const fillerDensity = (filler.repeated.length * 2 + filler.fillerPhrases.length * 3) / Math.max(1, words / 100);
  read += fillerDensity <= 1 ? 1.5 : fillerDensity <= 2.5 ? 0.75 : 0;
  if (words < 900) issues.push({ level: 'warning', message: 'The blueprint is very short for a 34-section implementation plan.', fix: 'Use More Detailed to add concrete technical depth.' });
  read = Math.max(0, Math.min(8, read));
  addCheck('readability', 'Clarity and structure', read >= 6 ? 'pass' : read >= 4 ? 'warn' : 'fail', `${words} words, ${sections.length} headings, avg sentence ${Math.round(avgSentence)} words, ${tablesCount} table rows, ${Math.floor(codeBlocks)} code blocks`);

  // ---- Contradictions & consistency checks list
  addCheck('contradictions', 'No contradictory recommendations', highContradictions.length ? 'fail' : contradictions.length ? 'warn' : 'pass',
    contradictions.length ? contradictions.map((c) => c.message).join(' ') : 'No contradictions detected by the rule-based checks');
  addCheck('coverage', 'User-mentioned requirements covered', uniqueMissingReq.length ? 'fail' : 'pass', uniqueMissingReq.length ? `Not covered: ${uniqueMissingReq.join(', ')}` : 'All detected requirements appear in the blueprint');

  // ---- section-level scores
  const sectionScores = BLUEPRINT_SECTIONS.map((title) => {
    const sec = map.get(title);
    if (!sec) return { title, present: false, words: 0, score: 0, notes: 'Missing' };
    const w = sec.words;
    let sc = 1; // present
    sc += Math.min(2, w / 60);
    const relevant = /```|\||\d/.test(sec.content) || (analysis?.keywords || []).some((k) => sec.content.toLowerCase().includes(k.toLowerCase()));
    sc += relevant ? 1 : 0.25;
    sc += filler.fillerPhrases.some((re) => new RegExp(re.replace(/\\/g, '\\\\'), 'i').test(sec.content)) || filler.repeated.some((l) => sec.content.includes(l.slice(0, 40))) ? 0 : 1;
    return { title, present: true, words: w, score: Math.round((sc / 5) * 100), notes: w < 15 ? 'Thin content' : '' };
  });

  // ---- totals
  const rubric = [
    { id: 'relevance', score: round1(rel) },
    { id: 'completeness', score: round1(completenessScore) },
    { id: 'features', score: round1(feat) },
    { id: 'technology', score: round1(tech) },
    { id: 'architecture', score: round1(arch) },
    { id: 'database', score: round1(dbScore) },
    { id: 'api', score: round1(apiScore) },
    { id: 'security', score: round1(securityScore) },
    { id: 'testing', score: round1(testScore) },
    { id: 'roadmap', score: round1(road) },
    { id: 'readiness', score: round1(ready) },
    { id: 'readability', score: round1(read) },
  ].map((r) => ({ ...r, label: RUBRIC.find((x) => x.id === r.id).label, weight: SECTION_WEIGHTS[r.id] }));

  const rawScore = rubric.reduce((sum, r) => sum + r.score, 0);
  const total = Math.round(Math.max(0, Math.min(100, rawScore)));
  if (missingSections.length || contradictions.some((c) => c.level === 'high')) {
    // already penalised through buckets; keep total honest
  }

  for (const c of contradictions) {
    issues.push({ level: c.level === 'high' ? 'error' : 'warning', message: c.message, fix: c.fix });
  }
  for (const w of complexityWarnings) {
    // already added a summary issue; record exact sentence as info
    issues.push({ level: 'info', message: w });
  }

  if (total < 70) suggestions.push('Use "Improve" or "More Detailed" to fix the weak areas listed above.');
  if (missingSections.length) suggestions.push('Regenerate to get all 34 sections.');
  if (uniqueMissingReq.length) suggestions.push(`Add the missing requirements: ${uniqueMissingReq.join(', ')}.`);
  if (contradictions.length) suggestions.push('Resolve the contradictions listed above, then regenerate.');
  if (filler.repeated.length || filler.fillerPhrases.length) suggestions.push('Remove repeated lines and placeholder text.');
  if (thinSections.length) suggestions.push('Expand thin sections with concrete details for your project.');
  if (!suggestions.length) suggestions.push('No major rule-based issues found. Still review the technical choices and verify time-sensitive details (versions, prices, service availability) yourself.');

  const errorCount = issues.filter((i) => i.level === 'error').length;
  const warnCount = issues.filter((i) => i.level === 'warning').length;
  const confidence = missingSections.length > 0 ? 'low (the blueprint is incomplete, so checks cover less content)'
    : total >= 80 ? 'medium-high for structure and consistency (rule-based checks only; factual accuracy is not verified)'
      : 'medium for structure and consistency (rule-based checks only; factual accuracy is not verified)';

  return {
    score: total,
    evaluation: 'rule-based estimate',
    confidence,
    rubric,
    sectionScores,
    checks,
    issues,
    contradictions,
    missingSections,
    missingRequirements: uniqueMissingReq,
    unsupportedClaims: unsupported,
    suggestions,
    counts: { errors: errorCount, warnings: warnCount, sectionsFound: foundCount, sectionsTotal: BLUEPRINT_SECTIONS.length, words },
    summary: `Rule-based quality score ${total}/100 (${errorCount} errors, ${warnCount} warnings).`,
  };
}

function round1(n) { return Math.round(n * 10) / 10; }
function authMentioned(analysis) {
  return (analysis?.userMentions || []).some((m) => /login|roles|healthcare|multi-user/i.test(m.label))
    || ['healthcare', 'education', 'social', 'ecommerce', 'booking', 'inventory', 'finance', 'study_planner'].includes(analysis?.category);
}
function collectsPassword(text) {
  return /\b(password|login|sign ?up|register)\b/i.test(text);
}

/** Return true when a blueprint needs an automatic repair attempt. */
export function needsRepair(validation) {
  if (!validation) return false;
  const high = validation.contradictions.some((c) => c.level === 'high');
  return validation.missingSections.length > 0 || high || validation.score < 60;
}
