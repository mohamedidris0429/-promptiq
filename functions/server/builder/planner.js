/**
 * Deterministic build planner. Turns the requirement analysis into an
 * approvable build plan. No AI call is made here; the AI generator receives
 * this plan and writes real project files.
 */

const APP_CATEGORIES = new Set(['todo', 'ecommerce', 'education', 'study_planner', 'booking', 'finance', 'social', 'healthcare', 'content', 'inventory', 'generic']);

function titleFromIdea(idea, analysis) {
  const clean = idea.replace(/^(i want to|i need to|create|build|make|develop|design)\s+(a|an|the)?\s*/i, '').trim();
  const words = clean.split(/\s+/).slice(0, 6).join(' ').replace(/[.!?]+$/, '');
  const base = words ? words.replace(/\b\w/g, (c) => c.toUpperCase()) : analysis.categoryLabel;
  return base.length >= 3 ? base.slice(0, 70) : analysis.categoryLabel;
}

function slugify(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'app';
}

export function buildPlan({ idea, constraints, analysis, targets = {}, level = 'beginner' }) {
  const category = analysis.category;
  const isPortfolio = category === 'portfolio';
  const mentionsWebOnly = /\b(website|portfolio|landing page|static site)\b/i.test(idea) && !/\b(app|android|mobile)\b/i.test(idea);
  const androidRequested = typeof targets.android === 'boolean' ? targets.android : (APP_CATEGORIES.has(category) && !mentionsWebOnly);
  const deployRequested = typeof targets.deploy === 'boolean' ? targets.deploy : false;
  const title = titleFromIdea(idea, analysis);
  const slug = slugify(title);

  const reqs = analysis.functionalRequirements || [];
  const pick = (priorities) => reqs.filter((r) => priorities.includes(r.priority)).map((r) => r.name);
  const essential = pick(['User-requested', 'Essential']);
  const recommended = pick(['Recommended']);
  const advanced = pick(['Advanced']);
  const future = pick(['Future']);

  const dbRequired = !isPortfolio;
  const authRequired = /\b(login|sign ?up|authentication|auth|admin|account|users?)\b/i.test(`${idea} ${constraints || ''}`) || ['ecommerce', 'education', 'healthcare', 'finance', 'booking', 'social', 'inventory'].includes(category);

  const stack = {
    frontend: isPortfolio || analysis.scaleIsSmall
      ? 'HTML5 + CSS3 + vanilla JavaScript (no build step, works on any static host)'
      : 'HTML5 + CSS3 + vanilla JavaScript for the first release (fast to generate, run and test without a heavy toolchain). Upgrade to React only when the UI grows.',
    backend: dbRequired
      ? 'Node.js 24 built-in HTTP server (zero dependencies). Express can replace it later when middleware is needed.'
      : 'No backend required. Static files only.',
    database: dbRequired
      ? 'SQLite through Node.js built-in node:sqlite (single file, real transactions, no install step). PostgreSQL when multiple servers are needed.'
      : 'Not required',
    testing: 'node:test (built into Node.js) — tests start the real app on a random port and check the main workflow and data persistence.',
    why: 'One language (JavaScript), no paid services, no build step and no native modules. The app runs with `node server.mjs` on this machine.',
  };

  const pages = isPortfolio
    ? ['Home / Hero', 'About', 'Projects', 'Contact']
    : [...new Set([...(category === 'ecommerce' ? ['Home / Product list', 'Product details', 'Cart / Checkout'] : []), ...(authRequired ? ['Login / Register'] : []), 'Main workspace', 'Settings / Profile'])];

  const plan = {
    title, slug, level: level === 'advanced' ? 'advanced' : 'beginner',
    summary: `${title} — ${analysis.purpose}`,
    problem: (analysis.problems || [])[0] || `Users need a simple, reliable way to handle ${analysis.purpose.toLowerCase()}.`,
    targetUsers: analysis.targetUsers || [],
    roles: analysis.userRoles || [],
    workflows: analysis.workflows || [],
    platform: analysis.platform || ['Web'],
    features: { essential, recommended, advanced, future },
    pages,
    backendRequired: dbRequired,
    databaseRequired: dbRequired,
    authRequired,
    uiStructure: dbRequired
      ? 'Header with app name and navigation → main workspace (list/form) → status, empty, loading and error messages → footer.'
      : 'Single page with header, hero, about, projects and contact sections, responsive and accessible.',
    stack,
    architecture: {
      type: dbRequired ? 'Single Node.js process: static frontend + JSON API + SQLite file database' : 'Static website (HTML, CSS, JS)',
      components: dbRequired ? ['Frontend pages', 'HTTP API', 'Business logic', 'SQLite database'] : ['Frontend pages'],
      dataFlow: dbRequired ? 'Browser → fetch /api/* → validation → SQLite → JSON response → UI update' : 'Browser loads static files; no server logic.',
      api: dbRequired ? ['GET /api/health', ...(category === 'todo' ? ['GET /api/todos', 'POST /api/todos', 'PATCH /api/todos/:id', 'DELETE /api/todos/:id'] : ['GET /api/items', 'POST /api/items', 'DELETE /api/items/:id']), ...(authRequired ? ['POST /api/auth/register', 'POST /api/auth/login'] : [])] : [],
    },
    security: [
      dbRequired && 'Validate every request body and query on the server.',
      dbRequired && 'Use parameterised SQL statements only.',
      authRequired && 'Hash passwords with scrypt (node:crypto) and use an HTTP-only session cookie.',
      'Escape all user text before inserting it into the page (no innerHTML for user data).',
      'Never commit real secrets. Use environment variables and .env.example.',
      'Do not expose stack traces or secrets in API error responses.',
    ].filter(Boolean),
    testingPlan: [
      'Server starts on a random port and GET / returns the HTML page.',
      category === 'todo' ? 'Create, list, update and delete a task through the real API.' : 'Main create → read workflow through the real API or page.',
      dbRequired && 'Reopen the database and confirm the record persisted.',
      'Validation errors return a clear 4xx response, not a crash.',
    ],
    deployment: {
      required: deployRequested,
      method: 'Static site or Node.js server. Frontend can go to Vercel/Netlify; for a Node + SQLite backend use a persistent server (Render, Railway, Fly.io) or a VPS with a mounted disk. Prices and limits are UNVERIFIED.',
      steps: [
        'npm test must pass locally.',
        'Set environment variables (PORT, DATABASE_PATH, SESSION_SECRET) in the host panel.',
        'Build command: none for this stack. Start command: node server.mjs',
        'Confirm /api/health returns 200 on the live URL.',
      ],
    },
    android: {
      requested: androidRequested,
      approach: 'Wrap the working web app with Capacitor only after the web app tests pass. Build the debug APK with the Android SDK and Gradle. Use a signed release build for the Play Store.',
      requirements: ['JDK 17+', 'Android SDK (platform + build-tools)', 'ANDROID_HOME set', 'Gradle wrapper', 'For emulator testing: adb and an AVD'],
      appId: `com.promptiq.${slug.replace(/-/g, '')}`,
      appName: title,
      version: '1.0.0',
    },
    assumptions: analysis.assumptions || [],
    missing: analysis.missing || [],
    optionalQuestions: analysis.clarification?.questions || [],
    constraints: analysis.constraints || [],
    ideaMentions: (analysis.userMentions || []).map((m) => m.label),
  };
  return plan;
}
