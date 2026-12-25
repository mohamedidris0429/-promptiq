# PROMPTIQ

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/Live-Demo-brightgreen)](https://promptiq-ai-studio.web.app)

> AI Prompt Studio — Build, test, and manage prompts in one place.

## Live Demo

**Web:** https://promptiq-ai-studio.web.app

## Overview

PROMPTIQ is a full-stack AI prompt studio. You can write, refine, and run prompts against AI models, save them in a library, and build full projects from a plain description. It runs on the web and as an Android app.

## Features

| Feature | Description |
|---------|-------------|
| **Prompt Studio** | Rich editor with custom slash commands, agents, and project organization |
| **Prompt Library** | Save, search, and reuse prompts across projects |
| **Generator** | Generate prompts from a short description with tone and style options |
| **Project Builder** | Describe a project in plain words — the app plans and builds it |
| **Project Architect** | Design project structure before building |
| **Project Planner** | Plan features and milestones, track progress |
| **Image Analyzer** | Upload an image, get AI descriptions and insights |
| **Voice Assistant** | Talk to the assistant with your voice, get spoken replies |
| **Research** | Ask research questions, get structured answers |
| **Plugins** | 9 built-in + custom plugins stored in your browser |
| **Dashboard** | Overview of projects and prompts |
| **API Settings** | Set AI provider keys, choose models, keys stay on your device |

## Auth

- Sign in with Google (Firebase Auth)
- Works on web and Android
- Demo mode: use without an account (data stays in browser)

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18, Vite, TypeScript |
| Backend | Node.js, Express |
| Database | SQLite |
| Auth | Firebase Authentication (Google) |
| Hosting | Firebase Hosting |
| Mobile | Capacitor (Android WebView) |

## Project Structure

```
client/        React frontend (Vite)
server/        Express API server
functions/     Firebase Cloud Functions wrapper
scripts/       Build and deploy helpers
data/          SQLite database (not committed)
release/       Web + APK zip files (not committed)
```

## Getting Started

### Prerequisites

- Node.js 18+
- npm

### Install

```bash
npm install
cd client && npm install
cd ../functions && npm install
```

### Run (full app)

```bash
npm run dev
```

- Client: http://localhost:5173
- API: proxied through `/api/*`

### Build

```bash
npm run build
```

### Typecheck

```bash
npm run typecheck
```

## Deploy (Firebase Hosting)

1. Extract `release/web.zip`
2. Open a terminal in that folder
3. Run `firebase deploy` (requires Firebase CLI and login)

## Android APK

- `release/PROMPTIQ-debug.apk` is a debug build
- The APK loads the hosted web site — site updates apply without rebuilding the APK
- For GitHub release, upload `release/apk.zip` (contains only the APK)

## License

MIT License. See [LICENSE](LICENSE) for details.

## Notes

- Cloud Functions need a Blaze plan. This project uses free-plan static hosting.
- No browser confirm/prompt/alert popups. All dialogs use a shared `ConfirmDialog`.
- The live database `data/promptiq.db` is not changed by tests.
- API keys are stored on your device only.
