import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyRound, CheckCircle2, XCircle, Trash2, Pencil, PlugZap, ShieldCheck, Star, Eye, EyeOff, Loader2,
  ChevronDown, ChevronUp, RefreshCw, Globe, Brain, ImageIcon, Settings2, Plus, Search, Zap, Lock, Wand2, CircleDot,
} from 'lucide-react';
import { api, type FetchModelsResult, type ProviderItem, type ProviderModel, type ProviderTestResult, type StatusResponse } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Alert, Badge, Button, Card, Field, PageHeader, Select, inputClass, cx } from '../components/ui';

interface Preset { label: string; name: string; baseUrl: string; note: string; tag?: string; browserOk?: boolean }

// The first four stay visible. The rest open with "Show more providers".
// browserOk: the provider allows direct calls from a web page (CORS).
const MAIN_PRESETS: Preset[] = [
  { label: 'Groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', note: 'Very fast open models. Free key available.', tag: 'Fast', browserOk: true },
  { label: 'OpenRouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', note: 'One key for many models', tag: 'Many', browserOk: true },
  { label: 'Hugging Face', name: 'Hugging Face', baseUrl: 'https://router.huggingface.co/v1', note: 'Open models from many providers. Needs an HF token with Inference Providers access.', tag: 'Open models', browserOk: true },
  { label: 'OpenAI', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', note: 'GPT models and a wide model list', tag: 'Popular' },
  { label: 'Ollama (local)', name: 'Ollama Local', baseUrl: 'http://127.0.0.1:11434/v1', note: 'Runs on your computer, no key', tag: 'Local' },
];

const MORE_PRESETS: Preset[] = [
  { label: 'DeepSeek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', note: 'Low-cost chat and reasoning models' },
  { label: 'Google Gemini', name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', note: 'Gemini models, OpenAI format' },
  { label: 'Mistral', name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', note: 'Fast, small European models' },
  { label: 'xAI (Grok)', name: 'xAI', baseUrl: 'https://api.x.ai/v1', note: 'Grok models' },
  { label: 'Together AI', name: 'Together AI', baseUrl: 'https://api.together.xyz/v1', note: 'Hosted open models' },
  { label: 'Cerebras', name: 'Cerebras', baseUrl: 'https://api.cerebras.ai/v1', note: 'Very fast inference' },
  { label: 'Fireworks AI', name: 'Fireworks AI', baseUrl: 'https://api.fireworks.ai/inference/v1', note: 'Hosted open models' },
  { label: 'SambaNova', name: 'SambaNova', baseUrl: 'https://api.sambanova.ai/v1', note: 'Fast inference' },
  { label: 'Nebius AI', name: 'Nebius AI', baseUrl: 'https://api.studio.nebius.ai/v1', note: 'Hosted open models' },
];

const ALL_PRESETS = [...MAIN_PRESETS, ...MORE_PRESETS];

interface FormState {
  id: number | null;
  providerId: string;
  name: string;
  apiType: string;
  baseUrl: string;
  apiKey: string;
  chatModel: string;
  visionModel: string;
  sttModel: string;
  ttsModel: string;
  ttsVoice: string;
  isActive: boolean;
  models: ProviderModel[];
}

const EMPTY: FormState = {
  id: null, providerId: '', name: '', apiType: 'openai', baseUrl: '', apiKey: '',
  chatModel: '', visionModel: '', sttModel: '', ttsModel: '', ttsVoice: '', isActive: true, models: [],
};

function slugify(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

function Switch({ on, onClick, label, title }: { on: boolean; onClick: () => void; label?: string; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      aria-label={label ? undefined : title}
      title={title}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85866a]/50',
        label ? 'px-2.5 py-1 text-[11px] font-medium' : 'p-1',
        on ? 'border-[#85866a] bg-[#f0f0e8] text-charcoal' : 'border-ink-600 bg-white text-slate-500 hover:border-[#85866a]/60'
      )}
    >
      <span className={cx('relative inline-block w-6 h-3.5 rounded-full transition-colors shrink-0', on ? 'bg-[#85866a]' : 'bg-ink-600')}>
        <span className={cx('absolute top-0.5 w-2.5 h-2.5 rounded-full bg-white shadow-sm transition-all', on ? 'left-3' : 'left-0.5')} />
      </span>
      {label}
    </button>
  );
}

function StepBadge({ n, done }: { n: number; done?: boolean }) {
  return (
    <span className={cx(
      'inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] font-semibold border shrink-0',
      done ? 'bg-[#85866a] border-[#85866a] text-white' : 'bg-ink-950 border-line text-slate-400'
    )}>
      {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : n}
    </span>
  );
}

type ModelFilter = 'all' | 'reasoning' | 'image' | 'text';

export default function ApiSettings() {
  const { refreshStatus, toast, staticPreview } = useApp();
  const [providers, setProviders] = useState<ProviderItem[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [formOpen, setFormOpen] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [presetQuery, setPresetQuery] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [modelQuery, setModelQuery] = useState('');
  const [modelFilter, setModelFilter] = useState<ModelFilter>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<ProviderTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusResponse | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, s] = await Promise.all([
        api.get<{ providers: ProviderItem[] }>('/providers'),
        api.get<StatusResponse>('/ai/status'),
      ]);
      setProviders(p.providers);
      setStatus(s);
      setConfirmDeleteId(null);
    } catch (err: any) {
      setError(err?.message || 'Could not load provider settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function patch(p: Partial<FormState>) { setForm((f) => ({ ...f, ...p })); }

  function startFresh(preset?: Preset) {
    setTestResult(null);
    setError(null);
    setFetchError(null);
    setShowKey(false);
    setShowAdvanced(false);
    setModelQuery('');
    setModelFilter('all');
    setForm({
      ...EMPTY,
      providerId: preset ? slugify(preset.name) : '',
      name: preset?.name || '',
      baseUrl: preset?.baseUrl || '',
    });
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function editProvider(p: ProviderItem) {
    setTestResult(null);
    setError(null);
    setFetchError(null);
    setShowKey(false);
    setShowAdvanced(Boolean(p.sttModel || p.ttsModel || p.ttsVoice));
    setModelQuery('');
    setModelFilter('all');
    setForm({
      id: p.id, providerId: p.providerId || slugify(p.name), name: p.name, apiType: p.apiType || 'openai',
      baseUrl: p.baseUrl, apiKey: '', chatModel: p.chatModel, visionModel: p.visionModel,
      sttModel: p.sttModel, ttsModel: p.ttsModel, ttsVoice: p.ttsVoice, isActive: p.isActive,
      models: Array.isArray(p.models) ? p.models : [],
    });
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closeForm() {
    setForm(EMPTY);
    setFormOpen(false);
    setTestResult(null);
    setError(null);
    setFetchError(null);
    setShowKey(false);
  }

  function validate(): string | null {
    if (!form.name.trim()) return 'Enter a display name for this provider.';
    const baseUrl = form.baseUrl.trim();
    if (baseUrl.length > 2048) return 'The Base URL is too long. Use only the API address, for example https://api.groq.com/openai/v1.';
    if (!/^https?:\/\/[^\s]+$/i.test(baseUrl)) return 'Base URL must start with https:// (or http:// for a local server) and have no spaces. Example: https://api.groq.com/openai/v1.';
    try {
      const u = new URL(baseUrl);
      if (u.username || u.password) return 'Remove the username and password from the Base URL. Put the API key in the API key field instead.';
      if (u.protocol === 'http:' && window.location.protocol === 'https:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(u.hostname)) {
        return 'This page is secure (HTTPS), so the browser blocks an http:// provider URL. Use an https:// Base URL.';
      }
    } catch {
      return 'Enter a valid Base URL, for example https://api.groq.com/openai/v1.';
    }
    if (!form.chatModel.trim()) return 'Fetch the models and pick a main model, or type a model name.';
    if (!form.id && !form.apiKey.trim()) return 'Enter the API key for this provider, or leave it empty only if the endpoint needs no key (for example local Ollama).';
    return null;
  }

  async function fetchModels() {
    setFetchError(null);
    if (!/^https?:\/\//i.test(form.baseUrl.trim())) {
      setFetchError('Enter a valid Base URL that starts with http:// or https:// first.');
      return;
    }
    setFetching(true);
    try {
      const res = await api.post<FetchModelsResult>('/providers/fetch-models', {
        baseUrl: form.baseUrl.trim(),
        apiKey: form.apiKey.trim() || undefined,
        providerId: form.id || undefined,
      });
      if (!res.ok) {
        setFetchError(res.message || 'Could not load the model list from this provider.');
        return;
      }
      setForm((f) => {
        const prev = new Map(f.models.map((m) => [m.id, m]));
        const merged = res.models.map((m) => prev.get(m.id) || m);
        // Skip audio, speech, embedding and safety models when picking the main chat model.
        const notChat = /(whisper|tts|embed|rerank|moderation|audio|transcribe|speech|dall-e|imagen|guard|safeguard|orpheus|classifier|stable-diffusion|sdxl)/i;
        const chatCandidates = merged.filter((m) => !notChat.test(m.id));
        // Prefer well-known chat model families so a helper model is not picked by mistake.
        const knownChat = /(gpt-oss|llama-3|llama-4|qwen|deepseek|mistral|mixtral|gemma|gpt-4|gpt-5|gpt-6|claude|gemini|kimi|glm|command|granite|phi-)/i;
        const preferred = chatCandidates.filter((m) => !m.image && knownChat.test(m.id));
        const pool = preferred.length ? preferred : chatCandidates;
        // Prefer a plain chat model (not reasoning, not image) for the main model.
        // Try known reliable chat models first so the first save does not pick an exotic model.
        const plain = pool.filter((m) => !m.reasoning && !m.image);
        const knownGood = [
          'openai/gpt-oss-120b', 'openai/gpt-4.1-mini', 'meta-llama/Llama-3.3-70B-Instruct',
          'Qwen/Qwen2.5-7B-Instruct', 'deepseek-ai/DeepSeek-V3.2', 'openai/gpt-4o-mini',
        ];
        const preferredPlain = knownGood.map((id) => plain.find((m) => m.id === id)).find(Boolean);
        const chatModel = merged.some((m) => m.id === f.chatModel)
          ? f.chatModel
          : (preferredPlain?.id || plain[0]?.id || pool.find((m) => !m.image)?.id || pool[0]?.id || merged.find((m) => !m.image)?.id || merged[0]?.id || f.chatModel);
        // Keep the chosen image model. Empty means "use the Main model".
        const visionModel = f.visionModel;
        return { ...f, models: merged, chatModel, visionModel };
      });
      setModelQuery('');
      setModelFilter('all');
      toast(res.message, res.count > 0 ? 'success' : 'info');
    } catch (err: any) {
      setFetchError(err?.message || 'Could not load the model list from this provider.');
    } finally {
      setFetching(false);
    }
  }

  function setModelFlag(id: string, flag: 'reasoning' | 'image', value: boolean) {
    patch({ models: form.models.map((m) => (m.id === id ? { ...m, [flag]: value } : m)) });
  }

  function allHave(flag: 'reasoning' | 'image') {
    return form.models.length > 0 && form.models.every((m) => m[flag]);
  }

  function toggleAll(flag: 'reasoning' | 'image') {
    const next = !allHave(flag);
    patch({ models: form.models.map((m) => ({ ...m, [flag]: next })) });
  }

  function clearFlags() {
    patch({ models: form.models.map((m) => ({ ...m, reasoning: false, image: false })) });
  }

  /** Same simple name rules the server uses, so a refresh gives a good starting point. */
  function autoDetectFlags() {
    const reasoningRe = /(^|[/:_-])(o[134](\b|[-:]|$)|reason|thinking|r1|qwq|deepseek-r|magistral|gpt-5)/i;
    const imageRe = /(vision|llava|florence|pixtral|llama-?4|qwen.*vl|gemma.*vision|internvl|molmo|image|gpt-4o|gpt-4\.1|claude|gemini|glm-4v|minicpm-v|janus)/i;
    const textOnlyRe = /(whisper|tts|embed|rerank|moderation|audio|transcribe|dall-e|image-gen|stable-diffusion|flux|sdxl|guard|safeguard|orpheus|classifier)/i;
    patch({
      models: form.models.map((m) => {
        if (textOnlyRe.test(m.id)) return { ...m, reasoning: false, image: false };
        return { ...m, reasoning: !imageRe.test(m.id) && reasoningRe.test(m.id), image: imageRe.test(m.id) };
      }),
    });
  }

  async function testConnection() {
    setError(null);
    setTestResult(null);
    const v = validate();
    if (v && !(form.id && !form.apiKey.trim() && /^https?:\/\//i.test(form.baseUrl.trim()) && form.chatModel.trim())) {
      setError(v);
      return;
    }
    setTesting(true);
    try {
      const res = await api.post<ProviderTestResult>('/providers/test', {
        providerId: form.id || undefined,
        baseUrl: form.baseUrl.trim(),
        apiKey: form.apiKey.trim() || undefined,
        model: form.chatModel.trim(),
      });
      setTestResult(res);
    } catch (err: any) {
      setError(err?.message || 'Connection test failed.');
    } finally {
      setTesting(false);
    }
  }

  async function save() {
    setError(null);
    const v = validate();
    if (v) { setError(v); return; }
    setSaving(true);
    try {
      const payload = {
        providerId: form.providerId.trim() || slugify(form.name),
        name: form.name.trim(),
        apiType: form.apiType || 'openai',
        baseUrl: form.baseUrl.trim(),
        apiKey: form.apiKey.trim(),
        chatModel: form.chatModel.trim(),
        visionModel: form.visionModel.trim(),
        sttModel: form.sttModel.trim(),
        ttsModel: form.ttsModel.trim(),
        ttsVoice: form.ttsVoice.trim(),
        isActive: form.isActive,
        models: form.models,
      };
      if (form.id) await api.put(`/providers/${form.id}`, payload);
      else await api.post('/providers', payload);
      toast(
        form.id
          ? 'Provider updated.'
          : staticPreview
            ? 'Provider saved in this browser.'
            : 'Provider saved. API key is encrypted on the server.',
        'success'
      );
      closeForm();
      await load();
      await refreshStatus();
    } catch (err: any) {
      setError(err?.message || 'Could not save the provider.');
    } finally {
      setSaving(false);
    }
  }

  async function activate(p: ProviderItem) {
    try {
      await api.post(`/providers/${p.id}/activate`);
      toast(`${p.name} is now the active provider.`, 'success');
      await load();
      await refreshStatus();
    } catch (err: any) {
      toast(err?.message || 'Could not activate the provider.', 'error');
    }
  }

  async function remove(p: ProviderItem) {
    setConfirmDeleteId(null);
    try {
      await api.del(`/providers/${p.id}`);
      toast('Provider deleted.', 'success');
      if (form.id === p.id) closeForm();
      await load();
      await refreshStatus();
    } catch (err: any) {
      toast(err?.message || 'Delete failed.', 'error');
    }
  }

  const editingKeyHint = form.id
    ? (staticPreview ? 'Leave blank to keep the current key in this browser.' : 'Leave blank to keep the current stored key.')
    : (staticPreview ? 'Stored in this browser only. It never goes to the PROMPTIQ site.' : 'Stored encrypted on the server. Never sent back to the browser.');
  const reasoningCount = form.models.filter((m) => m.reasoning).length;
  const imageCount = form.models.filter((m) => m.image).length;

  const visiblePresets = useMemo(() => {
    const q = presetQuery.trim().toLowerCase();
    if (q) return ALL_PRESETS.filter((p) => `${p.label} ${p.note} ${p.baseUrl}`.toLowerCase().includes(q));
    return showMore ? ALL_PRESETS : MAIN_PRESETS;
  }, [presetQuery, showMore]);

  const visibleModels = useMemo(() => {
    const q = modelQuery.trim().toLowerCase();
    return form.models.filter((m) => {
      if (q && !m.id.toLowerCase().includes(q)) return false;
      if (modelFilter === 'reasoning') return m.reasoning;
      if (modelFilter === 'image') return m.image;
      if (modelFilter === 'text') return !m.image;
      return true;
    });
  }, [form.models, modelQuery, modelFilter]);

  const activeProvider = providers.find((p) => p.isActive) || null;
  const canFetch = Boolean(form.baseUrl.trim()) && !fetching;
  const hasKeyOrEdit = Boolean(form.id) || Boolean(form.apiKey.trim());
  const fetchReady = Boolean(form.models.length > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="API Settings"
        subtitle="Connect an AI provider. Pick a service or add a custom provider, fetch its models, and mark which models handle reasoning and images."
        icon={<KeyRound className="w-5 h-5" />}
      />

      {error && <Alert kind="error" onClose={() => setError(null)}>{error}</Alert>}

      {staticPreview && (
        <Alert kind="info">
          Browser mode: this site has no backend. Your provider list and API key stay in this browser only, and requests go straight from this browser to the provider. Use a limited key. Start with <strong className="font-semibold">Groq</strong>, <strong className="font-semibold">OpenRouter</strong> or <strong className="font-semibold">Hugging Face</strong> (marked “Works in this browser”) — most other providers block browser calls. For Hugging Face, create a token with “Make calls to Inference Providers” permission. For encrypted key storage, run the full app locally.
        </Alert>
      )}

      {/* Active route — premium summary */}
      <Card className="overflow-hidden">
        <div className="relative p-4 sm:p-5 bg-gradient-to-br from-[#f7f6f2] via-white to-[#f1efea]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className={cx('relative inline-flex w-2 h-2 rounded-full', status?.route.configured ? 'bg-emerald-500' : 'bg-ink-600')}>
                  {status?.route.configured && <span className="absolute inset-0 rounded-full bg-emerald-500 animate-ping opacity-40" />}
                </span>
                <span className="text-[11px] uppercase tracking-[0.12em] text-slate-500 font-medium">Active model routing</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg sm:text-xl font-semibold text-charcoal leading-tight">
                  {activeProvider ? activeProvider.name : 'No provider connected'}
                </h2>
                {status?.route.configured && (
                  <Badge className="bg-emerald-500/10 text-emerald-700 border-emerald-500/30"><CheckCircle2 className="w-3 h-3" /> Connected</Badge>
                )}
              </div>
              {activeProvider && (
                <p className="text-xs text-slate-500 mt-1 break-all max-w-xl">{activeProvider.providerId} · {activeProvider.baseUrl}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {activeProvider && (
                <Button size="sm" variant="secondary" onClick={() => editProvider(activeProvider)}><Pencil className="w-3.5 h-3.5" /> Edit active provider</Button>
              )}
              <Button size="sm" variant="ghost" onClick={load} disabled={loading} title="Refresh the status">
                <RefreshCw className={cx('w-3.5 h-3.5', loading && 'animate-spin')} /> Refresh
              </Button>
            </div>
          </div>

          {status?.route.configured ? (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 mt-4 text-xs">
              {[
                ['Prompt / Research / Planner', status.route.chatModel, Brain],
                ['Reasoning model', (status.route as any).reasoningModel || 'Same as main model', Brain],
                ['Image analysis', status.route.visionModel || 'Not configured', ImageIcon],
                ['Speech-to-text', status.route.sttModel || 'Not configured', Settings2],
                ['Text-to-speech', staticPreview ? 'Browser voice' : (status.route.ttsModel || 'Not configured'), Settings2],
              ].map(([k, v, Icon]: any) => (
                <div key={k} className="rounded-xl bg-white/80 border border-line p-2.5 backdrop-blur-sm">
                  <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-slate-500"><Icon className="w-3 h-3" /> {k}</div>
                  <div className="text-charcoal font-medium mt-1 break-words leading-snug">{v || '—'}</div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-400 mt-3">No provider is configured yet. Pick one below.</p>
          )}
        </div>
      </Card>

      {/* Provider setup */}
      {!formOpen ? (
        <Card className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-charcoal">Add a provider</h2>
              <p className="text-xs text-slate-500 mt-1">Choose a service to fill the Base URL for you, or add a custom provider with your own Provider ID and API.</p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                className={cx(inputClass, 'pl-9 py-1.5 text-xs')}
                value={presetQuery}
                onChange={(e) => setPresetQuery(e.target.value)}
                placeholder="Find a provider…"
                spellCheck={false}
                autoComplete="off"
                aria-label="Find a provider"
              />
            </div>
          </div>
          {visiblePresets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-ink-950 p-5 text-center text-xs text-slate-500">
              No provider matches "{presetQuery}". You can still use <button type="button" onClick={() => startFresh()} className="font-medium text-[#5f6049] underline underline-offset-2">Custom provider</button> with any Base URL.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {visiblePresets.map((p) => (
                <button key={p.label} type="button" onClick={() => startFresh(p)}
                  className={cx(
                    'group relative rounded-xl border border-line bg-white hover:border-[#85866a]/60 hover:bg-ink-950 hover:shadow-[0_4px_16px_rgba(23,23,23,0.06)] px-3.5 py-3 text-left transition-all',
                    presetQuery && 'ring-1 ring-[#85866a]/20'
                  )}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-charcoal min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-ink-950 border border-line flex items-center justify-center shrink-0 group-hover:bg-white">
                        <Globe className="w-3.5 h-3.5 text-slate-400" />
                      </span>
                      <span className="truncate">{p.label}</span>
                    </div>
                    {p.tag && <Badge className="shrink-0 bg-ink-950 text-slate-500 border-line text-[10px]">{p.tag}</Badge>}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-2 leading-snug">{p.note}</div>
                  {staticPreview && p.browserOk && (
                    <div className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                      <CheckCircle2 className="w-3 h-3" /> Works in this browser
                    </div>
                  )}
                  <div className="text-[10px] text-slate-400 mt-1 truncate">{p.baseUrl}</div>
                </button>
              ))}
              {!presetQuery && (
                <button type="button" onClick={() => startFresh()}
                  className="rounded-xl border border-dashed border-[#85866a]/60 bg-ink-950 hover:bg-ink-900 hover:shadow-[0_4px_16px_rgba(23,23,23,0.06)] px-3.5 py-3 text-left transition-all">
                  <div className="flex items-center gap-2 text-sm font-medium text-charcoal">
                    <span className="w-7 h-7 rounded-lg bg-white border border-[#85866a]/40 flex items-center justify-center shrink-0">
                      <Plus className="w-3.5 h-3.5 text-[#5f6049]" />
                    </span>
                    Custom provider
                  </div>
                  <div className="text-[11px] text-slate-500 mt-2 leading-snug">Your own ID, Base URL and key</div>
                  <div className="text-[10px] text-slate-400 mt-1">Any endpoint</div>
                </button>
              )}
            </div>
          )}
          {!presetQuery && (
            <button type="button" onClick={() => setShowMore((s) => !s)}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#5f6049] hover:text-charcoal">
              {showMore ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              {showMore ? 'Show fewer providers' : `Show more providers (${MORE_PRESETS.length})`}
            </button>
          )}
        </Card>
      ) : (
        <Card className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-ink-950 border border-line flex items-center justify-center shrink-0">
                <Settings2 className="w-4 h-4 text-slate-400" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-charcoal truncate">
                  {form.id ? `Edit ${form.name || 'provider'}` : form.name ? form.name : 'Custom provider'}
                </h2>
                <p className="text-[11px] text-slate-500">Fill the connection, fetch the models, then save.</p>
              </div>
            </div>
            <Button size="sm" variant="ghost" onClick={closeForm}>Back</Button>
          </div>

          <div className="space-y-6">
            {/* Step 1 — Connection */}
            <section>
              <div className="flex items-center gap-2 mb-3">
                <StepBadge n={1} done={Boolean(form.name.trim() && form.baseUrl.trim() && hasKeyOrEdit)} />
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Connection</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Provider ID" hint="A short unique ID. Used in API responses and logs.">
                  <input className={inputClass} value={form.providerId} onChange={(e) => patch({ providerId: e.target.value })}
                    placeholder={slugify(form.name) || 'my-provider'} spellCheck={false} autoComplete="off" />
                </Field>
                <Field label="Display name">
                  <input className={inputClass} value={form.name} onChange={(e) => patch({ name: e.target.value })}
                    placeholder="For example: OpenAI, Groq, My custom provider" />
                </Field>
                <Field label="Provider API" hint="Chat requests use the OpenAI-compatible format.">
                  <Select value={form.apiType} onChange={(e) => patch({ apiType: e.target.value })}>
                    <option value="openai">OpenAI-compatible API</option>
                  </Select>
                </Field>
                <Field label="Base URL" hint="/models and /chat/completions are added automatically.">
                  <input className={inputClass} value={form.baseUrl} onChange={(e) => patch({ baseUrl: e.target.value })}
                    placeholder="https://api.openai.com/v1" spellCheck={false} autoComplete="off" />
                </Field>
                <Field label="API key" hint={editingKeyHint}>
                  <div className="relative">
                    <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      className={cx(inputClass, 'pl-8 pr-10')}
                      type={showKey ? 'text' : 'password'}
                      value={form.apiKey}
                      onChange={(e) => patch({ apiKey: e.target.value })}
                      placeholder={form.id ? (providers.find((p) => p.id === form.id)?.keyMasked || 'Leave blank to keep current key') : 'sk-…'}
                      autoComplete="new-password"
                      spellCheck={false}
                    />
                    <button type="button" onClick={() => setShowKey((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-charcoal"
                      aria-label={showKey ? 'Hide API key' : 'Show API key'}>
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </Field>
                <div className="flex items-end gap-2">
                  <Button variant="primary" onClick={fetchModels} loading={fetching} disabled={!canFetch}>
                    <RefreshCw className="w-4 h-4" /> Fetch models
                  </Button>
                  <Button variant="secondary" onClick={testConnection} loading={testing}>
                    <PlugZap className="w-4 h-4" /> Test connection
                  </Button>
                </div>
              </div>

              {fetchError && <div className="mt-4"><Alert kind="error" onClose={() => setFetchError(null)}>{fetchError}</Alert></div>}

              {testResult && (
                <div className="mt-4 rounded-xl border border-line bg-ink-950 p-3.5">
                  <div className={cx('flex items-center gap-2 text-sm font-medium', testResult.ok ? 'text-emerald-700' : 'text-rose-500')}>
                    {testResult.ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                    {testResult.message}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3 text-xs text-slate-500">
                    <div className="rounded-lg bg-white border border-line p-2.5">
                      <span className="text-[10px] uppercase tracking-wide text-slate-400 block">Model list check</span>
                      {testResult.modelsCheck === 'ok' ? `OK (${testResult.modelsCount} models listed)` : 'Not available — used a chat request instead'}
                    </div>
                    {testResult.model && (
                      <div className="rounded-lg bg-white border border-line p-2.5">
                        <span className="text-[10px] uppercase tracking-wide text-slate-400 block">Model</span>
                        <span className="break-all">{testResult.model}</span>
                        {testResult.modelFound === true && <span className="text-emerald-700"> · found in the list</span>}
                        {testResult.modelFound === false && <span className="text-amber-700"> · not found, check the exact name</span>}
                      </div>
                    )}
                  </div>
                  {testResult.chatError && (
                    <div className="mt-2 text-xs text-rose-500 break-words">
                      Chat request error ({testResult.chatError.code}): {testResult.chatError.message}{testResult.chatError.detail ? ` — ${testResult.chatError.detail}` : ''}
                    </div>
                  )}
                  {testResult.sampleModels.length > 0 && (
                    <div className="mt-2 text-[11px] text-slate-500 break-words">Some available models: {testResult.sampleModels.join(', ')}</div>
                  )}
                </div>
              )}
            </section>

            {/* Step 2 — Models */}
            <section>
              <div className="flex items-center gap-2 mb-3">
                <StepBadge n={2} done={fetchReady && Boolean(form.chatModel.trim())} />
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Models and capabilities</h3>
              </div>

              {form.models.length > 0 ? (
                <div className="rounded-xl border border-line bg-ink-950 p-3 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="text-sm font-semibold text-charcoal">
                      Models <span className="text-slate-500 font-normal">({form.models.length})</span>
                      <span className="ml-2 text-[11px] font-normal text-slate-500">
                        <Brain className="w-3 h-3 inline -mt-0.5" /> {reasoningCount} reasoning · <ImageIcon className="w-3 h-3 inline -mt-0.5" /> {imageCount} image
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Switch on={allHave('reasoning')} onClick={() => toggleAll('reasoning')} label="Reasoning for all" title="Turn Reasoning on or off for every model" />
                      <Switch on={allHave('image')} onClick={() => toggleAll('image')} label="Image for all" title="Turn Image on or off for every model" />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 mb-3 leading-relaxed">
                    Turn on <strong>Reasoning</strong> for the model that should write accurate prompts, research and plans. Turn on <strong>Image</strong> for models that can see images.
                  </p>

                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        className={cx(inputClass, 'pl-8 py-1.5 text-xs bg-white')}
                        value={modelQuery}
                        onChange={(e) => setModelQuery(e.target.value)}
                        placeholder="Search models…"
                        spellCheck={false}
                        autoComplete="off"
                        aria-label="Search models"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {([
                        ['all', `All ${form.models.length}`],
                        ['reasoning', `Reasoning ${reasoningCount}`],
                        ['image', `Image ${imageCount}`],
                        ['text', `Text ${form.models.filter((m) => !m.image).length}`],
                      ] as Array<[ModelFilter, string]>).map(([key, label]) => (
                        <button key={key} type="button" onClick={() => setModelFilter(key)}
                          className={cx(
                            'rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                            modelFilter === key ? 'border-charcoal bg-charcoal text-white' : 'border-line bg-white text-slate-500 hover:border-[#85866a]/60'
                          )}>
                          {label}
                        </button>
                      ))}
                    </div>
                    <button type="button" onClick={autoDetectFlags}
                      className="inline-flex items-center gap-1 rounded-full border border-[#85866a]/50 bg-white px-2.5 py-1 text-[11px] font-medium text-[#5f6049] hover:bg-ink-950"
                      title="Set the flags again from the model names">
                      <Wand2 className="w-3 h-3" /> Auto-detect
                    </button>
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y divide-line rounded-lg border border-line bg-white">
                    {visibleModels.length === 0 ? (
                      <div className="px-3 py-6 text-center text-xs text-slate-500">
                        No model matches this search.
                        <button type="button" onClick={() => { setModelQuery(''); setModelFilter('all'); }} className="ml-1 font-medium text-[#5f6049] underline underline-offset-2">Clear filters</button>
                      </div>
                    ) : visibleModels.map((m) => (
                      <div key={m.id} className={cx('flex flex-wrap items-center justify-between gap-2 px-3 py-2', m.id === form.chatModel && 'bg-ink-950/60')}>
                        <label className="min-w-0 flex items-center gap-2 text-xs text-charcoal cursor-pointer">
                          <input
                            type="radio"
                            name="main-model"
                            checked={m.id === form.chatModel}
                            onChange={() => patch({ chatModel: m.id })}
                            className="w-3.5 h-3.5 accent-[#85866a] shrink-0"
                            aria-label={`Use ${m.id} as the main model`}
                          />
                          <span className="truncate font-medium" title={m.id}>{m.id}</span>
                          {m.id === form.chatModel && <Badge className="bg-charcoal text-white border-charcoal shrink-0">Main</Badge>}
                        </label>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Switch on={m.reasoning} onClick={() => setModelFlag(m.id, 'reasoning', !m.reasoning)} label="Reasoning" title="Reasoning model" />
                          <Switch on={m.image} onClick={() => setModelFlag(m.id, 'image', !m.image)} label="Image" title="Can see images" />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                    <Field label="Main model" hint="Used by the Prompt Generator, Research and Planner.">
                      <Select value={form.chatModel} onChange={(e) => patch({ chatModel: e.target.value })}>
                        {!form.models.some((m) => m.id === form.chatModel) && <option value={form.chatModel}>{form.chatModel || 'Pick a model…'}</option>}
                        {form.models.map((m) => <option key={m.id} value={m.id}>{m.id}{m.reasoning ? ' · reasoning' : ''}</option>)}
                      </Select>
                    </Field>
                    <Field label="Image model" hint="Used by the Image Analyzer. Leave empty to use the Main model.">
                      <Select value={form.visionModel} onChange={(e) => patch({ visionModel: e.target.value })}>
                        <option value="">Use the Main model</option>
                        {form.models.map((m) => <option key={m.id} value={m.id}>{m.id}{m.image ? ' · image' : ''}</option>)}
                      </Select>
                    </Field>
                  </div>
                  {(reasoningCount > 0 || imageCount > 0) && (
                    <button type="button" onClick={clearFlags}
                      className="mt-3 text-[11px] font-medium text-slate-500 hover:text-charcoal underline underline-offset-2">
                      Clear all Reasoning and Image flags
                    </button>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-line bg-ink-950 p-4">
                  <div className="flex items-start gap-2.5">
                    <Zap className="w-4 h-4 text-[#5f6049] mt-0.5 shrink-0" />
                    <div className="text-xs text-slate-500 leading-relaxed">
                      Press <strong className="text-charcoal">Fetch models</strong> in step 1 to load the model list from your provider. The list comes with Reasoning and Image guesses that you can change.
                      You can also type the exact model name below.
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                    <Field label="Main model" hint="The exact model name from your provider.">
                      <input className={inputClass} value={form.chatModel} onChange={(e) => patch({ chatModel: e.target.value })}
                        placeholder="Example: gpt-4o-mini" spellCheck={false} />
                    </Field>
                    <Field label="Image model (optional)" hint="Used by the Image Analyzer.">
                      <input className={inputClass} value={form.visionModel} onChange={(e) => patch({ visionModel: e.target.value })}
                        placeholder="Optional vision model" spellCheck={false} />
                    </Field>
                  </div>
                </div>
              )}
            </section>

            {/* Step 3 — Speech (advanced) */}
            <section>
              <button type="button" onClick={() => setShowAdvanced((s) => !s)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400 hover:text-charcoal">
                {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                Advanced settings (speech-to-text and text-to-speech)
              </button>
              {showAdvanced && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3">
                  <Field label="Speech-to-text model (optional)" hint="Used by the Voice Assistant for server transcription.">
                    <input className={inputClass} value={form.sttModel} onChange={(e) => patch({ sttModel: e.target.value })}
                      placeholder="Model for /audio/transcriptions" spellCheck={false} />
                  </Field>
                  <Field label="Text-to-speech model (optional)" hint={staticPreview ? 'Browser mode reads answers with the browser voice. This field is used only in the local server app.' : 'Used by Read Aloud and spoken replies through /audio/speech.'}>
                    <input className={inputClass} value={form.ttsModel} onChange={(e) => patch({ ttsModel: e.target.value })}
                      placeholder="Model for /audio/speech" spellCheck={false} />
                  </Field>
                  <Field label="Text-to-speech voice (optional)" hint="Voice name, for example alloy or nova.">
                    <input className={inputClass} value={form.ttsVoice} onChange={(e) => patch({ ttsVoice: e.target.value })}
                      placeholder="Default provider voice" spellCheck={false} />
                  </Field>
                </div>
              )}
            </section>

            {/* Sticky save bar */}
            <div className="sticky bottom-3 z-10 rounded-2xl border border-line bg-white/95 backdrop-blur px-4 py-3 shadow-[0_8px_30px_rgba(23,23,23,0.10)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs text-charcoal cursor-pointer">
                  <input type="checkbox" checked={form.isActive} onChange={(e) => patch({ isActive: e.target.checked })} className="w-4 h-4 accent-[#85866a]" />
                  Set as the active provider
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="ghost" onClick={closeForm}>Cancel</Button>
                  <Button variant="primary" onClick={save} loading={saving}>
                    {form.id ? 'Save changes' : 'Save provider'}
                  </Button>
                </div>
              </div>
              {error && <p className="text-[11px] text-rose-500 mt-2">{error}</p>}
            </div>
          </div>
        </Card>
      )}

      {/* Saved providers */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-charcoal">
            Saved providers <span className="text-slate-500 font-normal">({providers.length})</span>
          </h2>
          <Button size="sm" variant="ghost" onClick={load} disabled={loading} title="Reload the provider list">
            <RefreshCw className={cx('w-3.5 h-3.5', loading && 'animate-spin')} /> Refresh
          </Button>
        </div>
        {loading ? (
          <div className="text-sm text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
        ) : providers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-ink-950 p-6 text-center">
            <CircleDot className="w-5 h-5 text-slate-400 mx-auto mb-2" />
            <p className="text-sm text-slate-500">No providers saved yet.</p>
            <p className="text-xs text-slate-400 mt-1">Pick a service above to add the first one.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {providers.map((p) => (
              <div key={p.id} className={cx(
                'rounded-xl border p-4 transition-colors',
                p.isActive ? 'border-emerald-500/40 bg-emerald-500/[0.04]' : 'border-line bg-white hover:border-[#85866a]/40'
              )}>
                <div className="flex flex-wrap items-start gap-3 justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-charcoal truncate">{p.name}</span>
                      {p.isActive && <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-500/30"><Star className="w-3 h-3" /> Active</Badge>}
                      {p.hasKey ? <Badge className="bg-ink-950 text-slate-500 border-line"><Lock className="w-3 h-3" /> {p.keyMasked}</Badge> : <Badge className="bg-amber-500/10 text-amber-700 border-amber-500/30">No API key stored</Badge>}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 break-all">
                      <span className="text-slate-400">ID:</span> {p.providerId} · {p.baseUrl}
                    </div>
                    <div className="flex flex-wrap gap-1.5 mt-2 text-[11px]">
                      {p.chatModel && <Badge className="bg-ink-950 text-slate-500 border-line">Main: {p.chatModel}</Badge>}
                      {p.visionModel && <Badge className="bg-ink-950 text-slate-500 border-line">Image: {p.visionModel}</Badge>}
                      {p.models?.some((m) => m.reasoning) && <Badge className="bg-ink-950 text-slate-500 border-line"><Brain className="w-3 h-3" /> Reasoning: {p.models.filter((m) => m.reasoning).length}</Badge>}
                      {p.models?.some((m) => m.image) && <Badge className="bg-ink-950 text-slate-500 border-line"><ImageIcon className="w-3 h-3" /> Image: {p.models.filter((m) => m.image).length}</Badge>}
                      {p.models?.length > 0 && <Badge className="bg-ink-950 text-slate-500 border-line">{p.models.length} models</Badge>}
                      {p.sttModel && <Badge className="bg-ink-950 text-slate-500 border-line">STT: {p.sttModel}</Badge>}
                      {p.ttsModel && <Badge className="bg-ink-950 text-slate-500 border-line">TTS: {p.ttsModel}</Badge>}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {confirmDeleteId === p.id ? (
                      <div className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 px-2 py-1">
                        <span className="text-[11px] text-rose-500 font-medium">Delete "{p.name}" and its key?</span>
                        <Button size="sm" variant="danger" onClick={() => remove(p)}>Delete</Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmDeleteId(null)}>Cancel</Button>
                      </div>
                    ) : (
                      <>
                        {!p.isActive && <Button size="sm" variant="secondary" onClick={() => activate(p)}><Star className="w-3.5 h-3.5" /> Activate</Button>}
                        <Button size="sm" variant="secondary" onClick={() => editProvider(p)}><Pencil className="w-3.5 h-3.5" /> Edit</Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmDeleteId(p.id)} aria-label={`Delete ${p.name}`}><Trash2 className="w-3.5 h-3.5" /></Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-4 sm:p-5">
        <details>
          <summary className="flex items-center gap-2 text-sm font-semibold text-charcoal cursor-pointer select-none">
            <ShieldCheck className="w-4 h-4 text-emerald-600" /> How your API key is protected
          </summary>
          {staticPreview ? (
            <ul className="text-xs text-slate-500 space-y-1.5 list-disc pl-5 mt-3">
              <li>Browser mode: the key is stored in this browser only (localStorage). It is not encrypted and it never goes to the PROMPTIQ site.</li>
              <li>Requests go from this browser straight to the provider you set.</li>
              <li>The key field shows only a masked value such as <code className="text-charcoal">••••••••1234</code> after you save.</li>
              <li>Use a limited key. Delete it in the provider console if this computer is shared.</li>
              <li>Deleting a provider removes its stored key from this browser.</li>
            </ul>
          ) : (
            <ul className="text-xs text-slate-500 space-y-1.5 list-disc pl-5 mt-3">
              <li>Keys are stored encrypted (AES-256-GCM) in the local SQLite database. The encryption key stays on the server in <code className="text-charcoal">data/.secret.key</code> (or the <code className="text-charcoal">PROMPTIQ_ENCRYPTION_KEY</code> environment variable).</li>
              <li>The browser only ever sees a masked value such as <code className="text-charcoal">••••••••1234</code>.</li>
              <li>All AI requests are sent from the backend to the Base URL you configure. Keys are never logged.</li>
              <li>Deleting a provider removes its stored key from the database.</li>
              <li>Do not commit the <code className="text-charcoal">data/</code> folder to version control.</li>
            </ul>
          )}
        </details>
      </Card>
    </div>
  );
}

