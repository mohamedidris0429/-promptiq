import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Copy, Check, Bookmark, BookmarkCheck, Download, RefreshCw, Wand2, ListPlus, Minimize2,
  Volume2, Square, ChevronDown, ChevronRight, ClipboardCopy, ShieldAlert, ShieldCheck,
  CircleAlert, Info, Cpu, Clock, Sparkles, ListTree, Gauge,
} from 'lucide-react';
import { api, type IdeaAnalysis, type PromptItem, type RepairInfo, type ResultMeta, type BlueprintValidation } from '../lib/api';
import { copyText, downloadMarkdown, formatDate } from '../lib/format';
import { useApp } from '../context/AppContext';
import { useTts } from '../hooks/useTts';
import { Badge, Button, Card, cx } from './ui';
import type { TransformAction } from './ResultPanel';

export interface BlueprintResultData {
  output: string;
  meta: ResultMeta | null;
  promptId: number | null;
  isSaved: boolean;
}

interface Section { id: string; heading: string; body: string; numbered: boolean }

/** Split Markdown into H2 sections, ignoring heading-like lines inside code fences. */
export function splitMarkdownSections(markdown: string): { preamble: string; sections: Section[] } {
  const lines = String(markdown || '').split('\n');
  const sections: Section[] = [];
  let preamble = '';
  let current: { heading: string; lines: string[] } | null = null;
  let inFence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    const m = !inFence ? line.match(/^#{1,2}\s+(.+?)\s*#*\s*$/) : null;
    if (m) {
      if (current) sections.push({ id: `sec-${sections.length}`, heading: current.heading, body: current.lines.join('\n').trim(), numbered: false });
      current = { heading: m[1].trim(), lines: [] };
      continue;
    }
    if (current) current.lines.push(line);
    else preamble += line + '\n';
  }
  if (current) sections.push({ id: `sec-${sections.length}`, heading: current.heading, body: current.lines.join('\n').trim(), numbered: false });
  const numbered = sections.map((s) => ({
    ...s,
    numbered: /^\d+\s*[.)]\s*/.test(s.heading) || /\d+\s*[.)]/.test(s.heading),
  }));
  return { preamble: preamble.trim(), sections: numbered };
}

function statusStyle(status: string) {
  if (status === 'pass') return 'text-emerald-200 border-emerald-500/25 bg-emerald-500/10';
  if (status === 'warn') return 'text-amber-200 border-amber-500/25 bg-amber-500/10';
  return 'text-rose-200 border-rose-500/25 bg-rose-500/10';
}

function StatusIcon({ status }: { status: string }) {
  if (status === 'pass') return <ShieldCheck className="w-3.5 h-3.5 shrink-0" />;
  if (status === 'warn') return <CircleAlert className="w-3.5 h-3.5 shrink-0" />;
  return <ShieldAlert className="w-3.5 h-3.5 shrink-0" />;
}

function scoreTone(score: number) {
  if (score >= 80) return { text: 'text-emerald-200', bar: 'bg-emerald-500', ring: 'border-emerald-500/30 bg-emerald-500/10' };
  if (score >= 60) return { text: 'text-amber-200', bar: 'bg-amber-500', ring: 'border-amber-500/30 bg-amber-500/10' };
  return { text: 'text-rose-200', bar: 'bg-rose-500', ring: 'border-rose-500/30 bg-rose-500/10' };
}

function QualityPanel({ validation, repair, analysis }: { validation: BlueprintValidation; repair?: RepairInfo; analysis?: IdeaAnalysis }) {
  const [showSections, setShowSections] = useState(false);
  const tone = scoreTone(validation.score);
  return (
    <div className="space-y-4">
      {/* Score header */}
      <div className={cx('rounded-2xl border p-4 sm:p-5', tone.ring)}>
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-white/80 border border-line flex items-center justify-center shrink-0">
              <span className={cx('font-display text-2xl font-semibold', tone.text)}>{validation.score}</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-charcoal"><Gauge className="w-4 h-4" /> Blueprint quality score: {validation.score} / 100</div>
              <div className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                Rule-based estimate from real content checks — not a model self-grade and not a certification. {validation.counts.sectionsFound}/{validation.counts.sectionsTotal} sections · {validation.counts.words.toLocaleString()} words · {validation.counts.errors} errors · {validation.counts.warnings} warnings
              </div>
            </div>
          </div>
          <div className="sm:ml-auto text-[11px] text-slate-400 max-w-xs">
            <span className="font-medium text-slate-300">Confidence:</span> {validation.confidence}
          </div>
        </div>
        {repair?.attempted && (
          <div className="mt-3 text-[11px] text-slate-300 flex items-start gap-1.5">
            <Sparkles className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              Auto-repair ran because the first answer had missing sections or consistency problems: {repair.improved
                ? `the repaired blueprint was kept (score ${repair.scoreBefore} → ${repair.scoreAfter}).`
                : repair.error ? `the repair call failed (${repair.error}); the original answer is shown.`
                  : `the repaired answer did not improve the score (${repair.scoreBefore} → ${repair.scoreAfter}); the original answer is shown.`}
            </span>
          </div>
        )}
      </div>

      {/* Rubric */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
        {validation.rubric.map((r) => {
          const pct = Math.round((r.score / r.weight) * 100);
          const t = scoreTone(pct);
          return (
            <div key={r.id}>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-300 truncate">{r.label}</span>
                <span className="text-slate-500 tabular-nums shrink-0">{r.score}/{r.weight}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-ink-800 overflow-hidden">
                <div className={cx('h-full rounded-full transition-all', t.bar)} style={{ width: `${Math.max(3, Math.min(100, pct))}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Checks */}
      <div>
        <div className="text-xs font-semibold text-charcoal mb-2">Consistency & quality checks</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {validation.checks.map((c) => (
            <div key={c.id} className="rounded-xl border border-line bg-white p-3 flex items-start gap-2">
              <span className={cx('inline-flex items-center justify-center w-6 h-6 rounded-full border shrink-0', statusStyle(c.status))}><StatusIcon status={c.status} /></span>
              <div className="min-w-0">
                <div className="text-xs font-medium text-charcoal">{c.label}</div>
                <div className="text-[11px] text-slate-400 mt-0.5 break-words">{c.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Contradictions */}
      {validation.contradictions.length > 0 && (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3.5">
          <div className="text-xs font-semibold text-rose-200 flex items-center gap-1.5"><ShieldAlert className="w-4 h-4" /> Detected contradictions ({validation.contradictions.length})</div>
          <ul className="mt-2 space-y-1.5">
            {validation.contradictions.map((c, i) => (
              <li key={i} className="text-[11px] text-slate-300 leading-relaxed">
                <span className="font-medium text-rose-200">{c.level === 'high' ? 'High' : 'Medium'}:</span> {c.message}
                {c.fix && <span className="block text-slate-400">Fix: {c.fix}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Missing requirement + suggestions */}
      {(validation.missingSections.length > 0 || validation.missingRequirements.length > 0 || validation.issues.length > 0 || validation.suggestions.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {(validation.missingSections.length > 0 || validation.missingRequirements.length > 0) && (
            <div className="rounded-xl border border-line bg-ink-950 p-3.5">
              <div className="text-xs font-semibold text-charcoal">Missing items</div>
              {validation.missingSections.length > 0 && (
                <div className="mt-2 text-[11px] text-slate-400 leading-relaxed">
                  <span className="text-amber-200 font-medium">Sections:</span> {validation.missingSections.join(', ')}
                </div>
              )}
              {validation.missingRequirements.length > 0 && (
                <div className="mt-1.5 text-[11px] text-slate-400 leading-relaxed">
                  <span className="text-amber-200 font-medium">Requirements from your idea:</span> {validation.missingRequirements.join(', ')}
                </div>
              )}
            </div>
          )}
          <div className="rounded-xl border border-line bg-ink-950 p-3.5">
            <div className="text-xs font-semibold text-charcoal">Findings & suggestions</div>
            {validation.issues.length > 0 ? (
              <ul className="mt-2 space-y-1.5">
                {validation.issues.slice(0, 8).map((iss, i) => (
                  <li key={i} className="text-[11px] text-slate-400 leading-relaxed flex items-start gap-1.5">
                    <span className={cx('mt-1 w-1.5 h-1.5 rounded-full shrink-0', iss.level === 'error' ? 'bg-rose-400' : iss.level === 'warning' ? 'bg-amber-400' : 'bg-slate-400')} />
                    <span>{iss.message}{iss.fix ? <span className="block text-slate-500">Fix: {iss.fix}</span> : null}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-2 text-[11px] text-emerald-200">No rule-based issues detected.</div>
            )}
            {validation.suggestions.length > 0 && (
              <div className="mt-2.5 pt-2.5 border-t border-line text-[11px] text-slate-400 space-y-1">
                {validation.suggestions.map((s, i) => <div key={i}>→ {s}</div>)}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Section scores */}
      <div>
        <button type="button" onClick={() => setShowSections((v) => !v)} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-charcoal">
          {showSections ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          Section-level scores ({validation.sectionScores.length})
        </button>
        {showSections && (
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
            {validation.sectionScores.map((s) => {
              const t = scoreTone(s.score);
              return (
                <div key={s.title} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px]">
                  <span className={cx('truncate', s.present ? 'text-slate-300' : 'text-rose-200')}>{s.title}</span>
                  <span className={cx('tabular-nums shrink-0 font-medium', s.present ? t.text : 'text-rose-200')}>{s.present ? s.score : 'Missing'}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="text-[11px] text-slate-500 flex items-start gap-1.5">
        <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        <span>
          Scoring rubric (100 points): {validation.rubric.map((r) => `${r.label} ${r.weight}`).join(' · ')}. AI output can still be wrong; verify versions, prices and service limits yourself.
        </span>
      </div>
    </div>
  );
}

function IdeaAnalysisPanel({ analysis }: { analysis: IdeaAnalysis }) {
  const [open, setOpen] = useState(false);
  const rows: Array<[string, string]> = [
    ['Category', `${analysis.categoryLabel} — ${analysis.purpose}`],
    ['Target users', analysis.targetUsers.join(', ')],
    ['User roles', analysis.userRoles.join(', ')],
    ['Platform', analysis.platform.join(', ')],
    ['Expected scale', analysis.scale],
    ['Complexity', analysis.complexity],
    ['Mentioned requirements', analysis.userMentions.length ? analysis.userMentions.join(', ') : 'None explicitly mentioned'],
    ['Constraints', analysis.constraints.length ? analysis.constraints.join('; ') : 'None stated'],
  ];
  return (
    <Card className="p-4">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full flex items-center justify-between gap-2 text-left">
        <span className="flex items-center gap-2 text-sm font-semibold text-charcoal"><ListTree className="w-4 h-4 text-slate-400" /> Requirement analysis before generation</span>
        {open ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
      </button>
      {open && (
        <div className="mt-3 space-y-2.5">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
            {rows.map(([k, v]) => (
              <div key={k}>
                <dt className="text-[10px] uppercase tracking-wide text-slate-500">{k}</dt>
                <dd className="text-slate-300 mt-0.5 break-words leading-relaxed">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="rounded-xl border border-line bg-ink-950 p-3">
            <div className="text-[11px] font-medium text-charcoal">Assumptions made from your idea</div>
            <ul className="mt-1.5 space-y-1 text-[11px] text-slate-400 list-disc pl-4">
              {analysis.assumptions.map((a, i) => <li key={i}>{a}</li>)}
            </ul>
          </div>
          {analysis.missing.length > 0 && (
            <div className="text-[11px] text-slate-400">
              <span className="text-amber-200 font-medium">Not provided (handled as assumptions):</span> {analysis.missing.join('; ')}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function SectionCard({ section, index, expanded, onToggle }: { section: Section; index: number; expanded: boolean; onToggle: () => void }) {
  const { toast } = useApp();
  async function copySection() {
    const ok = await copyText(`${section.heading}\n\n${section.body}`);
    toast(ok ? 'Section copied.' : 'Copy failed. Select the text manually.', ok ? 'success' : 'error');
  }
  return (
    <div id={section.id} className="scroll-mt-24 rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(23,23,23,0.04)]">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-line">
        <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex items-center gap-2 min-w-0 flex-1 text-left">
          {expanded ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
          <span className="font-display text-[1.02rem] font-semibold text-charcoal truncate">{section.heading}</span>
        </button>
        <button type="button" onClick={copySection} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] text-slate-400 hover:text-charcoal hover:bg-ink-800 shrink-0" title={`Copy section ${index + 1}`} aria-label={`Copy section ${section.heading}`}>
          <ClipboardCopy className="w-3.5 h-3.5" /> Copy
        </button>
      </div>
      {expanded && (
        <div className="p-4 sm:p-6">
          <div className="md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{section.body || '_No content._'}</ReactMarkdown></div>
        </div>
      )}
    </div>
  );
}

export function BlueprintView({
  result, busy, onTransform, onSavedChange, onOutputChange,
}: {
  result: BlueprintResultData;
  busy: boolean;
  onTransform: (action: TransformAction) => void;
  onSavedChange: (saved: boolean) => void;
  onOutputChange: (output: string) => void;
}) {
  const { toast } = useApp();
  const tts = useTts();
  const { output, meta, promptId } = result;
  const [saved, setSaved] = useState(result.isSaved);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(output);
  const [savingEdit, setSavingEdit] = useState(false);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [showQuality, setShowQuality] = useState(true);
  const navRef = useRef<HTMLDivElement>(null);

  const { preamble, sections } = useMemo(() => splitMarkdownSections(output), [output]);
  const validation = meta?.validation;
  const analysis = meta?.analysis;
  const repair = meta?.repair;

  useEffect(() => { setSaved(result.isSaved); }, [result.isSaved, promptId]);
  useEffect(() => { setDraft(output); setEditing(false); }, [output]);
  useEffect(() => () => tts.stop(), [tts.stop]);
  useEffect(() => { setCollapsed(new Set()); setQuery(''); }, [promptId, output]);

  const visibleSections = query.trim()
    ? sections.filter((s) => s.heading.toLowerCase().includes(query.trim().toLowerCase()) || s.body.toLowerCase().includes(query.trim().toLowerCase()))
    : sections;

  async function handleCopyBlueprint() {
    const ok = await copyText(output);
    if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1600); toast('Full blueprint copied.', 'success'); }
    else toast('Copy failed. Select the text manually.', 'error');
  }

  function handleExport() {
    const name = `promptiq-blueprint-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`;
    downloadMarkdown(name, output);
    toast('Markdown file exported.', 'success');
  }

  async function handleSaveToggle() {
    if (!promptId) { toast('This blueprint is not stored yet. Generate it again to save it.', 'error'); return; }
    setSaving(true);
    try {
      const res = await api.put<{ item: PromptItem }>(`/prompts/${promptId}`, { isSaved: !saved });
      setSaved(res.item.isSaved);
      onSavedChange(res.item.isSaved);
      toast(res.item.isSaved ? 'Saved to Saved Prompts.' : 'Removed from Saved Prompts.', 'success');
    } catch (err: any) {
      toast(err?.message || 'Could not save the blueprint.', 'error');
    } finally { setSaving(false); }
  }

  async function applyEdit() {
    const next = draft.trim();
    if (!next) { toast('Blueprint cannot be empty.', 'error'); return; }
    if (next === output) { setEditing(false); return; }
    if (promptId) {
      setSavingEdit(true);
      try { await api.put(`/prompts/${promptId}`, { output: next }); }
      catch (err: any) { setSavingEdit(false); toast(err?.message || 'Could not save the edit.', 'error'); return; }
      setSavingEdit(false);
    }
    onOutputChange(next);
    setEditing(false);
    toast('Edit saved. The previous version is kept in history.', 'success');
  }

  function jumpTo(id: string) {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function toggleAll(expand: boolean) {
    setCollapsed(expand ? new Set() : new Set(sections.map((s) => s.id)));
  }

  const transforms: Array<{ action: TransformAction; label: string; icon: typeof RefreshCw }> = [
    { action: 'regenerate', label: 'Regenerate', icon: RefreshCw },
    { action: 'improve', label: 'Improve', icon: Wand2 },
    { action: 'detailed', label: 'More Detailed', icon: ListPlus },
    { action: 'simplify', label: 'Simplify', icon: Minimize2 },
  ];

  return (
    <div className="space-y-5 fade-up">
      {/* Action bar */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-1.5 px-3 sm:px-4 py-3 border-b border-line bg-ink-950/70">
          <Button size="sm" variant="ghost" onClick={handleCopyBlueprint} title="Copy the complete blueprint">
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />} Copy Blueprint
          </Button>
          {editing ? (
            <>
              <Button size="sm" variant="primary" onClick={applyEdit} loading={savingEdit}><Check className="w-3.5 h-3.5" /> Apply Edit</Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={savingEdit}>Cancel</Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => { setDraft(output); setEditing(true); }} disabled={busy}><Wand2 className="w-3.5 h-3.5" /> Edit</Button>
          )}
          {transforms.map(({ action, label, icon: Icon }) => (
            <Button key={action} size="sm" variant="ghost" onClick={() => onTransform(action)} disabled={busy || editing} title={label}>
              {busy ? <Clock className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />} {label}
            </Button>
          ))}
          <Button size="sm" variant="ghost" onClick={handleSaveToggle} loading={saving} disabled={editing} title={saved ? 'Remove from saved' : 'Save blueprint'}>
            {saved ? <BookmarkCheck className="w-3.5 h-3.5 text-olive" /> : <Bookmark className="w-3.5 h-3.5" />} {saved ? 'Saved' : 'Save'}
          </Button>
          <Button size="sm" variant="ghost" onClick={handleExport} disabled={editing}><Download className="w-3.5 h-3.5" /> Export MD</Button>
          <div className="flex items-center gap-1 ml-auto">
            {tts.speaking ? (
              <Button size="sm" variant="secondary" onClick={tts.stop}><Square className="w-3.5 h-3.5" /> Stop Reading</Button>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => tts.speak(output)} disabled={editing || busy} title="Read the blueprint aloud"><Volume2 className="w-3.5 h-3.5" /> Read Aloud</Button>
            )}
          </div>
        </div>

        {/* Meta strip */}
        <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-2.5 text-[11px] text-slate-400">
          <Badge className="bg-charcoal text-white border-charcoal">Project Architect</Badge>
          {meta?.model && <Badge><Cpu className="w-3 h-3" /> {meta.model}</Badge>}
          {meta?.provider && <Badge>{meta.provider}</Badge>}
          {meta?.level && <Badge>{meta.level === 'advanced' ? 'Professional mode' : 'Beginner mode'}</Badge>}
          <Badge>{sections.length} sections</Badge>
          {validation && (
            <Badge className={cx('border', scoreTone(validation.score).ring, 'bg-transparent')}>
              <Gauge className="w-3 h-3" /> Quality {validation.score}/100
            </Badge>
          )}
          {meta?.skills?.slice(0, 4).map((s) => <Badge key={s} className="hidden sm:inline-flex">{s}</Badge>)}
        </div>
      </Card>

      {editing && (
        <Card className="p-4">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="w-full min-h-[360px] rounded-lg bg-white border border-ink-600 p-3 text-sm text-charcoal font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#85866a]/50"
            aria-label="Edit blueprint Markdown"
          />
          <p className="text-[11px] text-slate-500 mt-2">Markdown is supported. Applying the edit stores the previous version so you can restore it from history.</p>
        </Card>
      )}

      {/* Idea analysis */}
      {analysis && <IdeaAnalysisPanel analysis={analysis} />}

      {/* Quality report */}
      {validation && (
        <Card className="p-4 sm:p-5">
          <button type="button" onClick={() => setShowQuality((v) => !v)} className="w-full flex items-center justify-between gap-2 text-left mb-3">
            <span className="flex items-center gap-2 text-sm font-semibold text-charcoal"><Gauge className="w-4 h-4 text-slate-400" /> Validation & quality report</span>
            {showQuality ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
          </button>
          {showQuality && <QualityPanel validation={validation} repair={repair} analysis={analysis} />}
        </Card>
      )}

      {/* Section navigation + controls */}
      {sections.length > 0 && (
        <Card className="p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-2 mb-2.5">
            <span className="text-xs font-semibold text-charcoal">Blueprint sections</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter sections…"
              aria-label="Filter sections"
              className="ml-auto w-40 sm:w-56 rounded-lg border border-ink-600 bg-white px-2.5 py-1.5 text-xs text-charcoal placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#85866a]/50"
            />
            <div className="flex gap-1">
              <button type="button" onClick={() => toggleAll(true)} className="text-[11px] rounded-lg border border-line bg-ink-950 hover:bg-ink-800 px-2 py-1.5 text-slate-300">Expand all</button>
              <button type="button" onClick={() => toggleAll(false)} className="text-[11px] rounded-lg border border-line bg-ink-950 hover:bg-ink-800 px-2 py-1.5 text-slate-300">Collapse all</button>
            </div>
          </div>
          <div ref={navRef} className="flex gap-1.5 overflow-x-auto pb-1.5 -mx-1 px-1" aria-label="Section navigation">
            {sections.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => { setCollapsed((prev) => { const n = new Set(prev); n.delete(s.id); return n; }); window.setTimeout(() => jumpTo(s.id), 30); }}
                className="shrink-0 max-w-[220px] truncate rounded-full border border-line bg-ink-950 hover:bg-ink-800 hover:border-ink-600 px-2.5 py-1 text-[11px] text-slate-400 hover:text-charcoal"
                title={s.heading}
              >
                {String(i + 1).padStart(2, '0')} · {s.heading.replace(/^\d+\s*[.)]\s*/, '')}
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* Sections */}
      {sections.length === 0 && !editing ? (
        <Card className="p-5">
          <div className="md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{output}</ReactMarkdown></div>
        </Card>
      ) : (
        <div className="space-y-3">
          {preamble && !editing && (
            <Card className="p-4"><div className="md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{preamble}</ReactMarkdown></div></Card>
          )}
          {visibleSections.length === 0 && (
            <Card className="p-6 text-center text-sm text-slate-500">No section matches “{query}”. Clear the filter to see all sections.</Card>
          )}
          {visibleSections.map((s) => (
            <SectionCard
              key={s.id}
              section={s}
              index={sections.indexOf(s)}
              expanded={!collapsed.has(s.id)}
              onToggle={() => setCollapsed((prev) => { const n = new Set(prev); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })}
            />
          ))}
        </div>
      )}

      {busy && (
        <div className="text-xs text-slate-400 flex items-center gap-2">
          <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-400 border-t-transparent animate-spin inline-block" />
          Working on the new version. This can take 30–120 seconds for 34 sections.
        </div>
      )}

      {promptId && (
        <p className="text-[11px] text-slate-500">
          Stored in history as #{promptId}. Every transform keeps the original requirement and saves the previous version. Reopen it later from Prompt History or Saved Prompts. {saved ? `Saved ${formatDate(new Date().toISOString())}.` : ''}
        </p>
      )}
    </div>
  );
}
