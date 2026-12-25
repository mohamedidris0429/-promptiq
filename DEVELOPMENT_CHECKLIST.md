# PROMPTIQ Development Checklist

Legend: [x] done and checked · [~] built, NOT fully verified (see notes) · [ ] not done

- [x] Environment inspection (Node 24.21, npm, Python, Bun; no AI keys in environment; npm registry reachable)
- [x] Architecture and folder structure
- [x] Frontend foundation (React 19 + TypeScript + Tailwind 4 + Vite)
- [x] Dashboard (input, mic button, image button, language, mode, recent activity, quick access, stats)
- [x] Navigation and all 11 pages (no empty pages)
- [x] Prompt generation engine (intent, requirements, missing info, skills, AI call, quality validation)
- [x] Automatic skill activation (21 skills with triggers + instructions)
- [x] AI model router and provider integration (chat, vision, STT, TTS tasks)
- [x] API Settings page (add/edit/test/activate/delete, encrypted keys, masked display)
- [x] Voice assistant UI and state machine (IDLE→LISTENING→TRANSCRIBING→EDITING→THINKING→SPEAKING→COMPLETED)
- [x] Real microphone capture: MediaRecorder + Web Audio VAD + silence auto-stop (verified in Chromium with a live mic stream)
- [x] Speech-to-text via server `/audio/transcriptions` (verified against mock provider; real provider NOT VERIFIED — no key)
- [x] Browser speech recognition fallback (implemented; NOT VERIFIED with real speech audio)
- [x] Editable transcription (verified in UI)
- [x] Text-to-speech: server `/audio/speech` + browser `speechSynthesis` fallback (mock returned non-audio bytes so real server playback NOT VERIFIED; browser voice NOT VERIFIED by ear)
- [x] Continuous conversation mode (implemented; NOT VERIFIED end-to-end with real speech)
- [x] Image analysis engine (JPG/PNG/WEBP signature check; Output A + Output B; verified with mock vision model)
- [x] Project planner (19 sections) and App Development Planner (Stage A/B/C, beginner/advanced) — verified with mock model
- [x] Research assistant — verified with mock model
- [x] Backend (Express 5, helmet CSP, JSON limits, central error handler, rate limiting)
- [x] Database (SQLite via node:sqlite): settings, providers, prompts, prompt_versions
- [x] Prompt history, saved prompts, versions, search, delete, persistence across restart
- [x] Security: encrypted API keys, masked display, backend-only AI calls, no key logging, input/file validation, safe error messages, generic error responses
- [x] Functional testing: 50/50 API checks pass (`scripts/smoke-test.mjs`), real browser UI check across all pages, mobile 375px overflow check
- [x] Bug fixing: PORT env override, rate-limit import, connection-test error shape, skill triggers, Badge props
- [x] Deployment preparation (build, start scripts, .env.example, README, .gitignore)
- [x] Final verification: production build passes, server serves built app at http://127.0.0.1:8787

## Premium upgrade (v1.1)

- [x] Premium minimal UI redesign: warm off-white / white / charcoal / warm grey / beige / olive palette. Old blue-heavy tokens remapped; no blue in computed styles on all 12 pages at 1280 px.
- [x] Typography: serif display headings + sans body text; light editorial Markdown styles.
- [x] Restyled sidebar, mobile drawer, dashboard, composer, cards, buttons, inputs, badges, toasts, alerts, result panel, voice waveform and empty states.
- [x] Existing features preserved: all 11 pages plus the new Project Architect page; all buttons, voice, image, settings and database operations unchanged in behaviour.
- [x] Project Architect engine (`server/engine/architect.js`): 28-section blueprint prompt with feature discovery table, per-area stack comparison, 5-field skills tables, 11-stage roadmap, folder structure, API table, DB schema, testing, security, deployment, complexity, challenges, final recommendation (beginner + technical).
- [x] New route `POST /api/ai/architect/plan`, stored in history under module `architect`; supports regenerate / improve / detailed / simplify; one-sentence ideas accepted with stated assumptions.
- [x] Output length truncation detection (`finish_reason = length`) and missing-section detection reported as quality warnings.
- [x] `scripts/architect-check.mjs`: 34/34 checks pass (prompt content, validation, persistence, transforms, short idea, truncation warning, other modules intact).
- [x] `scripts/smoke-test.mjs`: 52/52 API checks pass against a fresh server (no regressions).
- [x] Browser check (Chromium): 12 pages load with headings, 0 blue computed colours, no horizontal overflow at 1280 px and 375 px, mobile drawer works. Project Architect UI flow with the exact To-Do sample was run against the mock provider: 28 sections and tables rendered, action buttons present.
- [x] Cleanup after testing: test provider and test history removed, mock stopped, app running at http://127.0.0.1:8787.

## Professional engineering intelligence upgrade (v1.2)

- [x] Requirement analysis engine (`server/engine/requirements.js`): category detection (11 project types + generic), purpose, target users, roles, workflows, functional/non-functional requirements, platform, scale, complexity, constraints, assumptions, missing info, user-mentioned requirements.
- [x] Intelligent clarification: vague idea (e.g. "build an app") returns 3 focused questions and makes no model call; `force=true` / "Continue with assumptions" continues with documented assumptions. Clear one-sentence ideas (e.g. "I want to create a To-Do App.") never block.
- [x] Optional constraints field (platform, users, budget, timeline, team, must-use tech) parsed and passed to the model as real requirements.
- [x] 34-section blueprint prompt: feature discovery matrix (11 fields), per-technology why/problem/advantages/disadvantages/alternative/cost/MVP, simplicity guard against microservices/Kubernetes/Redis for small projects, SQL schema with keys/types/indexes, API table with auth/authorization/request/response/validation/errors + JSON example, skills tables + beginner learning order, 14-stage roadmap with 8 fields + critical path + parallel work + effort ranges, 8 test types, security controls marked Planned, deployment/ops, costs, risks, acceptance criteria, production readiness checklist, final recommendation (beginner + technical).
- [x] Architecture consistency validator & quality evaluator (`server/engine/blueprintValidator.js`): 12-criterion rubric (weights sum 100), 34 section-level scores, deterministic checks, contradictions (no backend vs API/DB, plain-text passwords, API/DB mismatch, missing auth), missing user requirements, filler/placeholder, complex-stack misuse, unsupported claims. Labelled "rule-based estimate", not model grading.
- [x] Automatic repair: missing sections, high contradiction or score < 60 triggers one extra model call with the concrete findings; repaired answer kept only when score improves. `autoRepair:false` disables it. Reported in `meta.repair`.
- [x] Transforms (Regenerate / Improve / More Detailed / Simplify) preserve original requirements, pass validator findings for Improve/More Detailed, store the previous output as a version under the same prompt id, and keep one history record.
- [x] Project Architect UI redesign: dedicated page with depth mode, optional constraints, real elapsed-time progress panel (honest about single-request phases), clarification card with "Continue with assumptions", collapsible 34-section view, section navigation chips, section filter, expand/collapse all, copy section, copy blueprint, Edit, Export Markdown, Save, Read Aloud, transforms, requirement-analysis panel, quality/validation report with rubric bars, checks, contradictions, missing items, suggestions and section scores.
- [x] Browser check (Chromium, mock provider): clarification flow, force continuation, To-Do sample (34 sections, score 80/100, 2 tables, 2 code blocks), collapse/expand (34→0→34 bodies), filter (1 matching section), Save (Saved, history #3), Improve (versions 2, same prompt id), 375 px layout with no page overflow (nav strip scrolls inside its card).
- [x] Automated tests: `scripts/validator-test.mjs` 41/41 pass; `scripts/architect-check.mjs` 50/50 pass; `scripts/smoke-test.mjs` 52/52 pass (no regressions); production build passes.
- [x] Test data cleaned after testing: no providers, no history, mock stopped, server running on http://127.0.0.1:8787.

## Autonomous AI Project Builder (v1.3)

- [x] One-line idea intelligence: reuses the requirement analysis engine; accepts vague input, short input, spelling mistakes and mixed language; documents assumptions; asks optional questions but never blocks a one-line idea.
- [x] Automatic product plan (features by level, roles, workflows, pages, stack, architecture + API list, security, testing plan, deployment plan, Android plan) shown for approval before any code is written.
- [x] Persistent job engine (`builder_jobs`, `builder_steps`, `builder_files`, `builder_logs`, `builder_bugs`, `builder_artifacts`) with 12 real workflow stages (Idea → Requirements → Plan → Architecture → Frontend → Backend → Database → Testing → Debugging → Android → Deployment → Delivery).
- [x] AI code generation: model returns strict JSON project files; server validates paths (no absolute paths, no `..`, no `.env`, extension allowlist), file count/size limits; writes real files into `data/projects/job-<id>`.
- [x] Real command execution only (server-defined allowlist): `node --check`, `node --test`, npm install/test/build, tar, optional Capacitor/Gradle, optional Vercel CLI. Child processes get a minimal environment with no PROMPTIQ API keys or tokens.
- [x] Automatic self-debugging: failing tests or structural deficits (no HTML, no backend, no database, no tests) are sent with real error output to up to 2 AI repair attempts; each attempt is recorded in the bug report (description, root cause, component, files modified, fix, verifying test, status fixed/unresolved). Tests are never weakened or deleted by the server.
- [x] Android stage: real toolchain detection (Java, javac, ANDROID_HOME, adb); attempts a real Capacitor + Gradle debug build only when ready, otherwise BLOCKED with the missing items listed. No APK is claimed without a real file and APK download returns 404 when none exists.
- [x] Deployment stage: skipped when not requested; when requested, needs VERCEL_TOKEN on the server; verifies the live URL with an HTTP check; otherwise BLOCKED with manual steps.
- [x] Delivery center: real final status (COMPLETE / PARTIAL / FAILED) with reasons, tests result and commands, website/deployment section, Android section, source archive download (`.tar.gz`), APK download only if a real APK exists, file viewer, bug report, logs.
- [x] Job controls: approve, pause (kills the running command, step returns to pending), resume, cancel (keeps files), retry unfinished stages, delete (removes job folder, archive and artifacts inside the projects folder only). Server restart pauses interrupted jobs so they can be resumed.
- [x] New UI page `/builder` (AI Project Builder) in nav and dashboard; warm palette; capability strip; plan review; workflow list; delivery center; file viewer; logs; build history; mobile 375 px without page overflow; browser test with mock provider: plan created, 12/12 stages resolved, test failure fixed by repair, PARTIAL status with honest Android blocked reason, archive link present, no APK link, file content visible, zero console errors.
- [x] Automated tests: `scripts/builder-test.mjs` 54/54 pass (mock provider, real generated app + real node test run + real repair loop + real archive + pause/resume/cancel + retry rules + security guards).
- [x] Cleanup review: unused imports and dead code removed; retry moved into one `retryJob` function (a job cancelled before any stage returns to plan approval); pause is one flag checked before stages and inside commands; cancel on a paused job works directly; flags are cleared on every terminal state.
- [x] Regression: smoke 52/52, architect-check 50/50, validator 41/41, production build passes.
- [x] Test data cleaned: no builder jobs, no providers, no leftover project folders or archives; mock provider stopped; live server on http://127.0.0.1:8787.

## NOT VERIFIED (backend/credentials/hardware missing)

- Real-provider Project Architect validation (To-Do, Student Management, E-Commerce, AI Study Planner, Portfolio): BLOCKED — no API key or provider is configured on this machine. No real blueprint has been generated or graded yet.
- Real AI code generation for the AI Project Builder: BLOCKED — no real model/provider is configured. Only the mock provider pipeline was tested. Real model JSON format reliability and generated app quality are NOT VERIFIED.
- Real Android APK build (Capacitor + Gradle): BLOCKED — no Android SDK / ANDROID_HOME / adb on this machine. The capability-gated Capacitor/Gradle branch exists in code but has never been run here, so it is NOT VERIFIED.
- Real Production Deployment: BLOCKED — no deployment token (VERCEL_TOKEN etc.) in the environment. The Vercel deploy branch and live URL check are NOT VERIFIED. Generated projects with a SQLite file need a host with a persistent disk; serverless hosts are not suitable for production data.
- App Bundle (AAB) and release signing: NOT IMPLEMENTED — only a debug APK path exists when the Android toolchain is present.

- Real To-Do App blueprint quality from a real AI model: no API key in the environment. The engine, prompt and UI flow were verified only with the canned mock provider, so output completeness, technical correctness and readability of a real model's answer are NOT VERIFIED.
- Real prompt generation, research, image and planner output quality from a real provider.

- Real AI provider quality (OpenAI, Groq, OpenRouter...) — no API key in the environment. Only an OpenAI-compatible mock was tested.
- Real speech accuracy for Tamil, English and Tanglish — no real STT model or human speech test.
- Real TTS audio playback from a real provider; Tamil voice quality.
- Real vision accuracy on real photos with a real vision model.
- Firefox and Safari browser behaviour (tested in Chromium only).
