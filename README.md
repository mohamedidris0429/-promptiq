# PROMPTIQ

PROMPTIQ is an AI prompt studio. You can build, test, and manage prompts in one place. It works on the web and as an Android app.

## What It Does

- Write and refine prompts with a studio interface.
- Run prompts against AI models and see the results.
- Save and organize prompts in a library.
- Build full projects from a plain description.
- Analyze images with AI.
- Use voice to interact with the assistant.
- Plan and architect projects step by step.
- Install and manage plugins to extend features.
- Research topics with AI help.

## Main Features

### Prompt Studio
- Write prompts with a rich editor.
- Add custom slash commands for quick actions.
- Create and manage agents for different tasks.
- Organize work into projects.
- Run prompts and view results in a panel.

### Prompt Library
- Save prompts for later use.
- Search and filter saved prompts.
- Reuse prompts across projects.

### Generator
- Generate prompts from a short description.
- Adjust tone, style, and format options.

### Project Builder
- Describe a project in plain words.
- The app plans the steps and builds the code.
- View the generated blueprint and files.

### Project Architect
- Design project structure before building.
- Break big ideas into smaller tasks.

### Project Planner
- Plan features and milestones.
- Track progress of each task.

### Image Analyzer
- Upload an image.
- Get AI description, tags, and insights.

### Voice Assistant
- Talk to the assistant with your voice.
- Get spoken replies back.

### Research
- Ask research questions.
- Get structured answers with sources.

### Plugins
- 9 built-in plugins available (off by default).
- Create your own custom plugins.
- Custom plugins are saved in your browser (localStorage).
- Turn plugins on or off as needed.

### Dashboard
- Overview of your projects and prompts.
- Quick access to recent work.

### API Settings
- Set your AI provider API keys.
- Choose which model to use.
- Keys stay on your device (demo mode uses localStorage).

### Help
- In-app help and guides.
- Tips for writing better prompts.

## Auth and Accounts
- Sign in with Google (Firebase Auth).
- Works on web and inside the Android app.
- Demo mode: use the app without an account (data stays in browser).

## Tech Stack

| Part | Technology |
|------|------------|
| Frontend | React 18, Vite, TypeScript |
| Backend | Node.js, Express |
| Database | SQLite (local) |
| Auth | Firebase Authentication (Google) |
| Hosting | Firebase Hosting |
| Mobile | Capacitor (Android WebView) |

## Project Structure

```
client/          React frontend (Vite)
server/          Express API server
functions/       Firebase Cloud Functions wrapper
scripts/         Build and deploy helpers
data/            SQLite database files
release/         Web zip and APK zip files
```

## Local Development

### Prerequisites
- Node.js 18 or newer
- npm

### Install
```bash
npm install
cd client && npm install
cd ../functions && npm install
```

### Run full app
```bash
npm run dev
```
- Client: http://localhost:5173
- API: proxied through /api/*

### Build
```bash
npm run build
```

### Typecheck
```bash
npm run typecheck
```

## Deploy (Firebase Hosting)

1. Extract `release/web.zip`.
2. Open a terminal in that folder.
3. Run `firebase deploy` (needs Firebase CLI and login).

## Android APK

- `release/PROMPTIQ-debug.apk` is a debug build.
- The APK loads the hosted web site. Site updates apply without rebuilding the APK.
- For GitHub release, upload `release/apk.zip` (contains only the APK).

## License

MIT License. See [LICENSE](LICENSE) for details.

## Notes

- Cloud Functions need a Blaze plan. This project uses free-plan static hosting.
- No browser confirm/prompt/alert popups. All dialogs use a shared ConfirmDialog.
- The live database `data/promptiq.db` is not changed by tests.
- API keys are stored on your device only.
```
