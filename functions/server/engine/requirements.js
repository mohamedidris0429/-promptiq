/**
 * Requirement Analysis Engine for Project Architect.
 *
 * Turns a short project idea into a structured analysis BEFORE the AI writes
 * the blueprint: category, purpose, users, workflows, functional and
 * non-functional requirements, platform, scale, complexity, constraints,
 * assumptions and missing information.
 *
 * This module is deterministic (rules only). It does not generate project
 * content and it never pretends an assumption is a user requirement: every
 * derived item is labelled as an assumption in the output.
 */

const CATEGORIES = [
  {
    id: 'todo', label: 'Task / To-Do Management',
    patterns: [/to-?do|task (?:app|manager|management|list|tracker)|checklist|habit tracker/i],
    purpose: 'Help people capture, organise and complete tasks.',
    users: ['Individual users', 'Small teams'],
    roles: ['User', 'Admin'],
    problems: ['Tasks are forgotten or scattered', 'No clear view of what to do next'],
    workflows: ['Create a task', 'Organise and prioritise tasks', 'Complete a task and review progress'],
    essential: ['Create tasks', 'Edit tasks', 'Delete tasks', 'Mark tasks complete', 'View task list'],
    recommended: ['Due dates and priorities', 'Categories or tags', 'Search and filter', 'Reminders'],
    advanced: ['User accounts and cloud sync', 'Productivity analytics', 'Sharing and collaboration'],
    future: ['Recurring tasks', 'Calendar integrations', 'AI suggestions'],
    mustCover: [
      { label: 'create task', pattern: /creat\w*\s+(a\s+)?task|add\w*\s+(a\s+)?task|new task/i },
      { label: 'edit task', pattern: /edit\w*\s+task|updat\w*\s+task/i },
      { label: 'delete task', pattern: /delet\w*\s+task|remov\w*\s+task/i },
      { label: 'complete task', pattern: /complet\w*\s+task|mark\w*\s+.*complet|status/i },
    ],
    complexity: 'Low',
    scale: 'Small (tens to a few thousand users)',
    nonFunctional: ['Fast page load', 'Simple and clear interface', 'Reliable data saving'],
  },
  {
    id: 'ecommerce', label: 'E-Commerce / Online Store',
    patterns: [/e-?commerce|online (?:store|shop)|shopping (?:cart|app|site|website)|marketplace|product catalog/i],
    purpose: 'Let customers browse products, place orders and pay online.',
    users: ['Customers', 'Store owner / admin'],
    roles: ['Customer', 'Admin'],
    problems: ['Manual ordering is slow', 'Products are hard to discover and buy online'],
    workflows: ['Browse products', 'Add to cart and checkout', 'Admin manages products and orders'],
    essential: ['Product catalog', 'Product details', 'Shopping cart', 'Checkout and orders', 'Admin product management'],
    recommended: ['User accounts', 'Order history', 'Search and category filters', 'Payment integration'],
    advanced: ['Reviews and ratings', 'Stock management', 'Discount coupons', 'Order tracking'],
    future: ['Recommendations', 'Multi-vendor support', 'Loyalty programme'],
    mustCover: [
      { label: 'product catalog', pattern: /product|catalog/i },
      { label: 'shopping cart', pattern: /cart/i },
      { label: 'order', pattern: /order/i },
      { label: 'payment', pattern: /payment|checkout/i },
    ],
    complexity: 'Medium to High',
    scale: 'Medium (thousands of users)',
    nonFunctional: ['Secure payments', 'Fast product search', 'Mobile-friendly pages'],
  },
  {
    id: 'education', label: 'Education / Student Management',
    patterns: [/student (?:management|information|portal|record)|school (?:management|system|app)|college (?:management|system|app)|attendance (?:system|app|management)|learning management|lms\b|exam (?:portal|system)|marks? management/i],
    purpose: 'Manage student records, attendance, courses and results in one system.',
    users: ['Students', 'Teachers / faculty', 'Administrator'],
    roles: ['Student', 'Teacher', 'Admin'],
    problems: ['Paper records are slow and easy to lose', 'Staff and students lack one reliable source of information'],
    workflows: ['Admin manages students and courses', 'Teacher records attendance and marks', 'Student views attendance, marks and notices'],
    essential: ['Student records', 'Course and class management', 'Attendance', 'Marks / results', 'User login with roles'],
    recommended: ['Timetable', 'Notices', 'Reports and export', 'Parent or guardian view'],
    advanced: ['Fee management', 'Online exams', 'Analytics dashboard'],
    future: ['Mobile app', 'Biometric or RFID attendance', 'AI performance insights'],
    mustCover: [
      { label: 'student records', pattern: /student/i },
      { label: 'attendance', pattern: /attendance/i },
      { label: 'marks or results', pattern: /marks|result|grade/i },
      { label: 'roles', pattern: /role|admin|teacher|faculty/i },
    ],
    complexity: 'Medium',
    scale: 'Medium (one institution, hundreds to thousands of users)',
    nonFunctional: ['Role-based access', 'Accurate and auditable records', 'Works on low-end devices'],
  },
  {
    id: 'study_planner', label: 'AI Study Planner',
    patterns: [/study (?:planner|plan|schedule|companion)|revision planner|exam prep|exam preparation|ai.{0,20}(?:study|learning)|study.{0,20}ai\b|flashcards?/i],
    purpose: 'Build a personal study plan from subjects, deadlines and available time, with AI help.',
    users: ['Students', 'Self-learners'],
    roles: ['Learner', 'Admin (content manager)'],
    problems: ['Students do not know what to study and when', 'Fixed timetables do not adapt to progress or exams'],
    workflows: ['Add subjects, topics and deadlines', 'Generate a study schedule', 'Track progress and adjust the plan'],
    essential: ['Subject and topic list', 'Deadline input', 'Generated study schedule', 'Mark topics done'],
    recommended: ['Progress tracking', 'Reminders', 'AI plan adjustments', 'Available study hours'],
    advanced: ['Practice questions and quizzes', 'Analytics on weak areas', 'Calendar sync'],
    future: ['Group study plans', 'Mobile app', 'Voice input'],
    mustCover: [
      { label: 'subjects or topics', pattern: /subject|topic/i },
      { label: 'schedule or plan', pattern: /schedule|plan/i },
      { label: 'progress', pattern: /progress|track/i },
      { label: 'AI planning', pattern: /ai\b|artificial intelligence|llm|model/i },
    ],
    complexity: 'Medium',
    scale: 'Small to medium (many individual students)',
    nonFunctional: ['Useful plan even when AI is slow', 'Clear handling of AI errors', 'Private study data'],
  },
  {
    id: 'portfolio', label: 'Portfolio / Personal Website',
    patterns: [/portfolio|personal (?:website|site|webpage)|resume (?:website|site)|about me (?:site|page)|developer (?:folio|website)/i],
    purpose: 'Present a person, their work, skills and contact details professionally.',
    users: ['Visitors: recruiters, clients, peers', 'Site owner'],
    roles: ['Visitor', 'Owner (content editor)'],
    problems: ['Work and skills are not presented in one credible place'],
    workflows: ['Visitor browses projects and skills', 'Visitor sends a contact message'],
    essential: ['Home / introduction', 'Projects section', 'About and skills', 'Contact'],
    recommended: ['Project detail pages', 'Responsive layout', 'SEO basics', 'Downloadable resume'],
    advanced: ['Blog', 'Admin editor for content', 'Contact form with spam protection'],
    future: ['Visitor analytics', 'Light and dark theme', 'Multi-language content'],
    mustCover: [
      { label: 'projects', pattern: /project/i },
      { label: 'about or skills', pattern: /about|skill/i },
      { label: 'contact', pattern: /contact/i },
    ],
    complexity: 'Low',
    scale: 'Small (public static site)',
    nonFunctional: ['Fast loading', 'Accessible on mobile', 'Search-engine friendly'],
  },
  {
    id: 'booking', label: 'Booking / Appointment System',
    patterns: [/booking|appointment|reservation|salon|clinic booking|ticket booking|schedule appointment/i],
    purpose: 'Let users reserve a slot and let staff manage availability.',
    users: ['Customers', 'Staff / owner'],
    roles: ['Customer', 'Staff', 'Admin'],
    problems: ['Phone-based booking is slow and double bookings happen'],
    workflows: ['Choose a service and time slot', 'Confirm booking', 'Staff manages schedule'],
    essential: ['Services list', 'Availability and slots', 'Create booking', 'Booking management'],
    recommended: ['User accounts', 'Email or SMS reminders', 'Cancel and reschedule', 'Admin dashboard'],
    advanced: ['Online payments', 'Multiple staff calendars', 'Waitlist'],
    future: ['Reviews', 'Google Calendar sync', 'Mobile app'],
    mustCover: [
      { label: 'availability or slots', pattern: /availab|slot|time/i },
      { label: 'booking', pattern: /book|appointment|reserv/i },
      { label: 'cancel/reschedule', pattern: /cancel|reschedul/i },
    ],
    complexity: 'Medium',
    scale: 'Small to medium',
    nonFunctional: ['No double bookings', 'Correct time-zone handling', 'Fast mobile experience'],
  },
  {
    id: 'finance', label: 'Finance / Billing / Expense',
    patterns: [/expense|budget|invoice|billing|accounting|finance|gst\b|money management/i],
    purpose: 'Track money, bills or stock accurately and produce reports.',
    users: ['Shop owner / individual', 'Accountant or staff'],
    roles: ['Owner', 'Staff'],
    problems: ['Manual billing and tracking causes errors and lost records'],
    workflows: ['Create invoice or expense', 'Track balances and stock', 'Generate reports'],
    essential: ['Create and list records', 'Amount calculations', 'Search records', 'Report or summary'],
    recommended: ['User login', 'Export to CSV/PDF', 'Categories', 'Backup'],
    advanced: ['Multi-user roles', 'Tax handling', 'Charts and analytics'],
    future: ['Bank sync', 'Mobile app', 'OCR bill scanning'],
    mustCover: [
      { label: 'records', pattern: /invoice|expense|bill|transaction/i },
      { label: 'report or summary', pattern: /report|summary|dashboard/i },
    ],
    complexity: 'Medium',
    scale: 'Small',
    nonFunctional: ['Exact money calculations', 'Reliable backups', 'Clear audit trail'],
  },
  {
    id: 'social', label: 'Social / Community / Chat',
    patterns: [/social (?:network|media|app)|chat app|messaging|forum|community (?:app|platform)|discussion/i],
    purpose: 'Let people connect, post and communicate.',
    users: ['End users', 'Moderator / admin'],
    roles: ['User', 'Moderator', 'Admin'],
    problems: ['Communication is scattered and hard to organise'],
    workflows: ['Create a profile', 'Post or message', 'Follow, react and reply'],
    essential: ['Profiles', 'Posts or messages', 'Follow / reply', 'Authentication'],
    recommended: ['Notifications', 'Real-time messaging', 'Search', 'Moderation tools'],
    advanced: ['Groups', 'Media uploads', 'Recommendations'],
    future: ['Voice and video', 'Mobile apps', 'Monetisation'],
    mustCover: [
      { label: 'profiles', pattern: /profile|user/i },
      { label: 'posts or messages', pattern: /post|message|chat/i },
      { label: 'authentication', pattern: /auth|login|sign/i },
    ],
    complexity: 'Medium to High',
    scale: 'Medium to large (depends on growth)',
    nonFunctional: ['Safe content handling', 'Realtime delivery where needed', 'Moderation and reporting'],
  },
  {
    id: 'healthcare', label: 'Healthcare / Medical Records',
    patterns: [/clinic|hospital|patient|health(?:care)? (?:app|system|portal)|medical|doctor appointment|pharmacy/i],
    purpose: 'Support patients and clinic staff with appointments, records and communication.',
    users: ['Patients', 'Doctors / staff', 'Administrator'],
    roles: ['Patient', 'Doctor', 'Admin'],
    problems: ['Patient records are hard to access and coordinate'],
    workflows: ['Patient books an appointment', 'Doctor views records and notes', 'Admin manages users and schedule'],
    essential: ['Appointments', 'Patient records', 'Role-based login', 'Doctor availability'],
    recommended: ['Prescriptions and history', 'Reminders', 'Audit logs', 'Reports'],
    advanced: ['Teleconsultation', 'Lab report uploads', 'Analytics'],
    future: ['Wearable integration', 'Multi-clinic network', 'AI triage assistant'],
    mustCover: [
      { label: 'patient', pattern: /patient/i },
      { label: 'appointment', pattern: /appointment|book/i },
      { label: 'records', pattern: /record|history|prescription/i },
    ],
    complexity: 'High (health data needs strong privacy and security)',
    scale: 'Small to medium (one clinic)',
    nonFunctional: ['Strict data privacy', 'Audit trail', 'High availability for critical workflows'],
  },
  {
    id: 'content', label: 'Content / Blog / CMS',
    patterns: [/blog|cms|content management|news (?:site|portal)|article/i],
    purpose: 'Publish and organise content for readers.',
    users: ['Readers', 'Authors / editors'],
    roles: ['Reader', 'Author', 'Admin'],
    problems: ['Publishing and updating content is hard without a system'],
    workflows: ['Author creates a post', 'Editor reviews and publishes', 'Reader browses and reads'],
    essential: ['Post create/edit/delete', 'Published post list', 'Single post view', 'Admin login'],
    recommended: ['Categories and tags', 'Search', 'Draft and publish state', 'Image uploads'],
    advanced: ['Comments', 'Multi-author roles', 'Scheduling'],
    future: ['Newsletter', 'Analytics', 'Multi-language'],
    mustCover: [
      { label: 'posts', pattern: /post|article/i },
      { label: 'publish state', pattern: /publish|draft/i },
      { label: 'admin or author', pattern: /admin|author|editor/i },
    ],
    complexity: 'Low to Medium',
    scale: 'Small to medium',
    nonFunctional: ['Fast reading experience', 'Clean SEO-friendly URLs', 'Safe content input'],
  },
  {
    id: 'inventory', label: 'Inventory / Stock Management',
    patterns: [/inventory|stock (?:management|tracking|system)|warehouse|gst invoice|grocery shop/i],
    purpose: 'Track products, stock levels, sales and bills.',
    users: ['Shop owner / staff', 'Warehouse staff'],
    roles: ['Owner', 'Staff'],
    problems: ['Stock counts and bills are tracked on paper and mistakes are common'],
    workflows: ['Add products and stock', 'Bill a sale and reduce stock', 'Review low-stock reports'],
    essential: ['Product records', 'Stock in/out', 'Billing', 'Low stock alerts list'],
    recommended: ['Login', 'Suppliers', 'Reports and export', 'Search'],
    advanced: ['Multi-branch', 'Barcode scanning', 'Analytics'],
    future: ['Mobile app', 'Supplier portal', 'Forecasting'],
    mustCover: [
      { label: 'stock', pattern: /stock|inventory/i },
      { label: 'billing', pattern: /bill|invoice|sale/i },
      { label: 'product', pattern: /product|item/i },
    ],
    complexity: 'Medium',
    scale: 'Small',
    nonFunctional: ['Accurate stock updates', 'Works offline where needed', 'Reliable backups'],
  },
  {
    id: 'generic', label: 'Custom Software Project',
    patterns: [],
    purpose: 'Solve a specific workflow problem with software.',
    users: ['End users', 'Administrator'],
    roles: ['User', 'Admin'],
    problems: ['The current manual process is slow or unreliable'],
    workflows: ['User performs the main task', 'User views results', 'Admin manages content and users'],
    essential: ['Core workflow screens', 'Data storage', 'Basic validation'],
    recommended: ['User accounts', 'Search and filtering', 'Error and empty states'],
    advanced: ['Roles and permissions', 'Reports and analytics'],
    future: ['Integrations', 'Mobile apps', 'Automation'],
    mustCover: [],
    complexity: 'Medium',
    scale: 'Not stated — plan for a small first release',
    nonFunctional: ['Clear interface', 'Data validation', 'Reliable storage'],
  },
];

// Feature keywords the user may mention in plain language.
const FEATURE_LEXICON = [
  { label: 'user login', pattern: /\b(login|log in|sign ?up|sign ?in|authentication|auth|register|registeration|registration)\b/i, synonym: /login|log in|sign ?up|sign ?in|auth|register/i },
  { label: 'task management', pattern: /\b(task management|manage tasks|tasks?)\b/i, synonym: /task/i },
  { label: 'reminders', pattern: /\b(reminders?|alerts?|notify|notifications?)\b/i, synonym: /\bremind(?:er|ers)?\b|notifications?\s+(?:for|about)\s+(?:tasks|deadlines)|(?:task|deadline)\s+(?:reminder|notification|alert)s?/i },
  { label: 'categories', pattern: /\b(categories|category|tags?|labels?)\b/i, synonym: /categor|tag|label/i },
  { label: 'productivity analytics', pattern: /\b(analytics|statistics|stats|reports?|insights|dashboard)\b/i, synonym: /analytic|statistic|report|insight|dashboard|chart/i },
  { label: 'AI features', pattern: /\b(ai|artificial intelligence|machine learning|smart suggestions?|ai-powered|ai powered|llm|gpt)\b/i, synonym: /\bai\b|artificial intelligence|machine learning|llm|smart|suggest/i },
  { label: 'payments', pattern: /\b(payment|pay online|checkout|stripe|razorpay|upi)\b/i, synonym: /payment|checkout|pay\b/i },
  { label: 'search', pattern: /\b(search|filter|sort)\b/i, synonym: /search|filter|sort/i },
  { label: 'booking', pattern: /\b(booking|appointment|reservation|slots?)\b/i, synonym: /book|appointment|reserv|slot/i },
  { label: 'attendance', pattern: /\b(attendance)\b/i, synonym: /attendance/i },
  { label: 'marks or results', pattern: /\b(marks|results?|grades?|exam)\b/i, synonym: /mark|result|grade|exam/i },
  { label: 'upload files', pattern: /\b(upload|files?|documents?|images?)\b/i, synonym: /upload|file|document|image/i },
  { label: 'voice input', pattern: /\b(voice|speech|microphone)\b/i, synonym: /voice|speech|microphone/i },
  { label: 'dark mode', pattern: /\b(dark mode|light mode|theme)\b/i, synonym: /dark mode|theme/i },
  { label: 'export and import', pattern: /\b(export|import|csv|pdf|backup)\b/i, synonym: /export|import|csv|pdf|backup/i },
  { label: 'offline support', pattern: /\b(offline|no internet)\b/i, synonym: /offline|sync/i },
  { label: 'multi-user roles', pattern: /\b(admin|roles?|permissions?|staff|teacher|owner|driver)\b/i, synonym: /role|admin|permission/i },
  { label: 'sharing and collaboration', pattern: /\b(share|sharing|collaborat\w*|multiplayer|team)\b/i, synonym: /shar|collaborat|team/i },
  { label: 'calendar', pattern: /\b(calendar|schedule|timetable|planner)\b/i, synonym: /calendar|schedul|timetable|plan/i },
  { label: 'progress tracking', pattern: /\b(progress|tracker|tracking|streak|habit)\b/i, synonym: /progress|track|streak/i },
  { label: 'reports', pattern: /\b(report|invoice|billing|gst)\b/i, synonym: /report|invoice|bill|gst/i },
];

const STOP_WORDS = new Set([
  'i', 'we', 'want', 'to', 'create', 'build', 'make', 'a', 'an', 'the', 'app', 'application',
  'website', 'web', 'site', 'with', 'and', 'for', 'of', 'my', 'our', 'need', 'please', 'like',
  'would', 'system', 'project', 'using', 'that', 'this', 'it', 'in', 'on', 'or', 'modern', 'simple',
]);

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function detectPlatform(text, constraints) {
  const src = `${text} ${constraints || ''}`.toLowerCase();
  const platforms = [];
  if (/\b(web|website|web app|website|browser|saas|responsive)\b/.test(src)) platforms.push('Web');
  if (/\b(android|ios|iphone|mobile app|flutter|react native|apk|play store|app store)\b/.test(src)) platforms.push('Mobile');
  if (/\b(desktop app|windows app|mac app|electron|linux app)\b/.test(src)) platforms.push('Desktop');
  return platforms;
}

function parseConstraints(text) {
  const constraints = [];
  const src = clean(text);
  if (!src) return constraints;
  const patterns = [
    [/\b(offline|no internet)\b/i, 'Must work offline'],
    [/\b\d+\s*(?:users|students|employees|customers|people)\b/i, 'Expected scale stated by user'],
    [/\b(enterprise|large scale|thousands|millions|high traffic)\b/i, 'High scale mentioned by user'],
    [/\b(budget|free|cheap|low[- ]cost|no budget)\b/i, 'Budget limit mentioned by user'],
    [/\b(\d+\s*(?:weeks?|months?|days?)|deadline|urgent|asap)\b/i, 'Time limit mentioned by user'],
    [/\b(team of \d+|solo|single developer|alone)\b/i, 'Team size mentioned by user'],
    [/\b(must use|using|built with|technology|tech stack)\b/i, 'Technology preference stated by user'],
    [/\b(multi[- ]?language|tamil|hindi|english|tanglish)\b/i, 'Language requirement stated by user'],
  ];
  for (const [re, label] of patterns) {
    if (re.test(src)) constraints.push(label);
  }
  return constraints;
}

function detectScale(text, constraints, category) {
  const src = `${text} ${constraints || ''}`.toLowerCase();
  if (/\b(thousands|millions|lakhs|crores|high traffic|large scale|enterprise)\b/.test(src)) {
    return 'Medium to large (thousands or more users — verify with real targets)';
  }
  if (/\b\d{3,}\s*(?:users|students|employees|customers|people)\b/.test(src)) {
    return 'Medium (hundreds to a few thousand users)';
  }
  return category?.scale || 'Small first release (assumption — confirm expected users)';
}

/** Analyze a project idea. Deterministic and transparent. */
export function analyzeIdea(input, constraintsText = '') {
  const text = clean(input);
  const constraintsInput = clean(constraintsText);
  const combined = `${text} ${constraintsInput}`.trim();

  let best = null;
  let bestScore = 0;
  for (const cat of CATEGORIES) {
    if (!cat.patterns.length) continue;
    const hits = cat.patterns.filter((re) => re.test(combined)).length;
    if (hits > bestScore) { best = cat; bestScore = hits; }
  }
  const category = best || CATEGORIES.find((c) => c.id === 'generic');

  const explicitPlatforms = detectPlatform(text, constraintsInput);
  const platform = explicitPlatforms.length ? explicitPlatforms : ['Not stated — recommend the simplest suitable platform and state the assumption'];

  const userMentions = [];
  for (const f of FEATURE_LEXICON) {
    if (f.pattern.test(combined)) userMentions.push({ label: f.label, synonym: f.synonym.source });
  }

  // Feature levels: user-mentioned items are confirmed; the rest are stated assumptions for this project category.
  const mentionedSynonym = (label) => {
    const item = FEATURE_LEXICON.find((f) => f.label === label);
    return item ? item.pattern.test(combined) : false;
  };
  const functionalRequirements = [];
  for (const name of category.essential) {
    functionalRequirements.push({ name, priority: 'Essential' });
  }
  for (const name of category.recommended) functionalRequirements.push({ name, priority: 'Recommended' });
  for (const name of category.advanced) functionalRequirements.push({ name, priority: 'Advanced' });
  for (const name of category.future) functionalRequirements.push({ name, priority: 'Future' });
  for (const m of userMentions) {
    if (!functionalRequirements.some((f) => f.name.toLowerCase().includes(m.label.toLowerCase()))) {
      functionalRequirements.unshift({ name: m.label, priority: 'User-requested' });
    }
  }

  const constraints = parseConstraints(constraintsInput);
  if (/\b(offline|no internet)\b/i.test(text)) constraints.push('Must work offline');
  if (/\b(must use|using|built with|tech stack)\b/i.test(text)) constraints.push('Technology preference stated in the idea');

  const assumedPlatform = explicitPlatforms.length === 0;
  const assumptions = [];
  assumptions.push(`Project category is treated as "${category.label}" because the idea matches this type of product.`);
  if (assumedPlatform) assumptions.push('Target platform is not stated. The blueprint recommends one and states why.');
  if (!/\b\d+\s*(?:users|students|employees|customers|people)|thousands|millions|high traffic|enterprise\b/i.test(combined)) {
    assumptions.push('Expected scale is not stated. The blueprint assumes a small first release and says what would change at larger scale.');
  }
  if (!/\b(budget|free|cheap|low[- ]cost|₹|\$|rupees|dollars?)\b/i.test(combined)) {
    assumptions.push('No budget is stated. The blueprint prefers free or low-cost options and marks prices as requiring verification.');
  }
  if (!/\b(login|sign ?up|authentication|admin|roles?)\b/i.test(combined) && ['todo', 'study_planner', 'portfolio'].includes(category.id)) {
    assumptions.push('No user accounts are requested. The blueprint treats authentication as optional unless the project needs personal data.');
  }
  for (const m of userMentions) {
    assumptions.push(`"${m.label}" is a requirement because you mentioned it.`);
  }
  if (constraintsInput) assumptions.push(`Your extra constraints were applied: "${constraintsInput.slice(0, 240)}".`);

  const missing = [];
  if (explicitPlatforms.length === 0) missing.push('Target platform (web, mobile, desktop)');
  if (!/\b\d+\s*(?:users|students|employees|customers|people)|thousands|millions|high traffic|enterprise\b/i.test(combined)) missing.push('Expected number of users');
  if (!/\b(budget|free|cheap|low[- ]cost|₹|\$|rupees|dollars?)\b/i.test(combined)) missing.push('Budget for hosting and services');
  if (!/\b(login|sign ?up|authentication|auth|accounts?)\b/i.test(combined) && !['portfolio'].includes(category.id)) missing.push('Whether user accounts are needed');
  if (!/\b(weeks?|months?|deadline|urgent|asap)\b/i.test(combined)) missing.push('Target timeline');
  if (category.id === 'generic') missing.push('The specific problem the software must solve');

  // Clarification is needed only when the idea is too vague to pick a sensible architecture.
  const words = text.split(/\s+/).filter(Boolean);
  const categoryKnown = category.id !== 'generic';
  const clarificationNeeded = !categoryKnown && words.length < 6 && !constraintsInput;
  const questions = clarificationNeeded
    ? [
      'What should the project do? For example: track tasks, sell products, manage students, or show your work.',
      'Who will use it? For example: students, a shop owner, a small team, or the public.',
      'Which platform is needed first: web, mobile, or desktop?',
    ]
    : [];

  const scale = detectScale(text, constraintsInput, category);
  const scaleIsSmall = /^Small/.test(scale);
  const complexity = category.complexity || 'Medium';

  const keywords = [];
  const addKeyword = (s) => { if (s && !keywords.includes(s)) keywords.push(s); };
  for (const m of userMentions) addKeyword(m.label);
  for (const k of category.essential.slice(0, 5)) addKeyword(k);

  const ideaTokens = words
    .map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));

  return {
    category: category.id,
    categoryLabel: category.label,
    purpose: category.purpose,
    targetUsers: category.users,
    userRoles: category.roles,
    problems: category.problems,
    workflows: category.workflows,
    functionalRequirements,
    nonFunctionalRequirements: category.nonFunctional,
    platform,
    platformStated: explicitPlatforms.length > 0,
    scale,
    scaleIsSmall,
    complexity,
    constraints,
    assumptions,
    missing,
    userMentions: userMentions.map((m) => ({ label: m.label, synonym: m.synonym })),
    mustCover: category.mustCover || [],
    keywords,
    ideaTokens: [...new Set(ideaTokens)].slice(0, 40),
    clarification: { needed: clarificationNeeded, questions },
    inputWordCount: words.length,
    constraintsInput,
  };
}
