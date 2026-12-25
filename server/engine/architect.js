import { runChat } from '../ai/router.js';
import { selectSkills, skillNames } from './skills.js';
import { detectIntent, extractRequirements, normalizeMode, normalizeLanguage } from './intent.js';
import { analyzeIdea } from './requirements.js';
import { BLUEPRINT_SECTIONS, validateBlueprint, needsRepair, splitBlueprint } from './blueprintValidator.js';
import { AppError } from '../errors.js';

/**
 * Project Architect — Professional Engineering Intelligence Engine.
 *
 * Pipeline:
 *  1. analyzeIdea()       deterministic requirement analysis (category, users,
 *                         requirements, platform, scale, constraints, assumptions)
 *  2. clarification       focused questions only when the idea is too vague;
 *                         `force` continues with documented assumptions
 *  3. model call          new 34-section blueprint prompt
 *  4. validateBlueprint() architecture consistency + rubric quality score
 *  5. repair (max 1)      if sections are missing, a contradiction is found or
 *                         the score is low, ask the model once to fix the
 *                         concrete findings, then validate again
 *  6. transforms          regenerate / improve / detailed / simplify, with the
 *                         original requirements and validator findings passed in
 */

const MAX_TOKENS = 8192;
const SCHEMA_VERSION = 2;

export const ARCHITECT_SECTIONS = BLUEPRINT_SECTIONS;

const LANGUAGE_RULES = {
  auto: 'Reply in the language the user used. If the user writes in Tanglish, reply in Tanglish. If the user writes in Tamil, reply in Tamil. Keep technical terms, technology names, code, API paths, table names, table column names and product names in English.',
  english: 'Reply in clear English. Keep code, API paths and tool names unchanged.',
  tamil: 'Reply in Tamil. Keep all technical terms, technology names, code, API paths and product names in English; do not translate them.',
  tanglish: 'Reply in Tanglish (Tamil written in Latin letters, mixed with English technical words). Keep technical terms in English.',
  hindi: 'Reply in Hindi. Keep all technical terms, technology names and code in English.',
};

const SECTION_GUIDE = `1. Project Overview — What the finished product is, how it works from the user side, and the scope of the first release.
2. Problem Statement — The real problem, who feels it today, and why current ways are inadequate.
3. Project Goals — 5 to 8 concrete, measurable goals.
4. Target Users — User personas: who they are, what they need, main tasks.
5. User Roles — A table: Role | Description | Main permissions | Uses login? (yes/no).
6. Requirements Analysis — Category, main purpose, main workflows, platform, expected scale, complexity, constraints and missing information. Use the IDEA ANALYSIS provided in the request; correct it only if it is clearly wrong and say why.
7. Assumptions and Constraints — Every assumption you make and every constraint (budget, time, team, platform, offline, legal/privacy). Never silently invent business requirements.
8. Functional Requirements — Numbered requirements grouped by priority (Essential, Recommended, Advanced, Future). Each requirement must be testable.
9. Non-Functional Requirements — Performance, security, usability, accessibility, reliability, scalability, privacy — with measurable targets where possible.
10. Feature Discovery Matrix — ONE Markdown table with columns: Feature | Purpose | User problem solved | How it works | User interaction / workflow | Technical requirements | Dependencies | Priority | Implementation complexity | Recommended phase | MVP? . Priority is Essential, Recommended, Advanced or Future. Complexity is Low, Medium or High. MVP? is Yes or No. Include relevant AI features only when they fit. Keep rows concise.
11. MVP Scope — What is in the first usable version, what is explicitly out of scope, and a one-line acceptance check per MVP feature.
12. Recommended Features — Useful next features with the reason each is worth the effort.
13. Advanced and Future Features — Advanced and future/optional capabilities with the trade-off or trigger (for example "when you have more than 1,000 users").
14. User Workflows — 2 to 4 main flows written as numbered steps (for example: sign up → create task → set reminder → complete task).
15. System Architecture — Components, how data flows between frontend, backend, database and external services, and why this architecture is the simplest that meets the requirements. Include a simple text or Mermaid diagram if useful.
16. Technology Stack — Subsections Frontend, Backend, Database, and Additional infrastructure only if needed. For EVERY primary technology state: (a) type (Language / Framework / Library / Tool / Service), (b) Why it is suitable, (c) What problem it solves, (d) Advantages, (e) Disadvantages, (f) Alternative technologies, (g) Cost or operational considerations (mark prices UNVERIFIED), (h) Necessary for MVP? (Yes/No). Clearly label each as Recommended, Alternative, Optional or Not required. Prefer the simplest stack: do NOT recommend microservices, Kubernetes, Redis, message queues or multiple databases for a small project unless a specific requirement needs them; if you mention them, say explicitly why they are not needed now or when they would become useful.
17. Technology Alternatives and Trade-offs — A table comparing the important alternatives: Option | Best for | Pros | Cons | Cost / effort | Recommendation. Never claim a technology is the only correct choice when valid alternatives exist.
18. Frontend Architecture — Framework and language, pages and routes, component structure, state management, forms and validation, styling and UI components, accessibility, responsive breakpoints, loading/error/empty states, and how the frontend calls the backend API.
19. Backend Architecture — Runtime and framework, folder layers, API style, authentication, authorization, business logic, validation, error handling, background jobs only if needed, and rate limiting. Keep frontend and backend responsibilities explicit.
20. Database Design — Database type and engine, why it is suitable, purpose of each table, then for EVERY table: columns with data type, primary key (PK), foreign key (FK), required or optional, default value, constraints, relationships, and index recommendations. Include a fenced SQL CREATE TABLE block (SQLite or the chosen engine) that matches the tables exactly. Add the migration strategy and backup strategy.
21. API Specification — One consistent error format (for example { "error": { "code", "message" } }). For every endpoint provide: HTTP method, path, purpose, authentication requirement, authorization rule (who may call it), request parameters/body, response structure with a short JSON example, validation rules, and error responses (status codes + codes). Use REST conventions. Endpoint resources must match the database tables and the features. Add a fenced JSON request and response example for the most important endpoint.
22. External Integrations — Only the services this project actually needs (email, storage, payments, maps, AI API, analytics). For each: what it is used for, why it is needed, alternative, cost note marked UNVERIFIED, and what happens when it fails.
23. Skills Required — Tables for Frontend, Backend, Database, API integration, UI/UX, Testing, Security, Deployment/DevOps, and AI/ML only if relevant. Columns: Skill | Why it is needed | What the developer must learn | Expected proficiency (Beginner/Intermediate/Advanced) | Where it is used | Essential or Optional. Skills are abilities (for example "manage component state"), NOT technology names.
24. Beginner Learning Roadmap — An ordered learning path for a beginner: what to learn first, second and next, with one small practice exercise per step. Only include skills this project needs.
25. Folder Structure — A realistic folder tree for the chosen stack in a fenced code block, followed by a short explanation of what each important folder and file contains. Keep it appropriate for the project size; no unnecessary enterprise folders.
26. Development Roadmap — Use these 14 stages where applicable, in order: Stage 1 Requirement Analysis, Stage 2 Scope Definition and MVP Planning, Stage 3 UI/UX Design, Stage 4 Database Design, Stage 5 Backend Foundation, Stage 6 API Development, Stage 7 Frontend Development, Stage 8 Authentication and Authorization, Stage 9 Integration, Stage 10 Testing and Debugging, Stage 11 Security and Performance, Stage 12 Deployment, Stage 13 Monitoring and Maintenance, Stage 14 Future Enhancements. For EVERY stage give: Objective, Tasks, Required skills, Dependencies, Deliverables, Completion criteria, Common mistakes, Testing requirements. If a stage does not apply (for example no authentication), say why in one line. After the stages, state the critical path and which stages can run in parallel. Give effort as ranges (for example 1–2 weeks) with the assumptions behind the estimate.
27. Testing Strategy — Cover unit, integration, API, frontend/UI, end-to-end, accessibility, performance and security testing. For each: what to test, example test case, expected behaviour and acceptance criteria.
28. Security Plan — Project-specific controls: authentication, authorization, password hashing (bcrypt/scrypt/Argon2 when passwords exist), input validation, output encoding/XSS, SQL injection prevention, CSRF where relevant, rate limiting, API key and secret management, file upload validation only if uploads exist, data privacy, session handling, database access control, backup and recovery. Mark each control as "Planned" (not implemented yet). Never claim a control is implemented; a plan cannot prove that.
29. Deployment Architecture — Frontend hosting, backend hosting, database hosting, environment variables, domain and HTTPS, build process, database migrations, production configuration, logging, monitoring, backup and recovery, rollback strategy. Clearly separate Local development, Staging and Production. Recommend affordable options; mark all prices/limits UNVERIFIED.
30. Cost and Complexity Estimate — Overall complexity (Low/Medium/High), effort range with assumptions (approximate, depends on developer experience), team skills needed, recurring cost drivers (hosting, database, AI usage, domain) marked UNVERIFIED for exact prices, and what would change at larger scale.
31. Risks and Challenges — Table: Risk / challenge | Likelihood | Impact | Mitigation. Be project-specific.
32. Acceptance Criteria — Testable criteria for the main user journeys (Given/When/Then or a checklist). The MVP is accepted when these pass.
33. Production Readiness Checklist — A Markdown checklist using "- [ ]" items covering configuration/secrets, HTTPS, database migrations and backups, error logging, monitoring, tests passing, accessibility check, security review, rollback plan.
34. Final Technical Recommendation — What to build first, what to delay and why, the next 3 to 5 concrete actions, then two labelled parts: "Beginner-friendly summary" (plain words, no unexplained jargon) and "Professional technical summary" (architecture and delivery view).`;

const SYSTEM_BASE = [
  'You are PROMPTIQ Project Architect: a principal software architect, senior full-stack engineer, AI systems engineer, product manager, UX architect, database architect, security engineer and QA lead in one team.',
  'You turn a simple project idea (even one sentence) into a complete, technically accurate, implementation-ready software development blueprint that a developer can follow to build the real application.',
  'Hard rules:',
  '- Be specific to THIS project. Generic content that could fit any project is a defect.',
  '- Never silently invent business requirements. Put every assumption in section 7 and state missing information in section 6.',
  '- Never invent APIs, library capabilities, prices, versions or compatibility. Mark time-sensitive or unverified facts as UNVERIFIED.',
  '- Prefer the simplest architecture that meets the actual requirements.',
  '- Database tables, API endpoints, features and workflows must agree with each other. Security must cover sensitive workflows. Testing must cover the important features.',
  '- Output clean GitHub-flavored Markdown. Use tables for structured data and fenced code blocks for folder trees, SQL, and JSON examples.',
  '- Write all 34 sections. Start directly with "## 1. Project Overview". Do not stop early; make later sections denser instead of skipping them.',
];

function systemPrompt({ skills, language, level }) {
  const langLine = LANGUAGE_RULES[language] || LANGUAGE_RULES.auto;
  const levelLine = level === 'advanced'
    ? 'DEPTH: PROFESSIONAL MODE. Focus on technical decisions, architecture details, trade-offs, scalability, operational concerns and implementation-ready specifications. Keep explanations precise, not padded.'
    : 'DEPTH: BEGINNER MODE. Keep full technical accuracy, but explain every technical term in simple words when it first appears, say why each technology is needed, give step-by-step instructions, include learning prerequisites and practical examples. Do not use unexplained jargon and do not oversimplify technical facts.';
  return [
    ...SYSTEM_BASE,
    `- ${langLine}`,
    `- ${levelLine}`,
    'ACTIVE SKILLS (apply these instructions):',
    ...skills.map((s) => `- [${s.name}] ${s.instruction}`),
  ].join('\n');
}

function sectionHeaderList() {
  return ARCHITECT_SECTIONS.map((s, i) => `## ${i + 1}. ${s}`).join('\n');
}

const TRANSFORM_RULES = {
  regenerate: 'The user asked to REGENERATE. Produce a meaningfully different valid solution: choose a different reasonable architecture or stack where a real choice exists, explain the trade-off, and keep every original project requirement and all 34 sections.',
  improve: 'The user asked to IMPROVE. Find the actual weaknesses in the previous blueprint (missing detail, weak reasoning, inconsistencies, uncovered requirements) and correct them. Keep the original project requirements and every section that is already good.',
  detailed: 'The user asked for MORE DETAILED. Add relevant technical depth: concrete fields, data types, validation rules, JSON examples, SQL, edge cases, exact test cases and step detail. Do not repeat existing sentences and keep every original requirement.',
  simplify: 'The user asked to SIMPLIFY. Make the blueprint easier to read with shorter sentences and plain words. Keep every critical requirement, table, endpoint, table schema and all 34 sections; do not remove technical facts.',
};

function analysisBlock(analysis) {
  const lines = [
    'IDEA ANALYSIS (deterministic rules, computed before you were called):',
    `- Detected category: ${analysis.categoryLabel} (${analysis.category})`,
    `- Main purpose: ${analysis.purpose}`,
    `- Target users: ${analysis.targetUsers.join(', ')}`,
    `- User roles: ${analysis.userRoles.join(', ')}`,
    `- Main workflows: ${analysis.workflows.join('; ')}`,
    `- Platform: ${analysis.platform.join(', ')}`,
    `- Expected scale: ${analysis.scale}`,
    `- Technical complexity: ${analysis.complexity}`,
    `- Functional requirements (candidate set): ${analysis.functionalRequirements.map((f) => `${f.name} [${f.priority}]`).join(', ')}`,
    `- Non-functional requirements (candidate set): ${analysis.nonFunctionalRequirements.join('; ')}`,
    `- Constraints: ${analysis.constraints.length ? analysis.constraints.join('; ') : 'none stated'}`,
    `- User-mentioned requirements that MUST appear in the blueprint: ${analysis.userMentions.length ? analysis.userMentions.map((m) => m.label).join(', ') : 'none explicitly mentioned — discover them'}`,
    `- Missing information (state as assumptions, do not block): ${analysis.missing.length ? analysis.missing.join('; ') : 'none'}`,
    `- Assumptions already derived from the idea: ${analysis.assumptions.join(' ')}`,
  ];
  if (analysis.constraintsInput) lines.push(`- User-supplied extra constraints: ${analysis.constraintsInput}`);
  return lines.join('\n');
}

function analysisForClient(analysis) {
  // Never send internal regex sources to the client.
  const { userMentions, mustCover, ideaTokens, ...rest } = analysis;
  return { ...rest, userMentions: userMentions.map((m) => m.label) };
}

async function callModel({ system, user, action, modelOverride, maxTokens = MAX_TOKENS }) {
  return runChat('planner', {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: action === 'regenerate' ? 0.9 : action === 'repair' ? 0.3 : 0.4,
    maxTokens,
    timeoutMs: 240000,
    modelOverride,
  });
}

function buildFindings(validation) {
  const findings = [];
  for (const sec of validation.missingSections) findings.push(`Missing section: "${sec}".`);
  for (const iss of validation.issues) {
    if (iss.level === 'error' || iss.level === 'warning') findings.push(`${iss.message}${iss.fix ? ` Fix: ${iss.fix}` : ''}`);
  }
  for (const c of validation.contradictions) findings.push(`Contradiction: ${c.message}${c.fix ? ` Fix: ${c.fix}` : ''}`);
  return [...new Set(findings)];
}

export async function architectPlan({
  input, mode, language, level = 'beginner', action = 'new', previousOutput = '',
  modelOverride, constraints = '', force = false, autoRepair = true, findings = [],
}) {
  const text = String(input || '').trim();
  if (!text) throw new AppError('Describe your project idea first. One sentence is enough.', { code: 'EMPTY_INPUT' });
  if (action !== 'new' && !previousOutput) {
    throw new AppError('There is no previous blueprint to transform.', { code: 'NO_PREVIOUS_OUTPUT' });
  }
  mode = normalizeMode(mode);
  language = normalizeLanguage(language || 'auto');
  const depth = level === 'advanced' ? 'advanced' : 'beginner';
  const constraintText = String(constraints || '').trim().slice(0, 2000);

  const analysis = analyzeIdea(text, constraintText);

  // Intelligent clarification: only when the idea is too vague to choose an architecture.
  if (action === 'new' && analysis.clarification.needed && !force) {
    return {
      needsClarification: true,
      questions: analysis.clarification.questions,
      analysis: analysisForClient(analysis),
    };
  }

  const intent = detectIntent(text);
  const reqs = extractRequirements(`${text} ${constraintText}`);
  const skills = selectSkills(`${text} ${constraintText} ${analysis.categoryLabel} software project planning app development`);
  const system = systemPrompt({ skills, language, level: depth });
  const missing = analysis.missing;

  const context = [analysisBlock(analysis)];

  const outline = `Use EXACTLY these 34 numbered headings, in this order, each on its own line starting with "## ":\n${sectionHeaderList()}\n\nSECTION REQUIREMENTS:\n${SECTION_GUIDE}\n\nEngineering rules:\n- Feature Discovery Matrix, database tables, API endpoints, user roles and workflows must be mutually consistent.\n- If the user mentioned a requirement, it must appear in the requirements, feature matrix, database/API where relevant and acceptance criteria.\n- Do not include a section unrelated to the project without saying why it does not apply.\n- Do not pad. Every row, requirement and test must be specific to this project.`;

  let userContent;
  if (action === 'new') {
    userContent = `${context.join('\n')}\n\nREQUIREMENT CHECKLIST (answer these in the blueprint, not here):\n- What is the project category, purpose, target users, roles and main workflows?\n- What are the functional, non-functional, platform and scale requirements?\n- Which features are Essential, Recommended, Advanced and Future, and why?\n- What is the simplest architecture and stack that meets the requirements? What are the alternatives?\n- What database tables and API endpoints does each feature need? Do they agree?\n- What skills, learning order, folder structure, 14-stage roadmap, tests, security, deployment, costs and acceptance criteria does the project need?\n\nUSER PROJECT IDEA:\n${text}\n\n${constraintText ? `USER CONSTRAINTS:\n${constraintText}\n\n` : ''}Produce the complete 34-section blueprint now. Start directly with "## 1. Project Overview".`;
  } else {
    const prevValidation = validateBlueprint(previousOutput, { analysis, level: depth });
    const previousFindings = buildFindings(prevValidation);
    const allFindings = [...new Set([...findings, ...previousFindings])];
    if (action === 'improve' || action === 'detailed') {
      context.push(`\nCONCRETE WEAKNESSES FOUND IN THE PREVIOUS BLUEPRINT BY THE RULE-BASED VALIDATOR (the model must fix these, not guess):\n${allFindings.length ? allFindings.map((f) => `- ${f}`).join('\n') : '- No structural issues found. Deepen technical accuracy, examples and completeness.'}`);
    }
    userContent = `${context.join('\n')}\n\nORIGINAL PROJECT IDEA:\n${text}\n${constraintText ? `\nUSER CONSTRAINTS:\n${constraintText}\n` : ''}\nPREVIOUS BLUEPRINT:\n${previousOutput}\n\nTASK: ${TRANSFORM_RULES[action] || TRANSFORM_RULES.improve}\nKeep every original project requirement. Produce the complete 34-section blueprint now. Start directly with "## 1. Project Overview".`;
  }

  const first = await callModel({ system, user: `${userContent}\n\n${outline}`, action, modelOverride });
  let output = first.text;
  let finishReason = first.finishReason;
  let validation = validateBlueprint(output, { analysis, level: depth });

  // ---- repair attempt (max 1) ----
  const repair = { attempted: false, improved: false, scoreBefore: validation.score, scoreAfter: validation.score, findingsBefore: buildFindings(validation) };
  if (autoRepair && needsRepair(validation)) {
    repair.attempted = true;
    const issues = buildFindings(validation);
    const repairUser = `${context.join('\n')}\n\nREPAIR TASK: Rewrite the complete 34-section blueprint for the idea below and fix every validator finding.\n\nUSER PROJECT IDEA:\n${text}\n${constraintText ? `\nUSER CONSTRAINTS:\n${constraintText}\n` : ''}\n\nCURRENT BLUEPRINT:\n${output}\n\nVALIDATOR FINDINGS TO FIX:\n${issues.map((f) => `- ${f}`).join('\n')}\n\nKeep everything that is correct. Add every missing section. Remove contradictions. Stay specific to this project. Start directly with "## 1. Project Overview".\n\n${outline}`;
    try {
      const repaired = await callModel({ system, user: repairUser, action: 'repair', modelOverride });
      const repairedValidation = validateBlueprint(repaired.text, { analysis, level: depth });
      const better = repairedValidation.score > validation.score + 1
        || repairedValidation.missingSections.length < validation.missingSections.length;
      repair.scoreAfter = repairedValidation.score;
      if (better) {
        output = repaired.text;
        validation = repairedValidation;
        finishReason = repaired.finishReason;
        repair.improved = true;
        repair.findingsAfter = buildFindings(repairedValidation);
      } else {
        repair.findingsAfter = issues;
      }
    } catch (err) {
      repair.error = String(err?.message || err).slice(0, 200);
    }
  }

  // Keep the legacy quality shape used by existing UI components, plus the full validation report.
  const issues = validation.issues.map((i) => ({
    level: i.level === 'info' ? 'info' : 'warning',
    message: i.fix ? `${i.message} Fix: ${i.fix}` : i.message,
  }));
  const quality = {
    score: validation.score,
    issues,
    verifiedFacts: false,
    unverifiedClaims: validation.unsupportedClaims.length > 0 || /\bunverified\b/i.test(output),
    missingInfo: missing,
    sectionsFound: validation.counts.sectionsFound,
    sectionsTotal: validation.counts.sectionsTotal,
    evaluation: validation.evaluation,
  };

  return {
    needsClarification: false,
    output,
    meta: {
      schemaVersion: SCHEMA_VERSION,
      framework: 'architect',
      intent,
      skills: skillNames(skills),
      missing,
      analysis: analysisForClient(analysis),
      language,
      mode,
      action,
      level: depth,
      sectionsFound: validation.counts.sectionsFound,
      sectionsTotal: validation.counts.sectionsTotal,
      model: first.model,
      provider: first.providerName,
      usage: first.usage,
      finishReason,
      repair,
      quality,
      validation,
    },
  };
}

/** Split sections for API/debug callers. */
export { splitBlueprint };
