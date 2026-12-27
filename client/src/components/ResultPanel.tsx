import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Copy, Pencil, RefreshCw, Wand2, ListPlus, Minimize2, Bookmark, BookmarkCheck, Download,
  Volume2, Square, Pause, Play, Check, X, ShieldAlert, Cpu, Languages, Wrench, CircleCheck,
} from 'lucide-react';
import { api, type PromptItem, type ResultMeta } from '../lib/api';
import { copyText, downloadTxt } from '../lib/format';
import { useApp } from '../context/AppContext';
import { useTts } from '../hooks/useTts';
import { demoUpdate } from '../lib/demo';
import { Alert, Badge, Button, Card, Spinner } from './ui';

export type TransformAction = 'regenerate' | 'improve' | 'detailed' | 'simplify';

interface Props {
  output: string;
  meta?: ResultMeta | null;
  promptId?: number | null;
  isSaved?: boolean;
  busy?: boolean;
  onBusyAction?: (action: TransformAction) => void;
  onOutputChange?: (text: string) => void;
  onSavedChange?: (saved: boolean) => void;
  moduleLabel?: string;
}

export function ResultPanel({
  output, meta, promptId = null, isSaved = false, busy = false,
  onBusyAction, onOutputChange, onSavedChange, moduleLabel,
}: Props) {
  const { toast, staticPreview } = useApp();
  const tts = useTts();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(output);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(isSaved);
  const [copied, setCopied] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const stopTts = tts.stop;
  useEffect(() => { setDraft(output); setEditing(false); }, [output]);
  useEffect(() => { setSaved(isSaved); }, [isSaved]);
  useEffect(() => () => { stopTts(); }, [stopTts]); // stop speech when the panel unmounts

  const quality = meta?.quality;
  const scoreColor = useMemo(() => {
    if (!quality) return '';
    if (quality.score >= 90) return 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10';
    if (quality.score >= 70) return 'text-amber-300 border-amber-500/30 bg-amber-500/10';
    return 'text-rose-300 border-rose-500/30 bg-rose-500/10';
  }, [quality]);

  async function handleCopy() {
    const ok = await copyText(output);
    if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1600); toast('Copied to clipboard.', 'success'); }
    else toast('Copy failed. Select the text and copy it manually.', 'error');
  }

  function handleExport() {
    const name = `${moduleLabel || 'promptiq'}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`;
    downloadTxt(name, output);
    toast('TXT file exported.', 'success');
  }

  async function handleSaveToggle() {
    if (!promptId) { toast('This result is not stored yet. Generate it again to save it.', 'error'); return; }
    setSaving(true);
    try {
      if (staticPreview) {
        const res = demoUpdate(promptId, { isSaved: !saved });
        if (!res) { toast('This demo item was not found in browser storage.', 'error'); return; }
        setSaved(res.item.isSaved);
        onSavedChange?.(res.item.isSaved);
        toast(res.item.isSaved ? 'Saved in this browser.' : 'Removed from Saved Prompts.', 'success');
        return;
      }
      const res = await api.put<{ item: PromptItem }>(`/prompts/${promptId}`, { isSaved: !saved });
      setSaved(res.item.isSaved);
      onSavedChange?.(res.item.isSaved);
      toast(res.item.isSaved ? 'Saved to your Saved Prompts.' : 'Removed from Saved Prompts.', 'success');
    } catch (err: any) {
      toast(err?.message || 'Could not save the prompt.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function startEdit() {
    setDraft(output);
    setEditing(true);
  }

  async function applyEdit() {
    const next = draft.trim();
    if (!next) { toast('Output cannot be empty.', 'error'); return; }
    if (next === output) { setEditing(false); return; }
    if (promptId) {
      setSavingEdit(true);
      try {
        if (staticPreview) demoUpdate(promptId, { output: next });
        else await api.put(`/prompts/${promptId}`, { output: next });
      } catch (err: any) {
        setSavingEdit(false);
        toast(err?.message || 'Could not save the edit.', 'error');
        return;
      }
      setSavingEdit(false);
    }
    onOutputChange?.(next);
    setEditing(false);
    toast('Edit saved. The previous version is kept in history.', 'success');
  }

  const toolButtons: Array<{ action: TransformAction; label: string; icon: typeof RefreshCw }> = [
    { action: 'regenerate', label: 'Regenerate', icon: RefreshCw },
    { action: 'improve', label: 'Improve', icon: Wand2 },
    { action: 'detailed', label: 'More Detailed', icon: ListPlus },
    { action: 'simplify', label: 'Simplify', icon: Minimize2 },
  ];

  return (
    <Card className="overflow-hidden fade-up">
      {/* Action bar */}
      <div className="flex flex-wrap items-center gap-1.5 px-3 sm:px-4 py-3 border-b border-line bg-ink-950/70">
        <Button size="sm" variant="ghost" onClick={handleCopy} title="Copy full output">
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />} Copy
        </Button>
        {editing ? (
          <>
            <Button size="sm" variant="primary" onClick={applyEdit} loading={savingEdit}><Check className="w-3.5 h-3.5" /> Apply Edit</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={savingEdit}><X className="w-3.5 h-3.5" /> Cancel</Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={startEdit} disabled={busy}><Pencil className="w-3.5 h-3.5" /> Edit</Button>
        )}
        {onBusyAction && toolButtons.map(({ action, label, icon: Icon }) => (
          <Button key={action} size="sm" variant="ghost" onClick={() => onBusyAction(action)} disabled={busy || editing} title={label}>
            {busy ? <Spinner className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />} {label}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={handleSaveToggle} loading={saving} disabled={editing} title={saved ? 'Remove from saved' : 'Save prompt'}>
          {saved ? <BookmarkCheck className="w-3.5 h-3.5 text-accent-400" /> : <Bookmark className="w-3.5 h-3.5" />} {saved ? 'Saved' : 'Save'}
        </Button>
        <Button size="sm" variant="ghost" onClick={handleExport} disabled={editing}><Download className="w-3.5 h-3.5" /> Export TXT</Button>
        <div className="flex items-center gap-1 ml-auto">
          {tts.speaking ? (
            <>
              {tts.paused
                ? <Button size="sm" variant="secondary" onClick={tts.resume} title="Resume speaking"><Play className="w-3.5 h-3.5" /> Resume</Button>
                : <Button size="sm" variant="secondary" onClick={tts.pause} title="Pause speaking"><Pause className="w-3.5 h-3.5" /> Pause</Button>}
              <Button size="sm" variant="secondary" onClick={tts.stop} title="Stop speaking"><Square className="w-3.5 h-3.5" /> Stop</Button>
            </>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => tts.speak(output)} disabled={editing} title={`Read aloud (${tts.engine === 'server' ? 'neural TTS' : tts.engine === 'browser' ? 'browser voice' : 'not available'})`}>
              <Volume2 className="w-3.5 h-3.5" /> Read Aloud
            </Button>
          )}
        </div>
      </div>

      {/* Meta strip */}
      {(meta || moduleLabel) && (
        <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-2.5 border-b border-ink-700/50 text-[11px] text-slate-400">
          {moduleLabel && <Badge className="bg-ink-800 text-slate-300 border-ink-600">{moduleLabel}</Badge>}
          {meta?.intent?.label && <Badge className="bg-brand-500/10 text-brand-200 border-brand-500/25">Intent: {meta.intent.label}</Badge>}
          {meta?.model && <Badge className="bg-ink-800 text-slate-300 border-ink-600"><Cpu className="w-3 h-3" /> {meta.model}</Badge>}
          {meta?.provider && <Badge className="bg-ink-800 text-slate-300 border-ink-600">{meta.provider}</Badge>}
          {meta?.skills && meta.skills.length > 0 && (
            <span className="inline-flex items-center gap-1 flex-wrap">
              <Wrench className="w-3 h-3" />
              {meta.skills.map((s) => <Badge key={s} className="bg-ink-800 text-slate-300 border-ink-600">{s}</Badge>)}
            </span>
          )}
          {meta?.language && meta.language !== 'auto' && <Badge className="bg-ink-800 text-slate-300 border-ink-600"><Languages className="w-3 h-3" /> {meta.language}</Badge>}
          {quality && (
            <Badge className={`${scoreColor}`} title="Rule-based quality check score">
              <CircleCheck className="w-3 h-3" /> Quality {quality.score}/100
            </Badge>
          )}
        </div>
      )}

      {/* Quality notes */}
      {quality && ((quality.issues && quality.issues.length > 0) || (quality.missingInfo && quality.missingInfo.length > 0)) && (
        <div className="px-3 sm:px-4 py-2.5 border-b border-ink-700/50 space-y-1.5 bg-ink-950/70">
          {quality.missingInfo && quality.missingInfo.length > 0 && (
            <div className="text-[11px] text-amber-200/90 flex items-start gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>Missing details: {quality.missingInfo.join(', ')}. These were filled with stated assumptions — check the Limitations section.</span>
            </div>
          )}
          {quality.issues.map((iss, i) => (
            <div key={i} className={`text-[11px] flex items-start gap-1.5 ${iss.level === 'warning' ? 'text-amber-200/90' : 'text-slate-400'}`}>
              <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{iss.message}</span>
            </div>
          ))}
          {quality.unverifiedClaims && (
            <div className="text-[11px] text-slate-400">AI output can be wrong. Time-sensitive facts are marked UNVERIFIED — check official sources.</div>
          )}
        </div>
      )}

      {/* Body */}
      <div className="p-4 sm:p-6">
        {editing ? (
          <div>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full min-h-[360px] rounded-lg bg-white border border-ink-600 p-3 text-sm text-slate-100 font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand-400/60"
              aria-label="Edit output"
            />
            <p className="text-[11px] text-slate-500 mt-2">Markdown is supported. Applying the edit stores the previous version so you can restore it from history.</p>
          </div>
        ) : (
          <div className="md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{output}</ReactMarkdown></div>
        )}
        {busy && (
          <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
            <Spinner className="w-3.5 h-3.5" /> Working on the new version…
          </div>
        )}
      </div>
    </Card>
  );
}

/** Small helper for pages to show the "not configured" notice with a link to settings. */
export function SetupNeeded({ message }: { message: string }) {
  return (
    <Alert kind="warning">
      <span>{message} </span>
      <Link to="/settings" className="underline font-medium">Open API Settings</Link>
    </Alert>
  );
}

