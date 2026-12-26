import { useCallback, useEffect, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Mic, ImagePlus, Sparkles, ArrowRight, History, Bookmark, Clock, LayoutGrid,
  ClipboardList, Rocket, BookOpenText, ImageIcon, ChevronRight, Zap, Compass, Hammer, MessageSquareCode, Puzzle,
} from 'lucide-react';
import { api, type Language, type Mode, type PromptItem } from '../lib/api';
import { LANGUAGE_OPTIONS, MODE_OPTIONS } from '../lib/options';
import { MODULE_COLORS, MODULE_LABELS, formatDate } from '../lib/format';
import { useApp } from '../context/AppContext';
import { useWorkflow } from '../hooks/useWorkflow';
import { demoRecent, demoStats } from '../lib/demo';
import { ResultPanel, SetupNeeded, type TransformAction } from '../components/ResultPanel';
import { Alert, Badge, Button, Card, PageHeader, Select, TextArea } from '../components/ui';

const MODULES = [
  { to: '/architect', label: 'Project Architect', desc: 'One idea → complete development blueprint', icon: Compass },
  { to: '/builder', label: 'AI Project Builder', desc: 'One idea → planned, coded, tested app', icon: Hammer },
  { to: '/studio', label: 'Prompt Studio', desc: 'Chat to build one strong prompt', icon: MessageSquareCode },
  { to: '/plugins', label: 'Plugins', desc: 'Add-ons that upgrade your prompts', icon: Puzzle },
  { to: '/generator', label: 'Prompt Generator', desc: 'Idea → professional prompt', icon: Sparkles },
  { to: '/voice', label: 'Voice Assistant', desc: 'Speak in Tamil or English', icon: Mic },
  { to: '/image', label: 'Image Analyzer', desc: 'Analyze an image, get a prompt', icon: ImageIcon },
  { to: '/planner', label: 'Project Planner', desc: 'Full 19-section project plan', icon: ClipboardList },
  { to: '/app-planner', label: 'App Development', desc: 'Staged build guide with code', icon: Rocket },
  { to: '/research', label: 'Research Assistant', desc: 'Research brief and prompt', icon: BookOpenText },
];

const QUICK_IDEAS = [
  'I want to create a To-Do App.',
  'Build a college bus tracking system with student, driver and admin roles.',
  'Create a landing page for a local gym with class booking and WhatsApp contact.',
];

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { status, staticPreview } = useApp();
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState<Language>('auto');
  const [mode, setMode] = useState<Mode>('balanced');
  const [recent, setRecent] = useState<PromptItem[]>([]);
  const [stats, setStats] = useState({ history: 0, saved: 0 });

  const workflow = useWorkflow({
    endpoint: '/ai/prompt/generate',
    buildPayload: (base) => ({ ...base, module: 'generator' }),
  });

  const loadActivity = useCallback(async () => {
    if (staticPreview) {
      setRecent(demoRecent(5));
      setStats(demoStats());
      return;
    }
    try {
      const [history, saved] = await Promise.all([
        api.get<{ total: number; items: PromptItem[] }>('/prompts?filter=history&limit=5'),
        api.get<{ total: number }>('/prompts?filter=saved&limit=1'),
      ]);
      setRecent(history.items);
      setStats({ history: history.total, saved: saved.total });
    } catch { /* dashboard still works without activity */ }
  }, [staticPreview]);

  useEffect(() => { loadActivity(); }, [loadActivity]);

  async function generate() {
    if (!input.trim() || workflow.loading) return;
    await workflow.run('new', { input: input.trim(), language, mode });
  }

  useEffect(() => {
    if (workflow.result) loadActivity();
  }, [workflow.result, loadActivity]);

  async function onTransform(action: TransformAction) {
    await workflow.run(action, { input: input.trim(), language, mode });
    loadActivity();
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); generate(); }
  }

  const configured = !!status?.route.configured;

  return (
    <div className="space-y-10 rise-in">
      {/* Welcome */}
      <div>
        <div className="flex items-center gap-2.5 text-[10.5px] tracking-[0.19em] uppercase text-olive font-semibold mb-2.5">
          <span className="w-6 h-px bg-olive/70 inline-block" /> Intelligent AI workspace
        </div>
        <PageHeader
          title={`${greeting()}. What will you build?`}
          subtitle="Describe an idea in one sentence. PROMPTIQ turns it into a professional prompt, a complete project blueprint, or a step-by-step build plan."
        />
      </div>

      {!configured && (
        <SetupNeeded message={staticPreview
          ? 'Demo mode: results are built in your browser from local templates, not AI. Add a provider key in API Settings to use real AI in this browser.'
          : 'PROMPTIQ needs an AI provider to generate results. Add your OpenAI-compatible Base URL, API key and model.'} />
      )}

      {/* Main composer */}
      <Card className="relative overflow-hidden p-4 sm:p-6 shadow-[0_1px_2px_rgba(23,23,23,0.04),0_24px_60px_-38px_rgba(23,23,23,0.35)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,#ffffff,transparent)]" aria-hidden="true" />
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-softblack flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_8px_18px_-10px_rgba(23,23,23,0.7)]"><Sparkles className="w-4 h-4 text-[#e8e2d4]" /></div>
          <div>
            <div className="text-sm font-semibold text-charcoal">Start with an idea</div>
            <div className="text-[11px] text-slate-500">Write it, speak it, or upload an image. One sentence is enough.</div>
          </div>
        </div>
        <TextArea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          rows={5}
          maxLength={20000}
          placeholder="For example: I want to build a modern To-Do application with user login, task management, reminders and AI suggestions."
          aria-label="Describe your idea"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {QUICK_IDEAS.map((idea) => (
            <button key={idea} onClick={() => setInput(idea)}
              className="text-left text-xs rounded-full border border-line bg-white hover:bg-[#fbfaf7] hover:border-ink-600 text-slate-400 hover:text-charcoal px-3 py-1.5 shadow-[0_1px_2px_rgba(23,23,23,0.03)] hover:shadow-[0_6px_14px_-10px_rgba(23,23,23,0.25)] transition-all">
              {idea}
            </button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select value={language} onChange={(e) => setLanguage(e.target.value as Language)} aria-label="Response language">
            {LANGUAGE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
          <Select value={mode} onChange={(e) => setMode(e.target.value as Mode)} aria-label="Effort mode">
            {MODE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label} — {o.hint}</option>)}
          </Select>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="primary" size="lg" onClick={generate} loading={workflow.loading && workflow.activeAction === 'new'} disabled={workflow.loading || !input.trim()}>
            <Sparkles className="w-4 h-4" /> Generate <ArrowRight className="w-4 h-4 opacity-70" />
          </Button>
          <Button variant="secondary" size="lg" onClick={() => navigate('/voice', { state: { autoStart: true } })} title="Open the Voice Assistant">
            <Mic className="w-4 h-4 text-rose-300" /> Speak
          </Button>
          <Button variant="secondary" size="lg" onClick={() => navigate('/image')} title="Open the Image Analyzer">
            <ImagePlus className="w-4 h-4" /> Upload Image
          </Button>
          <span className="text-[11px] text-slate-500 ml-auto hidden sm:block">Ctrl + Enter to generate</span>
        </div>
      </Card>

      {workflow.error && (
        <Alert kind="error" onClose={workflow.clearError}>
          {workflow.error}
          {workflow.errorCode === 'NO_PROVIDER' && <> <a href="/settings" className="underline">Open API Settings</a></>}
        </Alert>
      )}

      {workflow.clarification && (
        <Card className="p-5">
          <h2 className="text-sm font-semibold text-charcoal mb-1">Tell me a little more</h2>
          <p className="text-xs text-slate-400 mb-3">Answer these in the box above, then press Generate again.</p>
          <ul className="space-y-1.5 text-sm text-slate-300 list-disc pl-5">
            {workflow.clarification.map((q) => <li key={q}>{q}</li>)}
          </ul>
        </Card>
      )}

      {workflow.result && (
        <ResultPanel
          output={workflow.result.output}
          meta={workflow.result.meta}
          promptId={workflow.result.promptId}
          isSaved={workflow.result.isSaved}
          busy={workflow.loading}
          moduleLabel="Dashboard"
          onBusyAction={onTransform}
          onOutputChange={workflow.updateOutput}
          onSavedChange={workflow.updateSaved}
        />
      )}

      {/* Project Architect banner */}
      <section className="relative rounded-[1.5rem] bg-[radial-gradient(120%_140%_at_100%_0%,#34322c_0%,#1b1b1a_55%,#171717_100%)] text-white overflow-hidden border border-white/10 shadow-[0_24px_60px_-34px_rgba(23,23,23,0.75)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.3),transparent)]" aria-hidden="true" />
        <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end gap-5">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 text-[11px] tracking-[0.14em] uppercase text-[#b9b7a6] mb-2">
              <Zap className="w-3.5 h-3.5" /> Flagship engine
            </div>
            <h2 className="font-display text-2xl sm:text-[1.75rem] font-semibold leading-tight">Project Architect</h2>
            <p className="text-sm text-[#d8d0c3] mt-2 max-w-xl leading-relaxed">
              Enter one simple idea and get a complete engineering blueprint: requirement analysis, feature discovery, architecture, technology decisions, database schema, API specification, skills, a 14-stage roadmap, testing, security, deployment and acceptance criteria — checked by a consistency validator with a quality score.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-[11px] text-[#e8e6e1]">
              {['34 structured sections', 'Consistency validator', 'Quality score', 'API + DB blueprint'].map((t) => (
                <span key={t} className="rounded-full border border-white/20 px-2.5 py-1">{t}</span>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2 shrink-0 w-full sm:w-auto">
            <button
              onClick={() => navigate('/architect', { state: { seed: 'I want to create a To-Do App.' } })}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-white text-charcoal hover:bg-[#f1efea] px-4 py-2.5 text-sm font-medium transition-colors"
            >
              Try the To-Do example <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => navigate('/architect')}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/25 text-white hover:bg-white/10 px-4 py-2.5 text-sm transition-colors"
            >
              Open Project Architect
            </button>
          </div>
        </div>
      </section>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <Card className="p-4 sm:p-5 transition-shadow hover:shadow-[0_1px_2px_rgba(23,23,23,0.04),0_18px_40px_-24px_rgba(23,23,23,0.3)]">
          <div className="flex items-center gap-2 text-[10.5px] tracking-[0.13em] uppercase font-medium text-slate-500"><History className="w-3.5 h-3.5 text-olive" /> Prompt history</div>
          <div className="font-display text-[2.1rem] leading-none font-semibold text-softblack mt-3 tabular-nums">{stats.history}</div>
        </Card>
        <Card className="p-4 sm:p-5 transition-shadow hover:shadow-[0_1px_2px_rgba(23,23,23,0.04),0_18px_40px_-24px_rgba(23,23,23,0.3)]">
          <div className="flex items-center gap-2 text-[10.5px] tracking-[0.13em] uppercase font-medium text-slate-500"><Bookmark className="w-3.5 h-3.5 text-olive" /> Saved prompts</div>
          <div className="font-display text-[2.1rem] leading-none font-semibold text-softblack mt-3 tabular-nums">{stats.saved}</div>
        </Card>
        <Card className="p-4 sm:p-5 col-span-2 sm:col-span-1 transition-shadow hover:shadow-[0_1px_2px_rgba(23,23,23,0.04),0_18px_40px_-24px_rgba(23,23,23,0.3)]">
          <div className="flex items-center gap-2 text-[10.5px] tracking-[0.13em] uppercase font-medium text-slate-500"><Zap className="w-3.5 h-3.5 text-olive" /> Active model</div>
          <div className="text-sm font-semibold text-softblack mt-3 truncate">{configured ? status?.route.chatModel : 'Not configured'}</div>
          <div className="text-[11px] text-slate-500 truncate mt-0.5">{configured ? status?.route.provider : 'Open API Settings'}</div>
        </Card>
      </div>

      {/* Quick access modules */}
      <section>
        <div className="flex items-center gap-2 mb-3">
          <LayoutGrid className="w-4 h-4 text-slate-400" />
          <h2 className="text-sm font-semibold text-charcoal">Tools</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {MODULES.map(({ to, label, desc, icon: Icon }) => (
            <button key={to} onClick={() => navigate(to)}
              title={to === '/builder' && staticPreview ? 'Runs in the local desktop app only' : undefined}
              className="group text-left rounded-2xl bg-white border border-line hover:border-ink-600 hover:-translate-y-0.5 hover:shadow-[0_1px_2px_rgba(23,23,23,0.04),0_18px_36px_-22px_rgba(23,23,23,0.35)] p-4 transition-all duration-200">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-softblack text-[#e8e2d4] flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_6px_14px_-8px_rgba(23,23,23,0.5)] group-hover:bg-olive transition-colors"><Icon className="w-4 h-4" /></div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-charcoal flex items-center justify-between gap-2">
                    <span className="truncate">{label}</span>
                    <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-charcoal group-hover:translate-x-0.5 transition-all shrink-0" />
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5 leading-relaxed">{to === '/builder' && staticPreview ? 'Local desktop app only' : desc}</div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recent activity */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-400" />
            <h2 className="text-sm font-semibold text-charcoal">Recent activity</h2>
          </div>
          <Button size="sm" variant="ghost" onClick={() => navigate('/history')}>View all <ArrowRight className="w-3.5 h-3.5" /></Button>
        </div>
        <Card className="divide-y divide-line overflow-hidden">
          {recent.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No activity yet. Your generated prompts and plans will appear here.
            </div>
          ) : recent.map((item) => (
            <button key={item.id} onClick={() => navigate(`/history?id=${item.id}`)}
              className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-ink-950 transition-colors">
              <Badge className={`${MODULE_COLORS[item.module] || MODULE_COLORS.generator} shrink-0 hidden sm:inline-flex`}>{MODULE_LABELS[item.module] || item.module}</Badge>
              <div className="min-w-0 flex-1">
                <div className="text-sm text-charcoal truncate">{item.title}</div>
                <div className="text-[11px] text-slate-500 sm:hidden">{MODULE_LABELS[item.module]} · {formatDate(item.updatedAt)}</div>
              </div>
              {item.isSaved && <Bookmark className="w-3.5 h-3.5 text-olive shrink-0" />}
              <span className="text-[11px] text-slate-500 shrink-0 hidden sm:block">{formatDate(item.updatedAt)}</span>
            </button>
          ))}
        </Card>
      </section>
    </div>
  );
}
