<div align="center">

<h1>⚡ PROMPTIQ</h1>

### AI Prompt Studio — *Think · Plan · Build*

**One idea. One sentence. A complete project.**

[![Live Demo](https://img.shields.io/badge/🚀_Live_Demo-Visit_Now-2ea44f?style=for-the-badge)](https://promptiq-ai-studio.web.app)
[![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)
[![React](https://img.shields.io/badge/React_18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev)
[![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org)
[![Firebase](https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](https://firebase.google.com)
[![Android](https://img.shields.io/badge/Android-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://www.android.com)

</div>

---

## 🌐 Live Demo

> **Try it now — no install needed:** [https://promptiq-ai-studio.web.app](https://promptiq-ai-studio.web.app)

Sign in with Google, or jump straight in with **Demo Mode**. Your data stays in your browser.

---

## ✨ What is PROMPTIQ?

PROMPTIQ is a **full-stack AI prompt studio**. It gives you one clean workspace to:

- 📝 **Write** and refine prompts with a rich editor
- 🤖 **Run** prompts against AI models and see results instantly
- 💾 **Save** your best work in a searchable library
- 🏗️ **Build** complete projects from a single sentence

It runs on the **web** and as an **Android app** — same experience, everywhere.

---

## 🎯 Features

<table>
<tr>
<td width="50%">

### 🎨 Prompt Studio
Rich editor with custom slash commands, reusable agents, and project organization. Your command center for prompt craft.

### 📚 Prompt Library
Save, search, and reuse prompts across projects. Never lose a great prompt again.

### ⚡ Generator
Describe what you need in a sentence. Get a polished prompt with tone, style, and format options.

### 🏗️ Project Builder
Describe a project in plain words. The app plans the steps and builds the code for you.

</td>
<td width="50%">

### 🧭 Project Architect
Design the structure before you build. Break big ideas into small, clear tasks. **34 structured sections** with consistency validation.

### 🗓️ Project Planner
Plan features and milestones. Track progress of every task.

### 🖼️ Image Analyzer
Upload an image. Get AI descriptions, tags, and insights.

### 🎙️ Voice Assistant
Talk to the assistant with your voice. Get spoken replies back.

</td>
</tr>
</table>

### 🔌 Plugins
- **9 built-in plugins** — off by default, turn on what you need
- **Create your own custom plugins**
- Saved in your browser — no server needed

### 📊 Dashboard
A quick overview of your projects and prompts. Jump back into recent work in one click.

### 🔑 API Settings
Bring your own AI provider keys. Choose your model. **Keys stay on your device.**

### 🆘 Help
In-app guides and tips for writing better prompts.

---

## 🔐 Auth

| Mode | How it works |
|------|--------------|
| **Google Sign-In** | Firebase Auth — works on web and Android |
| **Demo Mode** | No account needed — data stays in your browser |

---

## 🏛️ Architecture

```
┌─────────────────────────────────────────────────────┐
│                    PROMPTIQ                         │
├─────────────────────────────────────────────────────┤
│                                                     │
│  ┌──────────┐    ┌──────────┐    ┌──────────────┐ │
│  │  React   │───▶│ Express  │───▶│   SQLite     │ │
│  │  (Vite)  │    │  Server  │    │  Database    │ │
│  └──────────┘    └──────────┘    └──────────────┘ │
│       │                                               │
│       │         ┌──────────┐                          │
│       └────────▶│ Firebase │                          │
│                 │  Auth    │                          │
│                 └──────────┘                          │
│                                                     │
│  ┌──────────────────────────────────────────────┐    │
│  │  Capacitor (Android WebView)                 │    │
│  │  Loads remote hosted site                    │    │
│  └──────────────────────────────────────────────┘    │
│                                                     │
└─────────────────────────────────────────────────────┘
```

---

## 🛠️ Tech Stack

<div align="center">

| Layer | Technology |
|:-----:|:-----------|
| **Frontend** | React 18 · Vite · TypeScript |
| **Backend** | Node.js · Express |
| **Database** | SQLite |
| **Auth** | Firebase Authentication (Google) |
| **Hosting** | Firebase Hosting |
| **Mobile** | Capacitor (Android WebView) |

</div>

---

## 📁 Project Structure

```
PROMPTIQ/
├── client/          🎨 React frontend (Vite)
├── server/          ⚙️  Express API server
├── functions/       ☁️  Firebase Cloud Functions wrapper
├── scripts/         🔧 Build & deploy helpers
├── data/            🗄️  SQLite database (not committed)
└── release/         📦 Web + APK zip files (not committed)
```

---

## 🚀 Getting Started

### Prerequisites
- Node.js 18+
- npm

### Install

```bash
npm install
cd client && npm install
cd ../functions && npm install
```

### Run the full app

```bash
npm run dev
```

| Service | URL |
|---------|-----|
| Client | http://localhost:5173 |
| API | proxied through `/api/*` |

### Build

```bash
npm run build
```

### Typecheck

```bash
npm run typecheck
```

---

## ☁️ Deploy (Firebase Hosting)

1. Extract `release/web.zip`
2. Open a terminal in that folder
3. Run `firebase deploy` (requires Firebase CLI and login)

---

## 📱 Android APK

- `release/PROMPTIQ-v1.1.0-debug.apk` is the current debug build (also attached to the GitHub release)
- The APK loads the hosted web site — **site updates apply without rebuilding the APK**
- Release builds: bump the version in `client/src/lib/updateCheck.ts`, `apk/package.json` and `apk/android/app/build.gradle`, rebuild the APK, tag the release and attach the APK
- Inside the APK, an update banner checks the latest GitHub release and starts the APK download when you tap **Download**

---

## 🗺️ Roadmap

- [ ] Native Google Sign-In plugin for Android
- [ ] Dark mode toggle
- [ ] Prompt versioning & history diff
- [ ] Collaborative workspaces
- [ ] Export prompts to PDF / Markdown
- [ ] Offline support (PWA)

---

## 🤝 Contributing

Contributions are welcome! Here's how:

1. **Fork** the repository
2. **Create** a feature branch (`git checkout -b feature/amazing-feature`)
3. **Commit** your changes (`git commit -m 'Add amazing feature'`)
4. **Push** to the branch (`git push origin feature/amazing-feature`)
5. **Open** a Pull Request

Please make sure your code passes `npm run typecheck` and `npm run build` before submitting.

---

## 📝 Notes

- Cloud Functions need a Blaze plan. This project uses **free-plan static hosting**.
- No browser `confirm` / `prompt` / `alert` popups. All dialogs use a shared `ConfirmDialog`.
- The live database `data/promptiq.db` is not changed by tests.
- API keys are stored on your device only.

---

## 📄 License

MIT License. See [LICENSE](LICENSE) for details.

---

<div align="center">

**Built with ❤️ by [Mohamed Idris](https://github.com/mohamedidris0429)**

⭐ Star this repo if you find it useful!

[🌐 Live Demo](https://promptiq-ai-studio.web.app) · [📦 GitHub](https://github.com/mohamedidris0429/-promptiq) · [🐛 Issues](https://github.com/mohamedidris0429/-promptiq/issues)

</div>
