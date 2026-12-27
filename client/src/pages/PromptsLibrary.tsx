import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { History, Bookmark, Search, Trash2, ArrowLeft, RotateCcw, Clock } from 'lucide-react';
import { api, type ModuleName, type PromptItem } from '../lib/api';
import { MODULE_COLORS, MODULE_LABELS, formatDate } from '../lib/format';
import { useApp } from '../context/AppContext';
import { demoClearHistory, demoDelete, demoGet, demoList, demoRestoreVersion } from '../lib/demo';
import { ResultPanel } from '../components/ResultPanel';
import { Alert, Badge, Button, Card, ConfirmDialog, PageHeader, Select, inputClass, cx, type ConfirmDialogProps } from '../components/ui';

type PendingConfirm = Omit<ConfirmDialogProps, 'onCancel' | 'onConfirm'> & { action: () => void };

const MODULES: ModuleName[] = ['architect', 'generator', 'voice', 'image', 'planner', 'app', 'research'];

export default function PromptsLibrary({ filter }: { filter: 'history' | 'saved' }) {
  const { toast, staticPreview } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<PromptItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [selected, setSelected] = useState<PromptItem | null>(null);
  const [versions, setVersions] = useState<Array<{ id: number; created_at: string }>>([]);
  const [openingId, setOpeningId] = useState<number | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  const openId = Number(searchParams.get('id')) || null;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (staticPreview) {
      const res = demoList(filter, q, moduleFilter);
      setItems(res.items);
      setTotal(res.total);
      setLoading(false);
      return;
    }
    try {
      const params = new URLSearchParams({ filter, limit: '100' });
      if (q.trim()) params.set('q', q.trim());
      if (moduleFilter) params.set('module', moduleFilter);
      const res = await api.get<{ total: number; items: PromptItem[] }>(`/prompts?${params.toString()}`);
      setItems(res.items);
      setTotal(res.total);
    } catch (err: any) {
      setError(err?.message || 'Could not load prompts.');
    } finally {
      setLoading(false);
    }
  }, [filter, q, moduleFilter, staticPreview]);

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const openItem = useCallback(async (id: number) => {
    setOpeningId(id);
    if (staticPreview) {
      const res = demoGet(id);
      if (res) {
        setSelected(res.item);
        setVersions(res.versions);
        setSearchParams({ id: String(id) }, { replace: true });
      } else {
        toast('This demo prompt was not found in this browser.', 'error');
      }
      setOpeningId(null);
      return;
    }
    try {
      const res = await api.get<{ item: PromptItem; versions: Array<{ id: number; created_at: string }> }>(`/prompts/${id}`);
      setSelected(res.item);
      setVersions(res.versions);
      setSearchParams({ id: String(id) }, { replace: true });
    } catch (err: any) {
      toast(err?.message || 'Could not open the prompt.', 'error');
    } finally {
      setOpeningId(null);
    }
  }, [setSearchParams, toast, staticPreview]);

  useEffect(() => {
    if (openId && (!selected || selected.id !== openId)) void openItem(openId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);

  function closeDetail() {
    setSelected(null);
    setVersions([]);
    setSearchParams({}, { replace: true });
  }

  function removeItem(item: PromptItem) {
    setPendingConfirm({
      title: 'Delete this prompt?',
      message: `"${item.title}" will be removed permanently. This cannot be undone.`,
      confirmLabel: 'Delete prompt',
      danger: true,
      action: () => { void doRemoveItem(item); },
    });
  }

  async function doRemoveItem(item: PromptItem) {
    if (staticPreview) {
      demoDelete(item.id);
      toast('Prompt deleted.', 'success');
      if (selected?.id === item.id) closeDetail();
      await load();
      return;
    }
    try {
      await api.del(`/prompts/${item.id}`);
      toast('Prompt deleted.', 'success');
      if (selected?.id === item.id) closeDetail();
      await load();
    } catch (err: any) {
      toast(err?.message || 'Delete failed.', 'error');
    }
  }

  function clearHistory() {
    setPendingConfirm({
      title: 'Clear history?',
      message: 'All history items that are not saved will be deleted. Saved prompts stay.',
      confirmLabel: 'Clear history',
      danger: true,
      action: () => { void doClearHistory(); },
    });
  }

  async function doClearHistory() {
    if (staticPreview) {
      const deleted = demoClearHistory();
      toast(`Cleared ${deleted} history item(s).`, 'success');
      closeDetail();
      await load();
      return;
    }
    try {
      const res = await api.post<{ deleted: number }>('/prompts/clear-history');
      toast(`Cleared ${res.deleted} history item(s).`, 'success');
      closeDetail();
      await load();
    } catch (err: any) {
      toast(err?.message || 'Could not clear history.', 'error');
    }
  }

  async function refreshDetail(id: number) {
    if (staticPreview) {
      const res = demoGet(id);
      if (res) {
        setSelected(res.item);
        setVersions(res.versions);
      }
      load();
      return;
    }
    try {
      const res = await api.get<{ item: PromptItem; versions: Array<{ id: number; created_at: string }> }>(`/prompts/${id}`);
      setSelected(res.item);
      setVersions(res.versions);
    } catch { /* keep current detail */ }
    load();
  }

  function restoreVersion(versionId: number) {
    if (!selected) return;
    const itemId = selected.id;
    setPendingConfirm({
      title: 'Restore this version?',
      message: 'The current text is kept as an older version, so nothing is lost.',
      confirmLabel: 'Restore version',
      action: () => { void doRestoreVersion(itemId, versionId); },
    });
  }

  async function doRestoreVersion(itemId: number, versionId: number) {
    if (staticPreview) {
      if (!demoRestoreVersion(itemId, versionId)) {
        toast('This version was not found in browser storage.', 'error');
        return;
      }
      toast('Version restored.', 'success');
      await refreshDetail(itemId);
      return;
    }
    try {
      const v = await api.get<{ version: { output: string } }>(`/prompts/${itemId}/versions/${versionId}`);
      await api.put(`/prompts/${itemId}`, { output: v.version.output });
      toast('Version restored.', 'success');
      await refreshDetail(itemId);
    } catch (err: any) {
      toast(err?.message || 'Restore failed.', 'error');
    }
  }

  const isHistory = filter === 'history';

  return (
    <div className="space-y-6">
      <PageHeader
        title={isHistory ? 'Prompt History' : 'Saved Prompts'}
        subtitle={isHistory
          ? 'Every new generation is stored here automatically and stays available after a restart.'
          : 'Prompts you saved for quick reuse. They stay here even when history is cleared.'}
        icon={isHistory ? <History className="w-5 h-5" /> : <Bookmark className="w-5 h-5" />}
      />

      {selected ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={closeDetail}><ArrowLeft className="w-4 h-4" /> Back to list</Button>
            <Badge className={`${MODULE_COLORS[selected.module] || MODULE_COLORS.generator}`}>{MODULE_LABELS[selected.module] || selected.module}</Badge>
            <span className="text-xs text-slate-500">Created {formatDate(selected.createdAt)} · Updated {formatDate(selected.updatedAt)}</span>
            <Button variant="danger" size="sm" className="ml-auto" onClick={() => removeItem(selected)}><Trash2 className="w-3.5 h-3.5" /> Delete</Button>
          </div>
          {selected.userInput && (
            <Card className="p-4">
              <div className="text-[11px] uppercase tracking-wide text-slate-500 mb-1">Original request</div>
              <div className="text-sm text-slate-300 whitespace-pre-wrap break-words">{selected.userInput}</div>
            </Card>
          )}
          <ResultPanel
            output={selected.output}
            meta={selected.meta}
            promptId={selected.id}
            isSaved={selected.isSaved}
            moduleLabel={MODULE_LABELS[selected.module] || selected.module}
            onOutputChange={(text) => { setSelected((s) => (s ? { ...s, output: text } : s)); void refreshDetail(selected.id); }}
            onSavedChange={(saved) => { setSelected((s) => (s ? { ...s, isSaved: saved } : s)); load(); }}
          />
          <Card className="p-4">
            <div className="text-sm font-semibold text-charcoal mb-2">Saved versions</div>
            {versions.length === 0 ? (
              <p className="text-xs text-slate-500">No older versions yet. A version is stored each time the output is edited or transformed.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {versions.map((v, i) => (
                  <Button key={v.id} size="sm" variant="secondary" onClick={() => restoreVersion(v.id)} title="Restore this version">
                    <Clock className="w-3 h-3" /> {i === 0 ? 'Previous' : `Older #${i + 1}`} · {formatDate(v.created_at)}
                    <RotateCcw className="w-3 h-3 opacity-70" />
                  </Button>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-500 mt-2">Each time you apply an edit or a transform above, the old text appears here as a new version.</p>
          </Card>
        </div>
      ) : (
        <>
          <Card className="p-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search title, request or output…"
                  className={cx(inputClass, 'pl-9')}
                  aria-label="Search prompts"
                />
              </div>
              <Select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} className="sm:w-56" aria-label="Filter by module">
                <option value="">All modules</option>
                {MODULES.map((m) => <option key={m} value={m}>{MODULE_LABELS[m]}</option>)}
              </Select>
              {isHistory && (
                <Button variant="danger" onClick={clearHistory} disabled={items.length === 0}><Trash2 className="w-4 h-4" /> Clear history</Button>
              )}
            </div>
            <div className="text-[11px] text-slate-500 mt-2">Showing {items.length} of {total} item(s).</div>
          </Card>

          {error && <Alert kind="error">{error}</Alert>}

          <Card className="divide-y divide-ink-700/60 overflow-hidden">
            {loading && items.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">Loading…</div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                {isHistory ? 'No history yet. Generate a prompt to see it here.' : 'No saved prompts yet. Press "Save" on any result to keep it here.'}
              </div>
            ) : items.map((item) => (
              <div key={item.id} className="flex items-center gap-3 px-4 py-3 hover:bg-ink-800/50 transition-colors">
                <button onClick={() => openItem(item.id)} className="flex items-center gap-3 flex-1 min-w-0 text-left focus-visible:outline-none">
                  <Badge className={`${MODULE_COLORS[item.module] || MODULE_COLORS.generator} shrink-0 hidden sm:inline-flex`}>{MODULE_LABELS[item.module] || item.module}</Badge>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-slate-100 truncate">{item.title}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      <span className="sm:hidden">{MODULE_LABELS[item.module]} · </span>
                      {formatDate(item.updatedAt)}{item.model ? ` · ${item.model}` : ''}{item.isSaved ? ' · Saved' : ''}
                    </div>
                  </div>
                </button>
                {openingId === item.id && <span className="text-[11px] text-slate-500">Opening…</span>}
                {item.isSaved && <Bookmark className="w-3.5 h-3.5 text-accent-400 shrink-0" aria-label="Saved" />}
                <Button size="sm" variant="ghost" onClick={() => removeItem(item)} title="Delete" aria-label={`Delete ${item.title}`}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}
          </Card>
        </>
      )}

      {pendingConfirm && (
        <ConfirmDialog
          title={pendingConfirm.title}
          message={pendingConfirm.message}
          confirmLabel={pendingConfirm.confirmLabel}
          danger={pendingConfirm.danger}
          onCancel={() => setPendingConfirm(null)}
          onConfirm={() => { const run = pendingConfirm.action; setPendingConfirm(null); run(); }}
        />
      )}
    </div>
  );
}
