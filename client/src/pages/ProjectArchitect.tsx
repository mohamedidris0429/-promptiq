import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Compass, Sparkles, ArrowRight, Lightbulb, ShieldAlert, Clock, Info } from 'lucide-react';
import type { Language, Mode } from '../lib/api';
import { LANGUAGE_OPTIONS, MODE_OPTIONS } from '../lib/options';
import { useApp } from '../context/AppContext';
import { useWorkflow } from '../hooks/useWorkflow';
import { BlueprintView } from '../components/BlueprintView';
import { SetupNeeded, type TransformAction } from '../components/ResultPanel';
import { Alert, Button, Card, PageHeader, Select, TextArea, cx } from '../components/ui';

const EXAMPLES = [
  'I want to create a To-Do App.',
  'I want to build a modern To-Do application with user login, task management, reminders, categories, productivity analytics, and AI-powered task suggestions.',
  'Build a Student Management System for a college with student records, attendance, marks, courses and separate student, teacher and admin logins.',
  'Build an E-Commerce Application where customers browse products, add items to a cart, pay online and track orders, and the admin manages products and orders.',
  'Build an AI-powered Study Planner that creates a personal study schedule from subjects, exam dates and available study hours, with progress tracking.',
  'Create a Personal Portfolio Website to showcase my projects, skills and contact details.',
];

const STEPS_NEW = [
  'Sending your idea to the configured provider',
  'Model is writing the 34-section blueprint',
  'Consistency validation and quality scoring (with auto-repair if needed)',
  'Saving the blueprint to history',
];

function ProgressPanel({ action, seconds }: { action: string | null; seconds: number }) {
  const isNew = action === 'new';
  const steps = isNew ? STEPS_NEW : [`Rewriting the blueprint (${action})`, 'Consistency validation and quality scoring', 'Saving a new version'];
  // Steps 2 and 3 run inside the single server request; we only know when the request ends.
  const activeIndex = 0;
  return (
    <Card className="p-4 sm:p-5" aria-live="polite">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-charcoal">
          <span className="w-4 h-4 rounded-full border-2 border-charcoal border-t-transparent animate-spin inline-block" />
          Generating your blueprint
        </div>
        <span className="text-xs text-slate-400 tabular-nums flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {seconds}s elapsed</span>
      </div>
      <div className="h-1.5 rounded-full bg-ink-800 overflow-hidden mb-3">
        <div className="h-full w-1/3 rounded-full bg-olive animate-pulse" />
      </div>
      <ol className="space-y-1.5">
        {steps.map((label, i) => (
          <li key={label} className={cx('flex items-start gap-2 text-xs', i === activeIndex ? 'text-charcoal font-medium' : 'text-slate-500')}>
            <span className={cx('mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center text-[9px] shrink-0', i === activeIndex ? 'border-olive text-olive' : 'border-ink-600')}>{i + 1}</span>
            <span>{label}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[11px] text-slate-500 flex items-start gap-1.5">
        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        Steps 2 and 3 run inside one provider request, so the app cannot show live progress for them. The timer shows the real wait time. A 34-section blueprint usually takes 30–120 seconds; compare and repair can add one more model call.
      </p>
    </Card>
  );
}

export default function ArchitectPage() {
  const { prefs, savePrefs, status, toast, staticPreview } = useApp();
  const location = useLocation();
  const seed = (location.state as { seed?: string } | null)?.seed;

  const [input, setInput] = useState(seed || '');
  const [constraints, setConstraints] = useState('');
  const [showConstraints, setShowConstraints] = useState(false);
  const [language, setLanguage] = useState<Language>('auto');
  const [mode, setMode] = useState<Mode>('balanced');
  const [elapsed, setElapsed] = useState(0);
  const startedAtRef = useRef(0);

  const workflow = useWorkflow({
    endpoint: '/ai/architect/plan',
    buildPayload: (base) => ({ ...base, constraints: constraints.trim(), level: prefs?.appDevLevel || 'beginner' }),
  });

  useEffect(() => { if (seed) setInput(seed); }, [seed]);

  useEffect(() => {
    if (!workflow.loading) { setElapsed(0); return; }
    startedAtRef.current = Date.now();
    setElapsed(0);
    const id = window.setInterval(() => setElapsed(Math.round((Date.now() - startedAtRef.current) / 1000)), 500);
    return () => window.clearInterval(id);
  }, [workflow.loading]);

  const configured = !!status?.route.configured;
  const busy = workflow.loading;

  function generate(force = false) {
    if (!input.trim() || busy) return;
    workflow.run('new', { input: input.trim(), language, mode, force });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); generate(); }
  }

  async function transform(action: TransformAction) {
    if (!workflow.result) return;
    await workflow.run(action, {
      input: input.trim() || workflow.result.output.slice(0, 2000),
      language,
      mode,
      force: true,
      promptId: workflow.result.promptId ?? undefined,
    });
  }

  async function setLevel(value: 'beginner' | 'advanced') {
    try { await savePrefs({ appDevLevel: value }); }
    catch { toast('Could not save the depth preference.', 'error'); }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Project Architect"
        subtitle="Turn one simple idea into a complete engineering blueprint: requirement analysis, feature discovery, architecture, technology decisions, database schema, API specification, skills, a 14-stage roadmap, testing, security, deployment and acceptance criteria. Every answer is checked by a rule-based consistency validator and quality scorer."
        icon={<Compass className="w-5 h-5" />}
      />

      {!configured && <SetupNeeded message={staticPreview
        ? 'Demo mode: a short blueprint is built in your browser from a local template, not AI. Add a provider key in API Settings to use real AI in this browser.'
        : 'No AI provider is configured. Add an OpenAI-compatible provider in API Settings to generate a real blueprint.'} />}

      {/* Input */}
      <Card className="p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-3">
          <span className="w-8 h-8 rounded-lg bg-charcoal text-white flex items-center justify-center"><Sparkles className="w-4 h-4" /></span>
          <div>
            <div className="text-sm font-semibold text-charcoal">Describe your project idea</div>
            <div className="text-[11px] text-slate-500">One sentence is enough. PROMPTIQ states its assumptions clearly.</div>
          </div>
        </div>
        <TextArea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          rows={4}
          maxLength={20000}
          placeholder="For example: I want to create a To-Do App."
          aria-label="Your project idea"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button key={ex} onClick={() => setInput(ex)}
              className="text-left text-xs rounded-lg border border-line bg-ink-950 hover:bg-ink-800 hover:border-ink-600 text-slate-400 hover:text-charcoal px-3 py-1.5 transition-colors leading-relaxed max-w-full">
              {ex.length > 78 ? `${ex.slice(0, 78)}…` : ex}
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">Depth mode</span>
            <Select value={prefs?.appDevLevel || 'beginner'} onChange={(e) => setLevel(e.target.value as 'beginner' | 'advanced')} aria-label="Depth mode">
              <option value="beginner">Beginner — explains terms, gives learning steps and examples</option>
              <option value="advanced">Professional — architecture decisions, trade-offs, operations</option>
            </Select>
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">Reply language</span>
            <Select value={language} onChange={(e) => setLanguage(e.target.value as Language)} aria-label="Reply language">
              {LANGUAGE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">Detail level</span>
            <Select value={mode} onChange={(e) => setMode(e.target.value as Mode)} aria-label="Detail level">
              {MODE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label} — {o.hint}</option>)}
            </Select>
          </label>
        </div>

        <div className="mt-3">
          <button type="button" onClick={() => setShowConstraints((v) => !v)} className="text-xs text-slate-400 hover:text-charcoal underline underline-offset-2">
            {showConstraints ? 'Hide optional constraints' : 'Add optional constraints (platform, users, budget, timeline, must-use technology)'}
          </button>
          {showConstraints && (
            <div className="mt-2">
              <TextArea
                value={constraints}
                onChange={(e) => setConstraints(e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="Optional. Example: Web first, about 500 students, team of 2, 8 weeks, must use React and Supabase, free hosting only."
                aria-label="Optional project constraints"
              />
              <div className="text-[11px] text-slate-500 mt-1">These are treated as real requirements, not assumptions. {constraints.length > 0 && `${constraints.length}/2000 characters.`}</div>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <Button variant="primary" size="lg" onClick={() => generate(false)} loading={busy && workflow.activeAction === 'new'} disabled={busy || !input.trim()} className="w-full sm:w-auto">
            <Sparkles className="w-4 h-4" /> Design My Project {!busy && <ArrowRight className="w-4 h-4 opacity-70" />}
          </Button>
          <span className="text-[11px] text-slate-500">Ctrl + Enter to generate. Input stays {input.length > 0 ? `${input.length.toLocaleString()} / 20,000 characters.` : 'under 20,000 characters.'}</span>
        </div>
      </Card>

      {workflow.error && (
        <Alert kind="error" onClose={workflow.clearError}>
          {workflow.error}
          {workflow.errorCode === 'NO_PROVIDER' && <> <Link to="/settings" className="underline">Open API Settings</Link></>}
        </Alert>
      )}

      {/* Clarification */}
      {workflow.clarification && !workflow.result && (
        <Card className="p-4 sm:p-5">
          <div className="flex items-start gap-2 mb-3">
            <ShieldAlert className="w-4 h-4 mt-0.5 text-amber-300 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-charcoal">Your idea needs a little more detail</h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                Essential information is missing and could change the architecture. Answer these in the box above and press <strong>Design My Project</strong> again, or continue now with clearly documented assumptions.
              </p>
            </div>
          </div>
          <ul className="space-y-1.5 text-sm text-slate-300 list-disc pl-5">
            {workflow.clarification.map((q) => <li key={q}>{q}</li>)}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => generate(true)} loading={busy} disabled={busy}>
              <Sparkles className="w-4 h-4" /> Continue with assumptions
            </Button>
            <Button variant="secondary" onClick={workflow.clearClarification} disabled={busy}>I will add details</Button>
          </div>
        </Card>
      )}

      {busy && <ProgressPanel action={workflow.activeAction} seconds={elapsed} />}

      {workflow.result && (
        <BlueprintView
          result={workflow.result}
          busy={busy}
          onTransform={transform}
          onSavedChange={workflow.updateSaved}
          onOutputChange={workflow.updateOutput}
        />
      )}

      <Card className="p-4 text-[11px] text-slate-500 flex items-start gap-2">
        <Lightbulb className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <span>
          How it works: requirement analysis → AI blueprint → rule-based consistency validator (structure, database/API agreement, security and test coverage, contradictions) → one automatic repair call if needed → documented quality score. The score measures structure and consistency, not factual truth. Verify versions, prices and external service limits yourself. Technical choices stay visible with alternatives and trade-offs; ask for “Regenerate” to see a different valid solution.
        </span>
      </Card>
    </div>
  );
}
