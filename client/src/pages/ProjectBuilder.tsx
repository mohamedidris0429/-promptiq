import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Hammer, Play, Pause, RotateCcw, XCircle, Download, FileCode, Terminal, Bug, ShieldAlert,
  CheckCircle2, Circle, Loader2, MinusCircle, Info, Trash2, Smartphone, Globe2, ListChecks, Clock, Eye, Compass,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Alert, Badge, Button, Card, PageHeader, Select, TextArea, cx } from '../components/ui';

interface BuilderJob {
  id: number; title: string; idea: string; constraints: string; level: string; status: string;
  error?: string | null; model?: string | null; providerName?: string | null;
  createdAt: string; updatedAt: string; workDir: string; archivePath?: string | null;
  targets: { android?: boolean; deploy?: boolean };
  analysis: {
    category?: string; categoryLabel?: string; purpose?: string; targetUsers?: string[]; userRoles?: string[];
    workflows?: string[]; functionalRequirements?: Array<{ name: string; priority: string }>;
    assumptions?: string[]; missing?: string[]; constraints?: string[];
  };
  plan: {
    title?: string; summary?: string; problem?: string; pages?: string[]; platform?: string[];
    features?: { essential?: string[]; recommended?: string[]; advanced?: string[]; future?: string[] };
    backendRequired?: boolean; databaseRequired?: boolean; authRequired?: boolean;
    stack?: { frontend?: string; backend?: string; database?: string; testing?: string; why?: string };
    architecture?: { type?: string; components?: string[]; dataFlow?: string; api?: string[] };
    security?: string[]; testingPlan?: string[]; assumptions?: string[]; optionalQuestions?: string[];
    android?: { requested?: boolean; approach?: string; appId?: string; appName?: string; version?: string; requirements?: string[] };
    deployment?: { required?: boolean; method?: string; steps?: string[] };
  };
  result: {
    status?: string; reasons?: string[];
    tests?: { ran?: boolean; ok?: boolean; passed?: number | null; failed?: number | null; exitCode?: number; commands?: Array<{ label: string; ok: boolean; code: number }>; errors?: string[] };
    android?: {
      requested?: boolean; status?: string; detail?: string; apkPath?: string; appId?: string; appName?: string; version?: string;
      missing?: string[]; buildType?: string; fileName?: string; size?: number; sha256?: string; verified?: boolean; installSteps?: string[];
    };
    deploy?: { requested?: boolean; status?: string; detail?: string; url?: string };
    files?: number; archive?: { path: string; size: number; format?: string; fileName?: string } | null; apk?: { path: string } | null;
    notes?: string[]; generatedAt?: string;
  };
}
interface BuilderStep { idx: number; key: string; title: string; status: string; detail: string; attempts: number; started_at: string | null; finished_at: string | null }
interface BuilderFile { path: string; kind: string; size: number; updated_at: string }
interface BuilderBug { id: number; description: string; root_cause: string; component: string; file_modified: string; fix: string; test_used: string; status: string; created_at: string }
interface BuilderLog { id: number; ts: string; level: string; step_key: string; message: string }
interface BuilderArtifact { id: number; kind: string; label: string; size: number; createdAt: string }
interface BuilderDetails { job: BuilderJob; steps: BuilderStep[]; files: BuilderFile[]; bugs: BuilderBug[]; artifacts: BuilderArtifact[]; logs: BuilderLog[] }
interface JobListItem { id: number; title: string; idea: string; status: string; createdAt: string }
interface Capabilities {
  node: string | null; platform: string;
  android: { ready: boolean; java: string | null; adb: string | null; androidHome: string | null; missing: string[] };
  deployment: { anyConfigured: boolean; vercel: boolean };
  archivers: { tar: boolean; zip?: boolean };
}

const EXAMPLES = [
  'I want to create a To-Do App.',
  'Create a student management system.',
  'I want a personal portfolio website.',
  'Make a college attendance app.',
  'Create a billing application.',
];

const STATUS_STYLE: Record<string, string> = {
  awaiting_approval: 'border-amber-500/40 bg-amber-500/10 text-amber-800',
  queued: 'border-line bg-ink-950 text-slate-500',
  running: 'border-olive/50 bg-olive/10 text-olive',
  paused: 'border-amber-500/40 bg-amber-500/10 text-amber-800',
  cancelled: 'border-line bg-ink-950 text-slate-500',
  completed: 'border-emerald-600/40 bg-emerald-500/10 text-emerald-700',
  partial: 'border-amber-600/40 bg-amber-500/10 text-amber-800',
  failed: 'border-rose-500/40 bg-rose-500/10 text-rose-700',
  blocked: 'border-amber-600/40 bg-amber-500/10 text-amber-800',
};
const STATUS_LABEL: Record<string, string> = {
  awaiting_approval: 'Waiting for approval', queued: 'Queued', running: 'Running', paused: 'Paused', cancelled: 'Cancelled',
  completed: 'COMPLETE', partial: 'PARTIAL', failed: 'FAILED', blocked: 'BLOCKED',
};

function statusClass(status: string) {
  return STATUS_STYLE[status] || 'border-line bg-ink-950 text-slate-500';
}

function StepIcon({ status }: { status: string }) {
  if (status === 'done') return <CheckCircle2 className="w-4 h-4 text-olive shrink-0" />;
  if (status === 'running') return <Loader2 className="w-4 h-4 text-olive animate-spin shrink-0" />;
  if (status === 'failed') return <XCircle className="w-4 h-4 text-rose-600 shrink-0" />;
  if (status === 'blocked') return <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />;
  if (status === 'skipped') return <MinusCircle className="w-4 h-4 text-slate-400 shrink-0" />;
  return <Circle className="w-4 h-4 text-slate-300 shrink-0" />;
}

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function Section({ title, icon, children, defaultOpen = false, count }: { title: string; icon?: ReactNode; children: ReactNode; defaultOpen?: boolean; count?: number }) {
  const [open, setOpen] = useState(defaultOpen);
  // Data arrives after the first render; open the section when content appears.
  useEffect(() => { if (defaultOpen) setOpen(true); }, [defaultOpen]);
  return (
    <Card className="overflow-hidden">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-ink-950/50 transition-colors">
        <span className="flex items-center gap-2 text-sm font-semibold text-charcoal min-w-0">
          {icon}
          <span className="truncate">{title}</span>
          {typeof count === 'number' && <span className="text-xs font-normal text-slate-500">({count})</span>}
        </span>
        <span className="text-xs text-slate-400 shrink-0">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && <div className="px-4 pb-4 border-t border-line pt-3">{children}</div>}
    </Card>
  );
}

export default function ProjectBuilderPage() {
  const { toast, status: aiStatus, staticPreview } = useApp();
  const [idea, setIdea] = useState('');
  const [constraints, setConstraints] = useState('');
  const [showConstraints, setShowConstraints] = useState(false);
  const [level, setLevel] = useState<'beginner' | 'advanced'>('beginner');
  const [wantAndroid, setWantAndroid] = useState(true);
  const [wantDeploy, setWantDeploy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [actionBusy, setActionBusy] = useState('');
  const [error, setError] = useState('');
  const [details, setDetails] = useState<BuilderDetails | null>(null);
  const [jobs, setJobs] = useState<JobListItem[]>([]);
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [openFile, setOpenFile] = useState<{ path: string; content: string; kind: string } | null>(null);
  const [fileLoading, setFileLoading] = useState('');
  const [deleteArmed, setDeleteArmed] = useState(false);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const activeJobId = details?.job.id ?? null;
  const activeStatus = details?.job.status || '';
  const isActive = ['queued', 'running', 'cancelling'].includes(activeStatus);

  const loadJobs = useCallback(async () => {
    try {
      const res = await api.get<{ jobs: JobListItem[] }>('/builder/jobs');
      setJobs(res.jobs || []);
    } catch { /* sidebar list is optional */ }
  }, []);

  const loadJob = useCallback(async (id: number, quiet = false) => {
    try {
      const res = await api.get<BuilderDetails>(`/builder/jobs/${id}`);
      setDetails(res);
    } catch (err) {
      if (!quiet) setError(err instanceof ApiError ? err.message : 'Could not load this build.');
    }
  }, []);

  useEffect(() => {
    if (staticPreview) return; // no backend on the published site
    api.get<{ capabilities: Capabilities }>('/builder/capabilities').then((r) => setCaps(r.capabilities)).catch(() => { /* shown as unknown */ });
    loadJobs();
  }, [loadJobs, staticPreview]);

  // Real polling only while a job is active. No fake progress timers.
  useEffect(() => {
    if (!activeJobId || !isActive) return;
    const id = window.setInterval(() => { loadJob(activeJobId, true); }, 1500);
    return () => window.clearInterval(id);
  }, [activeJobId, isActive, loadJob]);

  // Refresh the list when a job reaches a terminal state.
  useEffect(() => {
    if (activeJobId && activeStatus && !isActive) loadJobs();
  }, [activeJobId, activeStatus, isActive, loadJobs]);

  useEffect(() => { setDeleteArmed(false); setOpenFile(null); setError(''); }, [activeJobId]);

  useEffect(() => {
    if (activeStatus === 'running') logEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [details?.logs?.length, activeStatus]);

  async function createJob() {
    if (!idea.trim() || creating) return;
    setCreating(true);
    setError('');
    try {
      const res = await api.post<BuilderDetails>('/builder/jobs', {
        idea: idea.trim(), constraints: constraints.trim(), level,
        targets: { android: wantAndroid, deploy: wantDeploy },
      });
      setDetails(res);
      loadJobs();
      toast('Build plan created. Review it and approve to start coding.', 'success');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not create the build plan.';
      setError(msg);
      toast(msg, 'error');
    } finally {
      setCreating(false);
    }
  }

  async function runAction(action: 'approve' | 'pause' | 'resume' | 'cancel' | 'retry') {
    if (!activeJobId || actionBusy) return;
    setActionBusy(action);
    setError('');
    try {
      const res = await api.post<BuilderDetails>(`/builder/jobs/${activeJobId}/${action}`);
      setDetails(res);
      loadJobs();
      if (action === 'approve') toast('Build started. Stages update from real results.', 'success');
      if (action === 'retry') toast('Retrying unfinished stages.', 'info');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : `Could not ${action} this build.`;
      setError(msg);
      toast(msg, 'error');
    } finally {
      setActionBusy('');
      loadJob(activeJobId, true);
    }
  }

  async function removeJob() {
    if (!activeJobId) return;
    if (!deleteArmed) { setDeleteArmed(true); return; }
    setActionBusy('delete');
    try {
      await api.del(`/builder/jobs/${activeJobId}`);
      setDetails(null);
      setDeleteArmed(false);
      loadJobs();
      toast('Build job and its folder were deleted.', 'success');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not delete this job.', 'error');
    } finally {
      setActionBusy('');
    }
  }

  async function viewFile(path: string) {
    if (!activeJobId) return;
    setFileLoading(path);
    try {
      const res = await api.get<{ file: { path: string; content: string; kind: string } }>(`/builder/jobs/${activeJobId}/files?path=${encodeURIComponent(path)}`);
      setOpenFile(res.file);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not load the file.', 'error');
    } finally {
      setFileLoading('');
    }
  }

  const job = details?.job;
  const plan = job?.plan || {};
  const steps = details?.steps || [];
  // A stage counts as resolved when it finished, was skipped, failed or was blocked. Pending/running stages do not count.
  const finishedSteps = steps.filter((s) => ['done', 'skipped', 'failed', 'blocked'].includes(s.status)).length;
  const result = job?.result || {};
  const resultStatus = result.status || '';
  const planReady = job?.status === 'awaiting_approval';
  const apkArtifact = (details?.artifacts || []).find((a) => a.kind === 'apk');
  const archiveExt = result.archive?.format === 'tar.gz' ? 'tar.gz' : 'zip';

  // The published static site has no backend, so the Builder cannot run here.
  if (staticPreview) {
    return (
      <div className="space-y-6">
        <PageHeader
          icon={<Hammer className="w-5 h-5" />}
          title="AI Project Builder"
          subtitle="One idea becomes a planned, coded and tested project, with a real source archive and APK."
        />
        <Card className="p-6 sm:p-8 text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-ink-950 border border-line flex items-center justify-center mb-4">
            <Hammer className="w-5 h-5 text-slate-400" />
          </div>
          <h2 className="font-display text-xl font-semibold text-charcoal">This tool runs in the local desktop app only</h2>
          <p className="text-sm text-slate-500 mt-2 max-w-xl mx-auto leading-relaxed">
            The AI Project Builder writes real files, runs tests and builds Android APKs on your computer. The published website has no backend, so this tool is switched off here.
          </p>
          <p className="text-sm text-slate-500 mt-2 max-w-xl mx-auto leading-relaxed">
            On this site, use <strong className="text-charcoal">Project Architect</strong> for a full engineering blueprint, or <strong className="text-charcoal">Prompt Generator</strong> for a ready-to-use prompt.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Link to="/architect" className="inline-flex items-center gap-2 rounded-xl bg-softblack hover:bg-[#2d2d2d] px-4 py-2.5 text-sm font-medium text-white transition-colors">
              <Compass className="w-4 h-4" /> Open Project Architect
            </Link>
            <Link to="/" className="inline-flex items-center gap-2 rounded-xl border border-ink-600 bg-white hover:bg-[#fbfaf7] px-4 py-2.5 text-sm font-medium text-charcoal transition-colors">
              Back to Home
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Hammer className="w-5 h-5" />}
        title="AI Project Builder"
        subtitle="Describe your idea in one line. Approve the plan, and PROMPTIQ writes real files, runs real tests, fixes failures, and delivers the source archive and a verified Android APK when this machine can build them. Blocked stages are always shown as blocked."
      />

      {/* Capabilities: real environment detection */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
          <span className="font-semibold text-charcoal flex items-center gap-1.5"><Info className="w-3.5 h-3.5" /> This machine</span>
          <span className="inline-flex items-center gap-1.5"><span className={cx('w-1.5 h-1.5 rounded-full', caps?.node ? 'bg-emerald-600' : 'bg-rose-500')} /> Node.js {caps?.node || 'not found'}</span>
          <span className="inline-flex items-center gap-1.5"><span className={cx('w-1.5 h-1.5 rounded-full', (caps?.archivers?.zip || caps?.archivers?.tar) ? 'bg-emerald-600' : 'bg-amber-500')} /> Archive export {caps ? ((caps.archivers?.zip || caps.archivers?.tar) ? 'ready' : 'missing') : 'checking…'}</span>
          <span className="inline-flex items-center gap-1.5"><Smartphone className="w-3.5 h-3.5" /> Android APK toolchain: {caps ? (caps.android.ready ? 'ready' : 'not ready') : 'checking…'}</span>
          <span className="inline-flex items-center gap-1.5"><Globe2 className="w-3.5 h-3.5" /> Deployment token: {caps ? (caps.deployment.anyConfigured ? 'configured' : 'none') : 'checking…'}</span>
          {aiStatus && !aiStatus.route.configured && <span className="text-amber-700">No AI provider configured — add one in API Settings first.</span>}
        </div>
        {caps && !caps.android.ready && (
          <p className="mt-2 text-[11px] text-slate-500 leading-relaxed">
            Android APK builds stay BLOCKED until these are ready: {caps.android.missing.join('; ')}. No APK is offered without a real verified build.
          </p>
        )}
        <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
          Generated code runs with a clean environment. PROMPTIQ keys are never passed to it. Only server-defined build commands run.
        </p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="space-y-6 min-w-0">
          {/* Idea input */}
          <Card className="p-4 sm:p-5">
            <label htmlFor="builder-idea" className="block text-sm font-semibold text-charcoal mb-2">Your idea in one line</label>
            <TextArea
              id="builder-idea"
              rows={2}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder="For example: I want to create a To-Do App."
              onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') createJob(); }}
              maxLength={4000}
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {EXAMPLES.map((ex) => (
                <button key={ex} type="button" onClick={() => setIdea(ex)} className="text-[11px] rounded-full border border-line bg-ink-950 px-2.5 py-1 text-slate-500 hover:text-charcoal hover:border-ink-600 transition-colors">
                  {ex}
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-3 mt-4">
              <label className="block">
                <span className="block text-xs font-medium text-slate-500 mb-1.5">Code depth</span>
                <Select value={level} onChange={(e) => setLevel(e.target.value as 'beginner' | 'advanced')} aria-label="Code depth">
                  <option value="beginner">Beginner (simple, commented)</option>
                  <option value="advanced">Professional (fuller structure)</option>
                </Select>
              </label>
              <label className="flex items-start gap-2 text-xs text-slate-500 mt-5 sm:mt-6 cursor-pointer">
                <input type="checkbox" checked={wantAndroid} onChange={(e) => setWantAndroid(e.target.checked)} className="mt-0.5 accent-[#24231f]" />
                <span>Build Android APK after tests pass (needs Android SDK)</span>
              </label>
              <label className="flex items-start gap-2 text-xs text-slate-500 mt-5 sm:mt-6 cursor-pointer">
                <input type="checkbox" checked={wantDeploy} onChange={(e) => setWantDeploy(e.target.checked)} className="mt-0.5 accent-[#24231f]" />
                <span>Deploy website if a VERCEL_TOKEN exists on the server</span>
              </label>
            </div>
            <div className="mt-3">
              <button type="button" onClick={() => setShowConstraints((v) => !v)} className="text-xs text-olive hover:underline">
                {showConstraints ? 'Hide optional constraints' : 'Add optional constraints (platform, budget, users, tech)'}
              </button>
              {showConstraints && (
                <TextArea className="mt-2" rows={2} value={constraints} onChange={(e) => setConstraints(e.target.value)} placeholder="For example: web app first, free hosting only, 50 students, use SQLite" maxLength={2000} aria-label="Optional constraints" />
              )}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={createJob} loading={creating} disabled={!idea.trim()}>
                <ListChecks className="w-4 h-4" /> Create Build Plan
              </Button>
              <span className="text-[11px] text-slate-500">No code is written until you approve the plan.</span>
            </div>
          </Card>

          {error && <Alert kind="error" onClose={() => setError('')}>{error}</Alert>}

          {/* Job details */}
          {job && (
            <>
              <Card className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-semibold text-charcoal break-words">{job.title}</h2>
                      <span className={cx('inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium', statusClass(job.status))}>
                        {STATUS_LABEL[job.status] || job.status}
                      </span>
                      {job.providerName && <Badge>{job.providerName} / {job.model}</Badge>}
                    </div>
                    <p className="text-xs text-slate-500 mt-1 break-words">Idea: “{job.idea}”</p>
                    {job.constraints && <p className="text-xs text-slate-500 mt-0.5 break-words">Constraints: {job.constraints}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {planReady && <Button variant="primary" onClick={() => runAction('approve')} loading={actionBusy === 'approve'}><Play className="w-4 h-4" /> Approve Plan &amp; Start Build</Button>}
                    {isActive && <Button onClick={() => runAction('pause')} loading={actionBusy === 'pause'}><Pause className="w-4 h-4" /> Pause</Button>}
                    {job.status === 'paused' && <Button variant="primary" onClick={() => runAction('resume')} loading={actionBusy === 'resume'}><Play className="w-4 h-4" /> Resume</Button>}
                    {['awaiting_approval', 'queued', 'running', 'paused'].includes(job.status) && <Button variant="secondary" onClick={() => runAction('cancel')} loading={actionBusy === 'cancel'}><XCircle className="w-4 h-4" /> Cancel</Button>}
                    {['failed', 'partial', 'blocked', 'cancelled'].includes(job.status) && <Button variant="accent" onClick={() => runAction('retry')} loading={actionBusy === 'retry'}><RotateCcw className="w-4 h-4" /> Retry Unfinished Stages</Button>}
                    {!isActive && (
                      <Button variant={deleteArmed ? 'danger' : 'ghost'} onClick={removeJob} loading={actionBusy === 'delete'} title={deleteArmed ? 'Click again to delete the job and its files' : 'Delete job'}>
                        <Trash2 className="w-4 h-4" /> {deleteArmed ? 'Click again to delete' : 'Delete'}
                      </Button>
                    )}
                  </div>
                </div>
                {job.error && <div className="mt-3"><Alert kind={job.status === 'blocked' ? 'warning' : 'error'}>{job.error}</Alert></div>}
                {job.status === 'cancelled' && <p className="mt-3 text-xs text-slate-500">Build cancelled. Files written before cancelling were kept for review. Press Retry to run the unfinished stages.</p>}

                {/* Real progress: finished stages only */}
                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                    <span>Stages resolved: {finishedSteps} of {steps.length}</span>
                    <span className="tabular-nums">Last update: {new Date(job.updatedAt.replace(' ', 'T') + 'Z').toLocaleTimeString()}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-ink-800 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={finishedSteps} aria-label="Resolved stages">
                    <div className="h-full rounded-full bg-olive transition-all" style={{ width: `${steps.length ? (finishedSteps / steps.length) * 100 : 0}%` }} />
                  </div>
                </div>
              </Card>

              {/* Plan review */}
              <Card className="p-4 sm:p-5">
                <h3 className="text-sm font-semibold text-charcoal flex items-center gap-2 mb-2"><Eye className="w-4 h-4" /> What PROMPTIQ understood</h3>
                {job.analysis?.purpose && (
                  <div className="space-y-2 text-xs text-slate-600 leading-relaxed">
                    <p><span className="font-medium text-charcoal">Type:</span> {job.analysis.categoryLabel} — {job.analysis.purpose}</p>
                    <p><span className="font-medium text-charcoal">Users:</span> {(job.analysis.targetUsers || []).join(', ') || '—'} · <span className="font-medium text-charcoal">Roles:</span> {(job.analysis.userRoles || []).join(', ') || '—'}</p>
                    <p><span className="font-medium text-charcoal">Main workflows:</span> {(job.analysis.workflows || []).join(' · ') || '—'}</p>
                  </div>
                )}
                <div className="grid gap-4 md:grid-cols-2 mt-4 text-xs">
                  <div>
                    <div className="font-medium text-charcoal mb-1.5">Features</div>
                    {(['essential', 'recommended', 'advanced', 'future'] as const).map((k) => (
                      <div key={k} className="mb-2">
                        <div className="text-[11px] uppercase tracking-wide text-slate-400">{k}</div>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {(plan.features?.[k] || []).slice(0, k === 'essential' ? 20 : 6).map((f) => <span key={f} className="rounded-md border border-line bg-ink-950 px-1.5 py-0.5 text-[11px] text-slate-600">{f}</span>)}
                          {(plan.features?.[k] || []).length === 0 && <span className="text-slate-400">None planned</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2.5">
                    <div>
                      <div className="font-medium text-charcoal mb-1">Architecture and stack</div>
                      <p className="text-slate-600 leading-relaxed">{plan.architecture?.type}</p>
                      <p className="text-slate-600 leading-relaxed mt-1"><span className="font-medium">Frontend:</span> {plan.stack?.frontend}</p>
                      <p className="text-slate-600 leading-relaxed"><span className="font-medium">Backend:</span> {plan.stack?.backend}</p>
                      <p className="text-slate-600 leading-relaxed"><span className="font-medium">Database:</span> {plan.stack?.database}</p>
                      {!!plan.architecture?.api?.length && <p className="text-slate-600 leading-relaxed mt-1"><span className="font-medium">API:</span> {plan.architecture.api.join(', ')}</p>}
                    </div>
                    <div>
                      <div className="font-medium text-charcoal mb-1">Android plan</div>
                      <p className="text-slate-600 leading-relaxed">{plan.android?.requested ? `${plan.android.appName} · ${plan.android.appId} · v${plan.android.version} — ${plan.android.approach}` : 'Not requested for this build.'}</p>
                    </div>
                    <div>
                      <div className="font-medium text-charcoal mb-1">Deployment plan</div>
                      <p className="text-slate-600 leading-relaxed">{plan.deployment?.required ? `Requested. ${plan.deployment.method}` : 'Not requested. Manual steps are in the plan.'}</p>
                    </div>
                    <div>
                      <div className="font-medium text-charcoal mb-1">Assumptions ({plan.assumptions?.length || 0})</div>
                      <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                        {(plan.assumptions || []).slice(0, 5).map((a) => <li key={a}>{a}</li>)}
                      </ul>
                    </div>
                    {!!plan.optionalQuestions?.length && (
                      <div>
                        <div className="font-medium text-charcoal mb-1">Optional questions (you can skip these)</div>
                        <ul className="list-disc pl-4 text-slate-600 space-y-0.5">{plan.optionalQuestions.map((q) => <li key={q}>{q}</li>)}</ul>
                      </div>
                    )}
                  </div>
                </div>
                {planReady && (
                  <div className="mt-4 rounded-lg border border-line bg-ink-950 px-3 py-2 text-xs text-slate-500 flex items-start gap-2">
                    <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <span>Approving starts real code generation with your configured AI provider. This uses API tokens. You can pause, cancel or retry at any time.</span>
                  </div>
                )}
              </Card>

              {/* Workflow steps */}
              <Card className="p-4 sm:p-5">
                <h3 className="text-sm font-semibold text-charcoal mb-3">Build workflow</h3>
                <ol className="space-y-2.5">
                  {steps.map((s) => (
                    <li key={s.key} className="flex items-start gap-2.5">
                      <StepIcon status={s.status} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cx('text-sm', s.status === 'pending' ? 'text-slate-400' : 'text-charcoal font-medium')}>{s.idx + 1}. {s.title}</span>
                          <span className={cx('text-[10px] uppercase tracking-wide rounded px-1.5 py-0.5 border', s.status === 'done' ? 'border-emerald-600/30 text-emerald-700' : s.status === 'failed' ? 'border-rose-500/30 text-rose-700' : s.status === 'blocked' ? 'border-amber-600/30 text-amber-800' : s.status === 'skipped' ? 'border-line text-slate-400' : s.status === 'running' ? 'border-olive/40 text-olive' : 'border-line text-slate-400')}>
                            {s.status}
                          </span>
                          {s.attempts > 0 && s.key === 'debugging' && <span className="text-[10px] text-slate-400">repair attempts: {s.attempts}</span>}
                        </div>
                        {s.detail && <p className="text-xs text-slate-500 mt-0.5 break-words leading-relaxed">{s.detail}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              </Card>

              {/* Delivery center: Application / Source / Verification */}
              {resultStatus && (
                <Card className="p-4 sm:p-5" id="delivery-center">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm font-semibold text-charcoal flex items-center gap-2"><Download className="w-4 h-4" /> Delivery center</h3>
                    <span className={cx('inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium', resultStatus === 'COMPLETE' ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-700' : resultStatus === 'PARTIAL' ? 'border-amber-600/40 bg-amber-500/10 text-amber-800' : 'border-rose-500/40 bg-rose-500/10 text-rose-700')}>
                      {resultStatus}
                    </span>
                  </div>
                  <div className="grid gap-3 lg:grid-cols-3 text-xs">
                    {/* Application */}
                    <div className="rounded-xl border border-line p-4 space-y-3 min-w-0">
                      <div className="text-[11px] uppercase tracking-wide text-slate-400 font-semibold">Application</div>
                      {result.android?.requested && (apkArtifact ? (
                        <div className="space-y-2.5">
                          <div>
                            <div className="font-medium text-charcoal break-words">{result.android.appName || job.title}</div>
                            <div className="text-slate-500">Android app</div>
                          </div>
                          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-slate-600">
                            <dt>File</dt><dd className="font-mono text-[11px] break-all text-charcoal">{result.android.fileName || apkArtifact.label}</dd>
                            <dt>Size</dt><dd>{formatBytes(apkArtifact.size)}</dd>
                            <dt>Version</dt><dd>{result.android.version || '1.0.0'}</dd>
                            <dt>Build type</dt><dd>{result.android.buildType || 'debug'}</dd>
                            <dt>Build status</dt><dd className="text-emerald-700">{result.android.verified ? 'Verified APK' : 'Built'}</dd>
                          </dl>
                          <a className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-charcoal hover:bg-softblack px-3 py-2.5 text-sm font-medium text-white transition-colors" href={`/api/builder/jobs/${job.id}/artifacts/apk/download`} download>
                            <Download className="w-4 h-4" /> Download APK
                          </a>
                          <details className="text-slate-600">
                            <summary className="cursor-pointer text-[11px] font-medium text-charcoal">Installation instructions</summary>
                            <ol className="list-decimal pl-4 mt-1.5 space-y-0.5 leading-relaxed">
                              {(result.android.installSteps || [
                                'Copy the APK to your Android phone or tablet.',
                                'Open the APK file on the device. If Android asks, allow installs from this source.',
                                'Open the app from your app list.',
                              ]).map((s) => <li key={s}>{s}</li>)}
                            </ol>
                          </details>
                        </div>
                      ) : (
                        <div className="space-y-1.5 text-slate-600">
                          <div>Android APK: <span className="text-amber-800 font-medium">{result.android.status || 'not built'}</span></div>
                          <p className="leading-relaxed break-words">{result.android.detail}</p>
                          {!!result.android.missing?.length && <p className="text-slate-500">Missing: {result.android.missing.join('; ')}</p>}
                        </div>
                      ))}
                      {!result.android?.requested && <div className="text-slate-500">Android APK was not requested for this build.</div>}

                      <div className="pt-3 border-t border-line space-y-1.5 text-slate-600">
                        <div className="font-medium text-charcoal">Website</div>
                        {result.deploy?.status === 'done' && result.deploy.url ? (
                          <a className="text-olive underline break-all" href={result.deploy.url} target="_blank" rel="noreferrer">{result.deploy.url}</a>
                        ) : result.deploy?.requested ? (
                          <div className="leading-relaxed break-words">Deployment: <span className="text-amber-800 font-medium">{result.deploy.status}</span>. {result.deploy.detail}</div>
                        ) : (
                          <div>Live website URL: not requested. Deployment steps are in the Source section.</div>
                        )}
                      </div>
                    </div>

                    {/* Source */}
                    <div className="rounded-xl border border-line p-4 space-y-2.5 min-w-0">
                      <div className="text-[11px] uppercase tracking-wide text-slate-400 font-semibold">Source</div>
                      {result.archive ? (
                        <div className="space-y-2">
                          <div className="text-slate-600">Complete project archive: {formatBytes(result.archive.size)}</div>
                          <a className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-ink-600 bg-white hover:bg-ink-800 px-3 py-2 text-sm font-medium text-charcoal transition-colors" href={`/api/builder/jobs/${job.id}/archive`} download>
                            <Download className="w-4 h-4" /> Download source (.{archiveExt})
                          </a>
                        </div>
                      ) : <div className="text-slate-500">No source archive yet.</div>}
                      <p className="text-slate-600 leading-relaxed">
                        Includes frontend and backend source, database schema, configuration templates, README, build instructions and .env.example. API keys, passwords and signing keys are excluded.
                      </p>
                      <div className="text-slate-600">
                        <span className="font-medium text-charcoal">Documentation:</span> README.md inside the archive describes how to run, test and build the project.
                      </div>
                      {!!plan.deployment?.steps?.length && (
                        <details className="text-slate-600">
                          <summary className="cursor-pointer text-[11px] font-medium text-charcoal">Deployment steps</summary>
                          <ol className="list-decimal pl-4 mt-1.5 space-y-0.5 leading-relaxed">{(plan.deployment.steps || []).slice(0, 10).map((s) => <li key={s}>{s}</li>)}</ol>
                        </details>
                      )}
                    </div>

                    {/* Verification */}
                    <div className="rounded-xl border border-line p-4 space-y-2.5 min-w-0">
                      <div className="text-[11px] uppercase tracking-wide text-slate-400 font-semibold">Verification</div>
                      <div className="text-slate-600">
                        Build status: <span className={resultStatus === 'COMPLETE' ? 'text-emerald-700 font-medium' : resultStatus === 'PARTIAL' ? 'text-amber-800 font-medium' : 'text-rose-700 font-medium'}>{resultStatus}</span>
                      </div>
                      {(result.reasons || []).length > 0 && (
                        <ul className="list-disc pl-4 text-slate-600 space-y-0.5">{result.reasons!.map((r) => <li key={r}>{r}</li>)}</ul>
                      )}
                      {result.tests ? (
                        <div className="text-slate-600 space-y-1">
                          <div>
                            Test status: <span className={result.tests.ok ? 'text-emerald-700 font-medium' : 'text-rose-700 font-medium'}>{result.tests.ok ? 'PASS' : 'FAIL'}</span>
                            {result.tests.passed !== null && result.tests.passed !== undefined ? ` — ${result.tests.passed} passed, ${result.tests.failed ?? 0} failed` : ''} (exit code {result.tests.exitCode})
                          </div>
                          {(result.tests.errors || []).slice(0, 3).map((e) => <div key={e} className="text-rose-700 break-words">{e}</div>)}
                          {(result.tests.commands || []).length > 0 && (
                            <details>
                              <summary className="cursor-pointer text-[11px] font-medium text-charcoal">Commands run ({result.tests.commands!.length})</summary>
                              <div className="mt-1 space-y-0.5">
                                {(result.tests.commands || []).map((c) => <div key={c.label} className="font-mono text-[11px] break-all">{c.ok ? '✓' : '✗'} {c.label}</div>)}
                              </div>
                            </details>
                          )}
                        </div>
                      ) : <div className="text-slate-500">Tests have not run yet.</div>}
                      <div>
                        <div className="font-medium text-charcoal mb-1">Known limitations</div>
                        <ul className="list-disc pl-4 text-slate-600 space-y-0.5 leading-relaxed">
                          {(result.notes || []).map((n) => <li key={n}>{n}</li>)}
                          {result.android?.requested && result.android.status !== 'done' && <li>Android APK was not produced: {result.android.detail || result.android.status}</li>}
                          {result.deploy?.requested && result.deploy.status !== 'done' && <li>Production deployment was not verified.</li>}
                        </ul>
                      </div>
                    </div>
                  </div>
                </Card>
              )}

              {/* Files */}
              <Section title="Generated files" icon={<FileCode className="w-4 h-4" />} count={(details?.files || []).length} defaultOpen={(details?.files || []).length > 0}>
                {(details?.files || []).length === 0 && <p className="text-xs text-slate-500">No files yet. They appear after the AI writes the project.</p>}
                <div className="grid gap-3 md:grid-cols-2">
                  <ul className="space-y-1 max-h-80 overflow-y-auto pr-1">
                    {(details?.files || []).map((f) => (
                      <li key={f.path}>
                        <button type="button" onClick={() => viewFile(f.path)} className={cx('w-full text-left flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors', openFile?.path === f.path ? 'border-olive/60 bg-olive/5' : 'border-line hover:bg-ink-950')}>
                          <span className="font-mono text-[11px] break-all text-charcoal">{f.path}</span>
                          <span className="shrink-0 text-[10px] text-slate-400">{f.kind} · {formatBytes(f.size)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="min-w-0">
                    {fileLoading && <p className="text-xs text-slate-500">Loading {fileLoading}…</p>}
                    {openFile && !fileLoading && (
                      <div className="rounded-lg border border-line overflow-hidden">
                        <div className="px-2.5 py-1.5 bg-ink-950 border-b border-line text-[11px] font-mono text-slate-500 break-all">{openFile.path}</div>
                        <pre className="text-[11px] leading-relaxed p-3 overflow-x-auto max-h-80 bg-white text-charcoal">{openFile.content}</pre>
                      </div>
                    )}
                    {!openFile && !fileLoading && <p className="text-xs text-slate-400">Select a file to read its real content.</p>}
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-slate-500">All download links point to files that exist in the job folder. Deleted jobs remove their files.</p>
              </Section>

              {/* Bug report */}
              <Section title="Debugging report" icon={<Bug className="w-4 h-4" />} count={(details?.bugs || []).length} defaultOpen={(details?.bugs || []).length > 0}>
                {(details?.bugs || []).length === 0 && <p className="text-xs text-slate-500">No bugs were found or recorded yet. Debugging runs only when a real test or build check fails.</p>}
                <div className="space-y-2">
                  {(details?.bugs || []).map((b) => (
                    <div key={b.id} className="rounded-lg border border-line p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-charcoal break-words">Bug #{b.id}: {b.description}</span>
                        <span className={cx('shrink-0 rounded-full border px-2 py-0.5 text-[10px]', b.status === 'fixed' ? 'border-emerald-600/40 text-emerald-700' : 'border-amber-600/40 text-amber-800')}>{b.status}</span>
                      </div>
                      <div className="text-slate-600 break-words"><span className="font-medium text-charcoal">Root cause:</span> {b.root_cause}</div>
                      <div className="text-slate-600 break-words"><span className="font-medium text-charcoal">Files modified:</span> <span className="font-mono text-[11px]">{b.file_modified || b.component}</span></div>
                      <div className="text-slate-600 break-words"><span className="font-medium text-charcoal">Fix:</span> {b.fix}</div>
                      <div className="text-slate-600 break-all"><span className="font-medium text-charcoal">Verified with:</span> {b.test_used}</div>
                    </div>
                  ))}
                </div>
              </Section>

              {/* Logs */}
              <Section title="Live logs (real output)" icon={<Terminal className="w-4 h-4" />} count={(details?.logs || []).length} defaultOpen>
                {(details?.logs || []).length === 0 && <p className="text-xs text-slate-500">No logs yet.</p>}
                <div className="rounded-lg border border-line bg-ink-950 max-h-80 overflow-y-auto p-3 font-mono text-[11px] leading-relaxed">
                  {(details?.logs || []).map((l) => (
                    <div key={l.id} className={cx('break-words whitespace-pre-wrap', l.level === 'error' ? 'text-rose-700' : l.level === 'warn' ? 'text-amber-800' : l.level === 'command' ? 'text-olive' : 'text-slate-600')}>
                      <span className="text-slate-400">[{l.ts.slice(11, 19)}]{l.step_key ? ` [${l.step_key}]` : ''} </span>{l.message}
                    </div>
                  ))}
                  <div ref={logEndRef} />
                </div>
              </Section>
            </>
          )}

          {!job && (
            <Card className="p-6 text-center">
              <Hammer className="w-8 h-8 mx-auto text-slate-300 mb-2" />
              <p className="text-sm text-charcoal font-medium">No build selected</p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto leading-relaxed">Write a one-line idea above and create a plan. You will see the analysis, features, stack and assumptions before any code is generated.</p>
            </Card>
          )}
        </div>

        {/* Recent builds */}
        <aside className="min-w-0">
          <Card className="p-3">
            <div className="flex items-center justify-between px-1 mb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> Build history</h3>
              <button type="button" onClick={loadJobs} className="text-[11px] text-olive hover:underline">Refresh</button>
            </div>
            {jobs.length === 0 && <p className="text-xs text-slate-500 px-1 pb-1">Your builds will appear here and survive a server restart.</p>}
            <ul className="space-y-1 max-h-[28rem] overflow-y-auto">
              {jobs.map((j) => (
                <li key={j.id}>
                  <button type="button" onClick={() => loadJob(j.id)} className={cx('w-full text-left rounded-lg border px-2.5 py-2 transition-colors', j.id === activeJobId ? 'border-olive/60 bg-olive/5' : 'border-transparent hover:bg-ink-950')}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium text-charcoal break-words">{j.title}</span>
                      <span className={cx('shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] uppercase', statusClass(j.status))}>{STATUS_LABEL[j.status] || j.status}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5 truncate">#{j.id} · {j.idea}</div>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
