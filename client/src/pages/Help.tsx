import { Link } from 'react-router-dom';
import { HelpCircle, Sparkles, Mic, ImageIcon, ClipboardList, ShieldCheck, AlertTriangle, Keyboard, Compass, Hammer, KeyRound } from 'lucide-react';
import { Card, PageHeader, Badge } from '../components/ui';
import { APP_VERSION } from '../lib/updateCheck';
import { useApp } from '../context/AppContext';

const MODULES = [
  { icon: Hammer, name: 'AI Project Builder', text: 'Enter a one-line idea. PROMPTIQ makes a project plan with stated assumptions. After you approve it, the configured AI model writes real project files. PROMPTIQ runs real syntax checks and automated tests, fixes failures with AI repair, and delivers a source ZIP. When the Android toolchain is ready it also builds and verifies a debug APK. Blocked stages are marked BLOCKED, never faked.' },
  { icon: Compass, name: 'Project Architect', text: 'Enter one simple idea, even a single sentence such as "I want to create a To-Do App." PROMPTIQ analyzes the idea, asks focused questions only when the idea is too vague, then generates a 34-section engineering blueprint: requirement analysis, assumptions, feature discovery matrix, MVP scope, architecture, technology stack with trade-offs, database design with SQL, API specification, skills and learning roadmap, 14-stage development roadmap, testing, security, deployment, cost, risks, acceptance criteria, production readiness checklist and final recommendation. A rule-based validator checks consistency and shows a quality score with section-level feedback. Use Regenerate, Improve, More Detailed or Simplify to refine it; versions are kept in history.' },
  { icon: Sparkles, name: 'Prompt Generator', text: 'Describe an idea in any language. PROMPTIQ detects the intent, activates the relevant skills and returns a structured answer with one ready-to-paste "Optimized AI Prompt". Use Regenerate, Improve, More Detailed or Simplify to refine it.' },
  { icon: Mic, name: 'Voice Assistant', text: 'Tap the microphone and speak. Recording stops on its own after the silence time. Check and edit the transcription, then send it. Replies can be read aloud. Turn on Continuous conversation to speak again right after each answer.' },
  { icon: ImageIcon, name: 'Image Analyzer', text: 'Upload a JPG, PNG or WEBP image. Output A describes only what is visible. Output B is a professional image generation or editing prompt.' },
  { icon: ClipboardList, name: 'Project Planner / App Development Planner', text: 'Project Planner returns a 19-section plan. App Development Planner returns a build guide in Stage A (frontend), Stage B (backend) and Stage C (integration) with steps, code, tests and common mistakes. You can pick Beginner or Advanced mode.' },
  { icon: Sparkles, name: 'Research Assistant', text: 'Turns a topic into a research question, sub-questions, method, evidence list, report outline and a ready research prompt. The AI has no live web access, so verify all sources yourself.' },
];

export default function Help() {
  const { status, staticPreview } = useApp();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Help & About"
        subtitle="PROMPTIQ — Intelligent AI Prompt Generator & Voice Assistant. From Simple Ideas to Professional AI Prompts."
        icon={<HelpCircle className="w-5 h-5" />}
      />

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-charcoal mb-2">Getting started in 3 steps</h2>
        {staticPreview ? (
          <>
            <ol className="text-sm text-slate-300 space-y-2 list-decimal pl-5">
              <li>Open <Link to="/settings" className="text-accent-300 underline font-medium">API Settings</Link>. Pick <strong>Groq</strong> or <strong>OpenRouter</strong> (marked “Works in this browser”), paste your API key, press <strong>Fetch models</strong>, pick a main model, then press <strong>Save provider</strong>.</li>
              <li>Optional: add a vision model for the Image Analyzer, and a speech-to-text model (for example <code className="text-charcoal">whisper-large-v3-turbo</code>) for the Voice Assistant. Read Aloud uses your browser voice.</li>
              <li>Go to Home or Project Architect, type your idea, and press Generate.</li>
            </ol>
            <p className="text-xs text-slate-500 mt-3 leading-relaxed">
              This published site has no backend, so it runs in browser mode: your provider key and your history stay in this browser only. They are never sent to the PROMPTIQ site.
            </p>
          </>
        ) : (
          <ol className="text-sm text-slate-300 space-y-2 list-decimal pl-5">
            <li>Open <Link to="/settings" className="text-accent-300 underline">API Settings</Link> and add an OpenAI-compatible provider: Base URL, API key and a chat model name. Press <strong>Test connection</strong>, then <strong>Save</strong>.</li>
            <li>Optional: add a vision model for the Image Analyzer, a speech-to-text model for server transcription, and a text-to-speech model for server voices.</li>
            <li>Go to Home, type or speak your idea, and press Generate. For a full project blueprint, open Project Architect and enter one sentence.</li>
          </ol>
        )}
        {!status?.route.configured && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-amber-200">
            <KeyRound className="w-3.5 h-3.5" />
            <span>Status: no provider is configured yet.</span>
            <Link to="/settings" className="underline font-medium">Add a provider key</Link>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {MODULES.map(({ icon: Icon, name, text }) => (
          <Card key={name} className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 rounded-lg bg-brand-500/15 border border-brand-500/30 text-brand-300 flex items-center justify-center"><Icon className="w-4 h-4" /></div>
              <h3 className="text-sm font-semibold text-charcoal">{name}</h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">{text}</p>
          </Card>
        ))}
      </div>

      <Card className="p-5">
        <div className="flex items-center gap-2 mb-3"><Keyboard className="w-4 h-4 text-slate-400" /><h2 className="text-sm font-semibold text-charcoal">Voice tips</h2></div>
        <ul className="text-xs text-slate-400 space-y-1.5 list-disc pl-5">
          <li>Speak in short sentences and pause when you finish. Recording stops after the configured silence time.</li>
          <li>Tanglish example: "Bro, enakku oru website create pannanum. Athula login system and AI voice assistant venum." Technical words such as "login system" and "AI voice assistant" stay in English.</li>
          <li>Server speech-to-text needs an STT model in API Settings. Browser speech recognition works in Chrome and Edge without a key, but its accuracy depends on the browser.</li>
          <li>Always check the transcription box before you send. Correct any wrong words there.</li>
          <li>The microphone only opens after you press the button, and the state badge always shows when it is active.</li>
        </ul>
      </Card>

      <Card className="p-5">
        <div className="flex items-center gap-2 mb-3"><ShieldCheck className="w-4 h-4 text-emerald-300" /><h2 className="text-sm font-semibold text-charcoal">Security and data</h2></div>
        {staticPreview ? (
          <ul className="text-xs text-slate-400 space-y-1.5 list-disc pl-5">
            <li>Browser mode: API keys and the provider list are stored in this browser only (localStorage). They are not encrypted and they never go to the PROMPTIQ site. Use a limited key.</li>
            <li>AI requests go from this browser straight to the provider you configure. PROMPTIQ does not send your data anywhere else.</li>
            <li>Prompt history and saved prompts are stored in this browser only. Clearing browser data removes them.</li>
            <li>Raw microphone recordings are not saved. Audio goes to your provider for transcription and is then discarded.</li>
            <li>Google sign-in is optional. It is used only for your display name and profile picture.</li>
          </ul>
        ) : (
          <ul className="text-xs text-slate-400 space-y-1.5 list-disc pl-5">
            <li>API keys are encrypted on the server and masked in the interface. The browser never receives the full key.</li>
            <li>Your requests go to the AI provider you configure. PROMPTIQ does not send your data anywhere else.</li>
            <li>History and saved prompts are stored locally in <code className="text-slate-300">data/promptiq.db</code> (SQLite).</li>
            <li>Raw microphone recordings are not saved. Audio goes to your provider for transcription and is then discarded.</li>
          </ul>
        )}
      </Card>

      <Card className="p-5">
        <div className="flex items-center gap-2 mb-3"><AlertTriangle className="w-4 h-4 text-amber-300" /><h2 className="text-sm font-semibold text-charcoal">Known limitations</h2></div>
        <ul className="text-xs text-slate-400 space-y-1.5 list-disc pl-5">
          <li>AI output can be wrong. Time-sensitive facts, prices and versions are marked UNVERIFIED. Check official sources.</li>
          <li>The Research Assistant has no live web access. It cannot fetch or cite live sources.</li>
          <li>Browser speech recognition (Web Speech API) is available mainly in Chrome and Edge. Firefox may not support it.</li>
          <li>Tanglish recognition quality depends on your STT model and accent. Whisper-type server models usually handle mixed Tamil-English better than browser recognition. Check the transcription before sending.</li>
          <li>Server TTS audio is generated by the configured provider. Browser voices depend on the voices installed in your operating system, and Tamil voice quality varies.</li>
          <li>Image analysis needs a vision-capable model. A text-only chat model will reject the image.</li>
          {staticPreview && <li>AI Project Builder runs only in the local desktop app. It needs file access and Android build tools, so it is switched off on this site.</li>}
          {staticPreview && <li>In browser mode, some providers block direct calls from a web page. If one fails, use Groq, OpenRouter or Hugging Face.</li>}
          {!staticPreview && <li>PROMPTIQ runs locally for one user. Add authentication before you expose it to the internet.</li>}
        </ul>
      </Card>

      <Card className="p-5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <Badge className="bg-ink-800 text-slate-300 border-ink-600">PROMPTIQ v{APP_VERSION}</Badge>
        <span>React + TypeScript + Tailwind frontend · {staticPreview ? 'browser mode (no backend; key and history stay in this browser)' : 'Node.js + Express backend · SQLite storage'} · OpenAI-compatible AI router.</span>
      </Card>
    </div>
  );
}
