import { useEffect, useState, type ReactNode, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles, Lightbulb } from 'lucide-react';
import type { Language, Mode, ModuleName } from '../lib/api';
import { LANGUAGE_OPTIONS, MODE_OPTIONS } from '../lib/options';
import { useWorkflow } from '../hooks/useWorkflow';
import { ResultPanel, SetupNeeded, type TransformAction } from './ResultPanel';
import { Alert, Button, Card, PageHeader, Select, TextArea } from './ui';
import { useApp } from '../context/AppContext';

interface Props {
  moduleName: ModuleName;
  endpoint: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  placeholder: string;
  examples: string[];
  resultLabel: string;
  buildPayload?: (base: Record<string, unknown>) => Record<string, unknown>;
  extraControls?: (state: { language: Language; mode: Mode }) => ReactNode;
  extraPayload?: Record<string, unknown>;
  minRows?: number;
  submitLabel?: string;
  initialInput?: string;
}

export function Workbench({
  moduleName, endpoint, title, subtitle, icon, placeholder, examples, resultLabel,
  buildPayload, extraControls, extraPayload, minRows = 5, submitLabel = 'Generate', initialInput = '',
}: Props) {
  const { prefs, status, staticPreview } = useApp();
  const [input, setInput] = useState(initialInput);

  useEffect(() => { if (initialInput) setInput(initialInput); }, [initialInput]);
  const [language, setLanguage] = useState<Language>((prefs?.language as Language) || 'auto');
  const [mode, setMode] = useState<Mode>(prefs?.mode || 'balanced');

  const workflow = useWorkflow({
    endpoint,
    buildPayload: (base) => buildPayload ? buildPayload({ ...base, ...(extraPayload || {}) }) : { ...base, ...(extraPayload || {}) },
  });

  const configured = !!status?.route.configured;

  function submitNew() {
    if (!input.trim()) return;
    workflow.run('new', { input: input.trim(), language, mode });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      submitNew();
    }
  }

  function transform(action: TransformAction) {
    workflow.run(action, { input: input.trim(), language, mode });
  }

  const busy = workflow.loading;

  return (
    <div className="space-y-6">
      <PageHeader title={title} subtitle={subtitle} icon={icon} />

      {!configured && (
        <SetupNeeded message={staticPreview
          ? 'Demo mode: results are built in your browser from local templates, not AI. Add a provider key in API Settings to use real AI in this browser.'
          : 'No AI provider is configured. Add an OpenAI-compatible API key to start.'} />
      )}

      <Card className="p-4 sm:p-5">
        <TextArea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          rows={minRows}
          maxLength={20000}
          aria-label="Your request"
        />
        <div className="mt-3 flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 w-full">
            <Select value={language} onChange={(e) => setLanguage(e.target.value as Language)} aria-label="Response language">
              {LANGUAGE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
            <Select value={mode} onChange={(e) => setMode(e.target.value as Mode)} aria-label="Effort mode">
              {MODE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label} — {o.hint}</option>)}
            </Select>
          </div>
        </div>
        {extraControls && <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">{extraControls({ language, mode })}</div>}

        <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <Button variant="primary" size="lg" onClick={submitNew} loading={busy && workflow.activeAction === 'new'} disabled={busy || !input.trim()} className="w-full sm:w-auto">
            <Sparkles className="w-4 h-4" /> {submitLabel}
            {!busy && <ArrowRight className="w-4 h-4 opacity-70" />}
          </Button>
          <span className="text-[11px] text-slate-500">Ctrl + Enter to submit.{input.length > 0 && ` ${input.length.toLocaleString()} / 20,000 characters.`}</span>
        </div>

        {examples.length > 0 && !input && (
          <div className="mt-4">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mb-2"><Lightbulb className="w-3.5 h-3.5" /> Try an example</div>
            <div className="flex flex-wrap gap-2">
              {examples.map((ex) => (
                <button key={ex} onClick={() => setInput(ex)}
                  className="text-left text-xs rounded-lg border border-line bg-ink-950 hover:bg-ink-800 hover:border-ink-600 text-slate-400 hover:text-charcoal px-3 py-1.5 transition-colors leading-relaxed">
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      {workflow.error && (
        <Alert kind="error" onClose={workflow.clearError}>
          {workflow.error}
          {workflow.errorCode === 'NO_PROVIDER' && <> <Link to="/settings" className="underline">Open API Settings</Link></>}
        </Alert>
      )}

      {workflow.clarification && (
        <Card className="p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-charcoal mb-1">Your idea needs a little more detail</h2>
          <p className="text-xs text-slate-400 mb-3">Answer these in the box above and submit again. PROMPTIQ asks instead of guessing when the request is too short.</p>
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
          busy={busy}
          moduleLabel={resultLabel}
          onBusyAction={transform}
          onOutputChange={workflow.updateOutput}
          onSavedChange={workflow.updateSaved}
        />
      )}
    </div>
  );
}
