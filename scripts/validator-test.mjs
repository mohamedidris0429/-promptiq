/**
 * Requirement analysis + blueprint validator / quality scorer tests.
 * Pure deterministic tests. No server and no API key needed.
 * Usage: node scripts/validator-test.mjs
 */
import { analyzeIdea } from '../server/engine/requirements.js';
import { validateBlueprint, splitBlueprint, needsRepair, RUBRIC, BLUEPRINT_SECTIONS } from '../server/engine/blueprintValidator.js';

let pass = 0; let fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${extra ? ` — ${extra}` : ''}`); }
}

// ---------- Requirement analysis ----------
console.log('\n== Requirement analysis ==');
const todo = analyzeIdea('I want to build a modern To-Do application with user login, task management, reminders, categories, productivity analytics, and AI-powered task suggestions.');
check('To-Do category detected', todo.category === 'todo');
check('user-mentioned requirements extracted', ['user login', 'task management', 'reminders', 'categories', 'productivity analytics', 'AI features'].every((l) => todo.userMentions.some((m) => m.label === l)), JSON.stringify(todo.userMentions.map((m) => m.label)));
check('assumptions are explicit, not silent', todo.assumptions.length >= 3);
check('missing information listed', todo.missing.length >= 3);
check('no clarification when the category is clear', todo.clarification.needed === false);
check('functional requirements have priority levels', todo.functionalRequirements.some((f) => f.priority === 'Essential') && todo.functionalRequirements.some((f) => f.priority === 'Future'));
check('platform is marked not stated when absent', todo.platformStated === false && /not stated/i.test(todo.platform[0]));

const shortTodo = analyzeIdea('I want to create a To-Do App.');
check('one-sentence To-Do idea is accepted without clarification', shortTodo.category === 'todo' && shortTodo.clarification.needed === false);
const vague = analyzeIdea('build an app');
check('vague idea asks focused clarification questions', vague.category === 'generic' && vague.clarification.needed === true && vague.clarification.questions.length === 3);
const specified = analyzeIdea('build an app', 'Web app for 500 students, 6 weeks, team of 2, must use React and Supabase, free hosting only');
check('constraints prevent unnecessary clarification', specified.clarification.needed === false);
check('platform parsed from constraints', specified.platform.includes('Web'));
check('scale parsed from constraints', /medium/i.test(specified.scale));
check('constraints captured', specified.constraints.some((c) => /budget/i.test(c)) && specified.constraints.some((c) => /time/i.test(c)) && specified.constraints.some((c) => /team/i.test(c)));
check('student management category detected', analyzeIdea('Student Management System with attendance and marks').category === 'education');
check('e-commerce category detected', analyzeIdea('Build an E-Commerce Application with cart and payment').category === 'ecommerce');
check('AI study planner category detected', analyzeIdea('AI-powered Study Planner for exam preparation').category === 'study_planner');
check('portfolio category detected', analyzeIdea('Create a Personal Portfolio Website').category === 'portfolio');

// ---------- Synthetic good blueprint ----------
const GOOD = `## 1. Project Overview
A modern To-Do application that helps individuals create, organise and complete tasks. It shows today's tasks, reminders and progress, and it works on web browsers. The first release is a small web app for a single user with optional sign-in for sync.

## 2. Problem Statement
People forget tasks and keep notes in many places. They need one simple place to plan tasks, set reminders and see progress.

## 3. Project Goals
- Let a user create and complete a task in under 10 seconds.
- Show upcoming reminders for the next 7 days.
- Give a clear completion summary per week.

## 4. Target Users
Individuals who manage daily work, and small teams who share simple lists. Each user needs a fast list, reminders and a quick progress view.

## 5. User Roles
| Role | Description | Main permissions | Uses login? |
|---|---|---|---|
| User | Person who owns tasks | Create, edit, delete and complete own tasks | Yes |
| Admin | Manages the system | View users, manage categories | Yes |

## 6. Requirements Analysis
Category: Task / To-Do Management. Purpose: capture and finish tasks. Main workflows: create a task, set a reminder, complete a task. Platform: Web. Expected scale: small (hundreds of users). Complexity: Low. Constraint: low cost. Missing information: exact user count; assumed small.

## 7. Assumptions and Constraints
- Assumption: the first release is a web app for individual users.
- Assumption: no team sharing in the first release.
- Constraint: free or low-cost hosting; exact prices are UNVERIFIED.

## 8. Functional Requirements
Essential:
FR-1 User login: user can register and log in with email and password.
FR-2 Task management: user can create, edit, delete and mark tasks complete.
FR-3 Reminders: user can set a reminder time for a task.
Recommended:
FR-4 Categories: user can put a task in a category.
FR-5 Productivity analytics: user can view completed tasks per week.
Advanced:
FR-6 AI suggestions: the app suggests a daily task order from open tasks.
Future:
FR-7 Shared lists with other users.

## 9. Non-Functional Requirements
- Page load under 2 seconds on a normal 4G connection.
- Input validation on every form; error messages are clear.
- Loading states, empty states and error states for every list screen.
- Accessibility: keyboard navigation, labels and WCAG AA contrast.
- Edge cases: empty title, very long text, past reminder date.

## 10. Feature Discovery Matrix
| Feature | Purpose | User problem solved | How it works | User interaction / workflow | Technical requirements | Dependencies | Priority | Implementation complexity | Recommended phase | MVP? |
|---|---|---|---|---|---|---|---|---|---|---|
| User login | Identify the user | Data should stay private | Email and password login with hashed password | Register, then log in | POST /api/users/register, POST /api/users/login | users table | Essential | Low | Stage 8 | Yes |
| Create task | Capture work | Forgetting tasks | Saves a task row | Fill the task form and save | POST /api/tasks | tasks table | Essential | Low | Stage 6 | Yes |
| Edit task | Fix task details | Wrong information | Updates a task row | Open task, edit, save | PATCH /api/tasks/:id | Create task | Essential | Low | Stage 6 | Yes |
| Delete task | Remove unwanted work | Clutter | Deletes a task row | Press delete and confirm | DELETE /api/tasks/:id | Create task | Essential | Low | Stage 6 | Yes |
| Complete task | Track progress | No sense of progress | Sets completed status | Tick the checkbox | PATCH /api/tasks/:id | tasks table | Essential | Low | Stage 6 | Yes |
| Reminders | Remember deadlines | Missed deadlines | Stores remind_at and sends a notification | Pick a date and time | tasks.remind_at, scheduler | tasks table | Recommended | Medium | Stage 6 | No |
| Categories | Group tasks | Hard to find tasks | Task belongs to a category | Choose a category | categories table | tasks table | Recommended | Low | Stage 4 | No |
| Productivity analytics | Show progress | No overview | Counts completed tasks per week | Open analytics page | GET /api/analytics/summary | tasks table | Recommended | Medium | Stage 6 | No |
| AI suggestions | Suggest next tasks | Hard to prioritise | Sends open tasks to an AI API and shows an order | Press "Suggest" | GET /api/ai/suggestions | AI provider key | Advanced | High | Stage 14 | No |

## 11. MVP Scope
In scope: user login, task management, reminders. Out of scope: sharing, AI suggestions. Acceptance check: a user can register, create a task, see a reminder and complete the task.

## 12. Recommended Features
Categories and productivity analytics are recommended because they make the task list easier to use every day and show progress.

## 13. Advanced and Future Features
AI task suggestions are advanced and useful when the user has many tasks. Shared lists and mobile apps are future features.

## 14. User Workflows
1. Register → log in → see the empty state → create the first task → set a reminder → mark the task complete → see analytics.
2. Open the task list → filter by category → edit a task → delete a task.

## 15. System Architecture
The browser app (React) calls the REST API (Express) over HTTPS. The API validates input, applies authentication and reads or writes the SQLite database. A small scheduler sends reminders. This is the simplest architecture that meets the requirements.

## 16. Technology Stack
### Frontend
React with TypeScript (Framework and Language). Why it is suitable: component-based UI fits task lists and forms. Advantages: large ecosystem, typed props. Disadvantages: build setup. Alternative: Vue. Cost: free, open source. Necessary for MVP: Yes.
### Backend
Node.js with Express (Runtime and Framework). Why it is suitable: simple REST API in the same language as the frontend. Advantages: minimal and well documented. Disadvantages: structure is manual. Alternative: FastAPI. Cost: free. Necessary for MVP: Yes.
### Database
SQLite (Database engine). Why it is suitable: zero setup for a small first release. Advantages: file-based, easy backup. Disadvantages: one server only. Alternative: PostgreSQL. Cost: free. Necessary for MVP: Yes.
### Not required
Kubernetes, microservices, Redis and message queues are not needed for this small app; they add cost and complexity without a requirement.

## 17. Technology Alternatives and Trade-offs
| Option | Best for | Pros | Cons | Cost / effort | Recommendation |
|---|---|---|---|---|---|
| SQLite vs PostgreSQL | Small single-server app vs growth | SQLite is simple; PostgreSQL scales | SQLite limits concurrency | Low vs medium | SQLite now, PostgreSQL later |
| React vs Vue | This project | React ecosystem is large | Slightly more concepts | Low | React (Alternative: Vue) |

## 18. Frontend Architecture
Pages: Login, Task list, Categories, Analytics. Components: TaskForm, TaskItem, TaskList, ReminderPicker, EmptyState, ErrorState, LoadingSkeleton. State: React state with a small context. Forms validate required title and valid date. Styling: Tailwind CSS. Accessibility: labels, focus rings, keyboard actions. Responsive breakpoints: mobile 1 column, desktop 2 columns. The frontend calls the backend API with fetch; errors show a retry message; loading states use a spinner; empty states explain the next action.

## 19. Backend Architecture
Express routes in /routes, business logic in /services, SQL in /db. Authentication uses JWT in an httpOnly cookie; authorization checks that a task belongs to the logged-in user. Every request body is validated before use. Errors use one JSON format. Rate limiting protects login. Background jobs: a small scheduler for reminders.

## 20. Database Design
SQLite stores users, tasks and categories. Purpose: users own tasks; tasks have a category; reminders are stored on tasks.
\`\`\`sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE categories (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  name VARCHAR(80) NOT NULL
);
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  category_id INTEGER REFERENCES categories(id),
  title VARCHAR(200) NOT NULL,
  notes TEXT,
  due_date DATE,
  remind_at DATETIME,
  completed BOOLEAN NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_tasks_user ON tasks(user_id);
CREATE INDEX idx_tasks_due ON tasks(due_date);
\`\`\`
Relationships: one user has many tasks (one-to-many); one category has many tasks. Constraints: NOT NULL, UNIQUE email, foreign keys enforced. Migrations are versioned SQL files. Backups copy the database daily.

## 21. API Specification
Error format: { "error": { "code": "BAD_REQUEST", "message": "Title is required" } }.
| Method | Endpoint | Purpose | Auth | Request | Response | Validation | Errors |
|---|---|---|---|---|---|---|---|
| POST | /api/users/register | Create account | Public | email, password | user | email format, password min 8 | 400, 409 |
| POST | /api/users/login | Log in | Public | email, password | session cookie | required fields | 400, 401 |
| GET | /api/tasks | List own tasks | Required | page, category | task list | page number | 401, 500 |
| POST | /api/tasks | Create task | Required | title, due_date, remind_at, category_id | task | title required | 400, 401 |
| PATCH | /api/tasks/:id | Edit or complete task | Required | title, completed | task | owner check | 400, 401, 403, 404 |
| DELETE | /api/tasks/:id | Delete task | Required | none | 204 | owner check | 401, 403, 404 |
| GET | /api/categories | List categories | Required | none | category list | none | 401 |
| POST | /api/categories | Create category | Required | name | category | name required | 400, 401 |
| GET | /api/analytics/summary | Weekly completion counts | Required | week | summary | week format | 401 |
| GET | /api/ai/suggestions | AI task order | Required | none | ordered task ids | rate limit | 401, 502 |
Example request: { "title": "Buy milk", "remind_at": "2026-01-05T09:00:00Z" }
Example response: { "id": 12, "title": "Buy milk", "completed": false }

## 22. External Integrations
Email or push for reminders (optional; UNVERIFIED which free tier fits). AI provider API for task suggestions, only in the advanced phase. When the AI API fails, the app shows the plain task list.

## 23. Skills Required
| Skill | Why it is needed | What the developer must learn | Expected proficiency | Where it is used | Essential or Optional |
|---|---|---|---|---|---|
| Building reusable components | Repeatable UI forms | Props, state, lists | Beginner | Frontend pages | Essential |
| REST API design | Connect client and server | Routes, status codes, validation | Beginner | Backend | Essential |
| Relational data modelling | Store tasks and users | Tables, keys, relationships | Beginner | Database | Essential |
| Writing automated tests | Prevent regressions | Unit and API tests | Beginner | Testing | Essential |

## 24. Beginner Learning Roadmap
1. HTML, CSS and JavaScript basics — practice: build a static task list.
2. React components and forms — practice: add and remove tasks in the browser.
3. Express REST API — practice: GET and POST /api/tasks.
4. SQL and SQLite — practice: create users and tasks tables.
5. Authentication with hashed passwords — practice: register and log in.
6. Testing and deployment — practice: deploy the app and run API tests.

## 25. Folder Structure
\`\`\`
todo-app/
  frontend/src/{pages,components,lib}   React pages, components and API client
  backend/src/routes/                   Express route handlers
  backend/src/services/                 Business logic
  backend/src/db/                       Schema, migrations, queries
  backend/tests/                        API and unit tests
\`\`\`
Each folder contains one clear responsibility; no extra layers are added for a small app.

## 26. Development Roadmap
### Stage 1 — Requirement Analysis
- **Objective:** Confirm scope and users.
- **Tasks:** 1. Review requirements. 2. List assumptions.
- **Required skills:** Requirements analysis.
- **Dependencies:** None.
- **Deliverables:** Requirements list.
- **Completion criteria:** Scope approved.
- **Common mistakes:** Adding features without a reason.
- **Testing requirements:** Review checklist.

### Stage 2 — Scope Definition and MVP Planning
- **Objective:** Freeze the MVP list. **Tasks:** Split MVP and later features. **Required skills:** Prioritisation. **Dependencies:** Stage 1. **Deliverables:** MVP scope. **Completion criteria:** MVP list agreed. **Common mistakes:** Too many MVP features. **Testing requirements:** Walk through MVP flows.

### Stage 3 — UI/UX Design
- **Objective:** Design screens. **Tasks:** Wireframes for login, list and form. **Required skills:** UI/UX basics. **Dependencies:** Stage 2. **Deliverables:** Wireframes. **Completion criteria:** All MVP screens covered. **Common mistakes:** Ignoring mobile layout. **Testing requirements:** Review flows with a user.

### Stage 4 — Database Design
- **Objective:** Create the schema. **Tasks:** Write SQL for users, tasks, categories. **Required skills:** SQL. **Dependencies:** Stage 2. **Deliverables:** Migration files. **Completion criteria:** Tables and indexes created. **Common mistakes:** Missing foreign keys. **Testing requirements:** Insert and query sample rows.

### Stage 5 — Backend Foundation
- **Objective:** Set up the server. **Tasks:** Create Express app, error format. **Required skills:** Node.js. **Dependencies:** Stage 4. **Deliverables:** Running server. **Completion criteria:** Health endpoint works. **Common mistakes:** Secrets in code. **Testing requirements:** Health check test.

### Stage 6 — API Development
- **Objective:** Build task APIs. **Tasks:** Implement task endpoints. **Required skills:** REST APIs. **Dependencies:** Stage 5. **Deliverables:** Working API. **Completion criteria:** CRUD tests pass. **Common mistakes:** Missing validation. **Testing requirements:** API tests for 201, 400, 403.

### Stage 7 — Frontend Development
- **Objective:** Build screens. **Tasks:** Build task list, form and states. **Required skills:** React. **Dependencies:** Stage 6. **Deliverables:** Working pages. **Completion criteria:** Tasks can be managed in the browser. **Common mistakes:** No loading states. **Testing requirements:** UI tests for empty and error states.

### Stage 8 — Authentication and Authorization
- **Objective:** Add secure login. **Tasks:** Register, login, JWT cookie, owner checks. **Required skills:** Auth basics. **Dependencies:** Stage 6. **Deliverables:** Auth endpoints and guard. **Completion criteria:** Unauthorized access returns 401 or 403. **Common mistakes:** Plain text passwords. **Testing requirements:** Auth API tests.

### Stage 9 — Integration
- **Objective:** Connect frontend and backend. **Tasks:** Wire API client and error handling. **Required skills:** API integration. **Dependencies:** Stages 7 and 8. **Deliverables:** End-to-end flow. **Completion criteria:** Full user journey works. **Common mistakes:** Ignoring API errors. **Testing requirements:** End-to-end test.

### Stage 10 — Testing and Debugging
- **Objective:** Verify quality. **Tasks:** Run unit, integration, API, UI and end-to-end tests. **Required skills:** Testing. **Dependencies:** Stage 9. **Deliverables:** Test report. **Completion criteria:** All critical tests pass. **Common mistakes:** Only happy-path tests. **Testing requirements:** Full test suite.

### Stage 11 — Security and Performance
- **Objective:** Harden the app. **Tasks:** Rate limiting, headers, query performance. **Required skills:** Security basics. **Dependencies:** Stage 10. **Deliverables:** Security checklist. **Completion criteria:** Security tests pass. **Common mistakes:** Skipping dependency updates. **Testing requirements:** Security and performance tests.

### Stage 12 — Deployment
- **Objective:** Go live. **Tasks:** Configure env vars, build and deploy. **Required skills:** Deployment. **Dependencies:** Stage 11. **Deliverables:** Live app. **Completion criteria:** App works over HTTPS. **Common mistakes:** Missing production env vars. **Testing requirements:** Smoke test on production.

### Stage 13 — Monitoring and Maintenance
- **Objective:** Keep it healthy. **Tasks:** Logs, uptime check, backups. **Required skills:** Operations. **Dependencies:** Stage 12. **Deliverables:** Monitoring dashboard. **Completion criteria:** Alerts and restore test pass. **Common mistakes:** No backup restore test. **Testing requirements:** Restore drill.

### Stage 14 — Future Enhancements
- **Objective:** Plan next features. **Tasks:** Evaluate categories, analytics and AI suggestions. **Required skills:** Product thinking. **Dependencies:** Stage 13. **Deliverables:** Backlog. **Completion criteria:** Prioritised list. **Common mistakes:** Starting everything at once. **Testing requirements:** N/A.

Critical path: Stages 1 → 2 → 4 → 5 → 6 → 8 → 9 → 10 → 12. Stages 3 and 7 can run in parallel with backend work. Effort range: 3–5 weeks for one developer (assumption: 4 hours per day, no prior codebase).

## 27. Testing Strategy
- Unit tests: task validation. Expected behaviour: empty title returns an error.
- Integration tests: task queries against a test database. Pass when rows are saved and read.
- API tests: POST /api/tasks returns 201 with a title and 400 without one.
- Frontend/UI tests: form shows a validation message; empty state appears with no tasks.
- End-to-end tests: register → login → create task → complete task. Acceptance criteria: the journey completes without errors.
- Accessibility tests: all controls reachable by keyboard and labelled.
- Performance tests: list 500 tasks in under one second.
- Security tests: another user cannot read or delete a task (403).

## 28. Security Plan
All controls are Planned (not implemented yet). Passwords are hashed with bcrypt. Sessions use a JWT in an httpOnly cookie. Authorization checks task ownership on every task route. Input validation runs on every request. Queries use parameterised statements to prevent SQL injection. Output is encoded to prevent XSS; CSRF protection is applied to state-changing routes. Login is rate limited. Secrets and API keys are stored in environment variables, never in the repository. HTTPS is required in production. Backups are encrypted.

## 29. Deployment Architecture
Local development uses Node.js and SQLite. Staging and production use a small cloud server behind HTTPS. Frontend: static build served by the backend or a static host. Backend: Node.js server. Database: SQLite file on a persistent disk (migration path to PostgreSQL when needed). Environment variables: PORT, DATABASE_PATH, JWT_SECRET, AI_API_KEY. Build: npm run build. Database migrations run before start. Logging: request logs without secrets. Monitoring: uptime check and error alert. Backup: daily copy to storage; rollback: redeploy the previous build and restore the last backup. Prices are UNVERIFIED.

## 30. Cost and Complexity Estimate
Complexity: Low to Medium. Effort range: 3–5 weeks for one developer with beginner-intermediate skills (estimate is approximate and depends on experience). Recurring cost drivers: hosting, domain and optional AI usage; exact prices are UNVERIFIED. At 10,000 users, move from SQLite to PostgreSQL and add caching.

## 31. Risks and Challenges
| Risk / challenge | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Scope creep from extra features | High | Medium | Keep MVP scope frozen |
| Reminder delivery fails | Medium | Medium | Retry and show reminder in the app |

## 32. Acceptance Criteria
- Given a new user, when they register with a valid email and password, then a session is created.
- Given a logged-in user, when they create a task, then it appears in the list.
- Given a task, when the user marks it complete, then progress analytics update.
- Given another user's task, when a user tries to edit it, then the API returns 403.

## 33. Production Readiness Checklist
- [ ] Secrets stored in environment variables
- [ ] HTTPS enabled
- [ ] Database migrations run
- [ ] Backups scheduled and restore tested
- [ ] Error logging enabled without secrets
- [ ] Monitoring and alerts enabled
- [ ] All automated tests pass
- [ ] Accessibility check completed
- [ ] Security review completed
- [ ] Rollback plan documented and tested

## 34. Final Technical Recommendation
Build the MVP first: user login, task management and reminders. Delay categories, analytics and AI suggestions until the MVP is stable. Next actions: (1) create the database tables, (2) build the task API with tests, (3) build the task list UI, (4) add login, (5) deploy to staging.

**Beginner-friendly summary:** A task app stores each task in a database. React means the part you see in the browser. Express means the server that saves tasks. SQLite is a small database file.

**Professional technical summary:** A three-tier web app: React + TypeScript SPA, Express REST API with JWT session cookies and validation, SQLite relational store with foreign keys and indexes. Deploy as one Node service with HTTPS, daily backups and a clean migration path to PostgreSQL.
`;

console.log('\n== Blueprint validator ==');
check('rubric weights sum to 100', RUBRIC.reduce((a, r) => a + r.weight, 0) === 100);
check('34 sections defined', BLUEPRINT_SECTIONS.length === 34);
const sections = splitBlueprint(GOOD);
check('blueprint splits into 34 sections', sections.filter((s) => s.canonical).length === 34, `found ${sections.filter((s) => s.canonical).length}`);

const good = validateBlueprint(GOOD, { analysis: todo, level: 'beginner' });
check('good blueprint gets a high score (>=80)', good.score >= 80, `score ${good.score}`);
check('no missing sections', good.missingSections.length === 0, good.missingSections.join(', '));
check('no contradictions in good blueprint', good.contradictions.length === 0, JSON.stringify(good.contradictions));
check('no missing requirements in good blueprint', good.missingRequirements.length === 0, good.missingRequirements.join(', '));
check('section-level scores for all 34 sections', good.sectionScores.length === 34);
check('12 rubric rows present', good.rubric.length === 12);
check('evaluation labelled as rule-based estimate', good.evaluation === 'rule-based estimate');
check('score is deterministic', validateBlueprint(GOOD, { analysis: todo, level: 'beginner' }).score === good.score);
check('no repair needed for the good blueprint', needsRepair(good) === false);

// Missing sections
const partial = validateBlueprint('## 1. Project Overview\nThis app manages tasks. ' + 'word '.repeat(60), { analysis: todo, level: 'beginner' });
check('missing sections are detected and score drops', partial.missingSections.length === 33 && partial.score < 40, `score ${partial.score}, missing ${partial.missingSections.length}`);
check('incomplete blueprint triggers repair', needsRepair(partial) === true);

// Filler and placeholder
const filler = validateBlueprint(GOOD.replace('Build the MVP first', 'TODO: lorem ipsum placeholder build the MVP first\nTODO: lorem ipsum placeholder build the MVP first'), { analysis: todo, level: 'beginner' });
const fillerIssues = filler.issues.map((i) => i.message).join(' ');
check('placeholder/filler text is penalised', /placeholder|filler/i.test(fillerIssues) && filler.score < good.score, filler.score + ' vs ' + good.score);

// Contradictions
const noBackend = validateBlueprint(GOOD + '\n\nThis project has no backend and no database.\n', { analysis: todo, level: 'beginner' });
check('"no backend" with API/tables is flagged as a contradiction', noBackend.contradictions.some((c) => /no backend/i.test(c.message)));
check('high-severity contradiction triggers repair', needsRepair(noBackend) === true);
const plainPw = validateBlueprint(GOOD.replace('Passwords are hashed with bcrypt.', 'Passwords are stored in plain text for simplicity.'), { analysis: todo, level: 'beginner' });
check('plain-text password recommendation is flagged', plainPw.contradictions.some((c) => /plain text/i.test(c.message)), JSON.stringify(plainPw.contradictions.map((c) => c.message)));

// Complex stack misuse for a small project
const overEngineered = validateBlueprint(GOOD.replace('Kubernetes, microservices, Redis and message queues are not needed for this small app; they add cost and complexity without a requirement.', 'We recommend Kubernetes and microservices with Redis to deploy this To-Do app.'), { analysis: todo, level: 'beginner' });
check('over-engineered stack for a small project is flagged', overEngineered.issues.some((i) => /complex technology/i.test(i.message)) && overEngineered.rubric.find((r) => r.id === 'technology').score < good.rubric.find((r) => r.id === 'technology').score, JSON.stringify(overEngineered.issues.map((i) => i.message)).slice(0, 200));

// Missing user requirement: remove reminders from blueprint text entirely
const noReminders = GOOD.replace(/reminders?/gi, 'notes').replace(/ReminderPicker/g, 'NotePicker').replace(/remind_at/g, 'note_at');
const missingReq = validateBlueprint(noReminders, { analysis: todo, level: 'beginner' });
check('user-mentioned requirements missing from the blueprint are reported', missingReq.missingRequirements.includes('reminders'), JSON.stringify(missingReq.missingRequirements));

// API / database mismatch
// Only the API endpoint resources change; the database still defines users, tasks and categories.
const mismatch = GOOD.replace(/\/api\/tasks/g, '/api/orders');
const mismatchRes = validateBlueprint(mismatch, { analysis: todo, level: 'beginner' });
check('API endpoints that do not match database tables are flagged', mismatchRes.contradictions.some((c) => /do not clearly match/i.test(c.message)), JSON.stringify(mismatchRes.contradictions.map((c) => c.message)));

// Unsupported claims
const claims = validateBlueprint(GOOD.replace('All controls are Planned (not implemented yet).', 'All security controls are fully implemented and the app is 100% secure.'), { analysis: todo, level: 'beginner' });
check('unsupported security claims are reported', claims.unsupportedClaims.length > 0, JSON.stringify(claims.unsupportedClaims));

// Cross-check: database/API checks in rubric are meaningful
check('database and API rubric scores reflect content', good.rubric.find((r) => r.id === 'database').score >= 6 && good.rubric.find((r) => r.id === 'api').score >= 6, JSON.stringify(good.rubric.map((r) => `${r.id}:${r.score}`)));
check('good blueprint has suggestions (always gives review guidance)', good.suggestions.length > 0);

console.log(`\nValidator tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
