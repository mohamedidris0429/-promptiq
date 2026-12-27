import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Puzzle, Plus, Pencil, Trash2, Search, CheckCircle2, X, Sparkles } from 'lucide-react';
import {
  pluginList, pluginSetEnabled, pluginAdd, pluginUpdate, pluginDelete,
  pluginTemplateLabel, PLUGIN_TEMPLATE_FILTERS,
  type Plugin,
} from '../lib/plugins';
import { useApp } from '../context/AppContext';
import { Alert, Badge, Button, Card, ConfirmDialog, Field, PageHeader, Select, TextArea, inputClass, cx } from '../components/ui';

function Switch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      aria-label={label}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85866a]/50 px-2.5 py-1 text-[11px] font-medium',
        on ? 'border-[#85866a] bg-[#f0f0e8] text-charcoal' : 'border-line bg-white text-slate-400 hover:border-[#85866a]/60'
      )}
    >
      <span className={cx('relative inline-block w-6 h-3.5 rounded-full transition-colors shrink-0', on ? 'bg-[#85866a]' : 'bg-ink-600')}>
        <span className={cx('absolute top-0.5 w-2.5 h-2.5 rounded-full bg-white shadow-sm transition-all', on ? 'left-3' : 'left-0.5')} />
      </span>
      {on ? 'On' : 'Off'}
    </button>
  );
}

interface FormState {
  id: string | null;
  name: string;
  description: string;
  template: string;
  instruction: string;
}

const EMPTY_FORM: FormState = { id: null, name: '', description: '', template: 'all', instruction: '' };

export default function PluginsPage() {
  const { toast } = useApp();
  const [plugins, setPlugins] = useState<Plugin[]>(() => pluginList());
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Plugin | null>(null);

  function reload() {
    setPlugins(pluginList());
  }

  function toggle(plugin: Plugin) {
    pluginSetEnabled(plugin.id, !plugin.enabled);
    reload();
    toast(`${plugin.name} ${plugin.enabled ? 'turned off' : 'turned on'}.`, 'success');
  }

  function startEdit(plugin: Plugin) {
    setForm({ id: plugin.id, name: plugin.name, description: plugin.description, template: plugin.template, instruction: plugin.instruction });
    setFormOpen(true);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function saveCustom() {
    if (!form.name.trim()) { setError('Give the plugin a name.'); return; }
    if (!form.instruction.trim()) { setError('Write the instruction the plugin adds to the prompt.'); return; }
    if (form.id) {
      pluginUpdate(form.id, { name: form.name, description: form.description, template: form.template, instruction: form.instruction });
      toast('Plugin updated.', 'success');
    } else {
      pluginAdd({ name: form.name, description: form.description, template: form.template, instruction: form.instruction });
      toast('Plugin created and turned on.', 'success');
    }
    setForm(EMPTY_FORM);
    setFormOpen(false);
    setError(null);
    reload();
  }

  function removeCustom(plugin: Plugin) {
    pluginDelete(plugin.id);
    if (form.id === plugin.id) { setForm(EMPTY_FORM); setFormOpen(false); }
    reload();
    toast('Plugin deleted.', 'success');
  }

  const builtins = plugins.filter((p) => p.builtin);
  const custom = plugins.filter((p) => !p.builtin);
  const enabledCount = plugins.filter((p) => p.enabled).length;

  const filterPlugins = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return (list: Plugin[]) => list;
    return (list: Plugin[]) => list.filter((p) =>
      p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || p.instruction.toLowerCase().includes(q)
    );
  }, [query]);

  const shownBuiltins = filterPlugins(builtins);
  const shownCustom = filterPlugins(custom);

  return (
    <div className="space-y-6 rise-in">
      <PageHeader
        title="Plugins"
        subtitle="Plugins are small add-ons for prompt generation. Turn on a plugin and its instruction is added to every Prompt Studio prompt for the matching template. You can also create your own plugins."
        icon={<Puzzle className="w-5 h-5" />}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge className="bg-white text-slate-400 border-line"><CheckCircle2 className="w-3 h-3 text-olive" /> {enabledCount} plugin(s) on</Badge>
        <Badge className="bg-white text-slate-400 border-line"><Puzzle className="w-3 h-3 text-olive" /> {custom.length} custom</Badge>
        <Button className="ml-auto" variant="primary" onClick={() => { setForm(EMPTY_FORM); setFormOpen((v) => !v); setError(null); }}>
          {formOpen && !form.id ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />} {formOpen && !form.id ? 'Close' : 'New plugin'}
        </Button>
      </div>

      {formOpen && (
        <Card className="p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-8 h-8 rounded-lg bg-softblack text-[#e8e2d4] flex items-center justify-center"><Sparkles className="w-4 h-4" /></div>
            <div>
              <div className="text-sm font-semibold text-charcoal">{form.id ? 'Edit plugin' : 'Create a custom plugin'}</div>
              <div className="text-[11px] text-slate-500">The instruction is added to the prompt when the plugin is on.</div>
            </div>
          </div>
          {error && <div className="mb-3"><Alert kind="error" onClose={() => setError(null)}>{error}</Alert></div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Plugin name">
              <input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. WhatsApp CTA"
                maxLength={60}
                className={inputClass}
                aria-label="Plugin name"
              />
            </Field>
            <Field label="Applies to">
              <Select value={form.template} onChange={(e) => setForm((f) => ({ ...f, template: e.target.value }))} aria-label="Applies to">
                {PLUGIN_TEMPLATE_FILTERS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
            </Field>
          </div>
          <div className="mt-3">
            <Field label="Short description" hint="One line that explains what the plugin adds.">
              <input
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="e.g. Adds a WhatsApp contact button with a ready message."
                maxLength={160}
                className={inputClass}
                aria-label="Plugin description"
              />
            </Field>
          </div>
          <div className="mt-3">
            <Field label="Instruction">
              <TextArea
                value={form.instruction}
                onChange={(e) => setForm((f) => ({ ...f, instruction: e.target.value }))}
                placeholder="e.g. Add a clear WhatsApp call-to-action button with a ready-to-send message template."
                rows={3}
                maxLength={1000}
                aria-label="Plugin instruction"
              />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={saveCustom}>{form.id ? 'Save changes' : 'Create plugin'}</Button>
            <Button variant="secondary" onClick={() => { setForm(EMPTY_FORM); setFormOpen(false); setError(null); }}>Cancel</Button>
          </div>
        </Card>
      )}

      <Card className="p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search plugins…"
            className={cx(inputClass, 'pl-9')}
            aria-label="Search plugins"
          />
        </div>
      </Card>

      <section>
        <h2 className="text-sm font-semibold text-charcoal mb-3">Built-in plugins</h2>
        {shownBuiltins.length === 0 ? (
          <Card className="p-6 text-center text-sm text-slate-500">No built-in plugin matches your search.</Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {shownBuiltins.map((p) => (
              <Card key={p.id} className={cx('p-4 transition-shadow', p.enabled && 'border-olive/50 shadow-[0_1px_2px_rgba(23,23,23,0.04),0_14px_34px_-24px_rgba(133,134,106,0.7)]')}>
                <div className="flex items-start gap-3">
                  <div className={cx('w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border', p.enabled ? 'bg-softblack text-[#e8e2d4] border-softblack' : 'bg-ink-950 text-charcoal border-line')}>
                    <Puzzle className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-charcoal">{p.name}</span>
                      <Badge className="bg-white text-slate-400 border-line">{pluginTemplateLabel(p.template)}</Badge>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">{p.description}</p>
                    <p className="text-[11px] text-slate-500 mt-2 leading-relaxed line-clamp-2">“{p.instruction}”</p>
                  </div>
                  <Switch on={p.enabled} onClick={() => toggle(p)} label={`${p.enabled ? 'Turn off' : 'Turn on'} ${p.name}`} />
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-sm font-semibold text-charcoal mb-3">My plugins</h2>
        {shownCustom.length === 0 ? (
          <Card className="p-6 text-center text-sm text-slate-500">
            {custom.length === 0 ? 'No custom plugins yet. Press "New plugin" to create one.' : 'No custom plugin matches your search.'}
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {shownCustom.map((p) => (
              <Card key={p.id} className={cx('p-4 transition-shadow', p.enabled && 'border-olive/50')}>
                <div className="flex items-start gap-3">
                  <div className={cx('w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border', p.enabled ? 'bg-olive text-white border-olive' : 'bg-ink-950 text-charcoal border-line')}>
                    <Puzzle className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-charcoal">{p.name}</span>
                      <Badge className="bg-white text-slate-400 border-line">{pluginTemplateLabel(p.template)}</Badge>
                      <Badge className="bg-white text-slate-400 border-line">Custom</Badge>
                    </div>
                    {p.description && <p className="text-xs text-slate-400 mt-1 leading-relaxed">{p.description}</p>}
                    <p className="text-[11px] text-slate-500 mt-2 leading-relaxed line-clamp-2">“{p.instruction}”</p>
                    <div className="mt-3 flex items-center gap-2">
                      <Button size="sm" variant="secondary" onClick={() => startEdit(p)}><Pencil className="w-3.5 h-3.5" /> Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => setPendingDelete(p)} aria-label={`Delete ${p.name}`}><Trash2 className="w-3.5 h-3.5" /> Delete</Button>
                    </div>
                  </div>
                  <Switch on={p.enabled} onClick={() => toggle(p)} label={`${p.enabled ? 'Turn off' : 'Turn on'} ${p.name}`} />
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <Card className="p-4 sm:p-5">
        <div className="text-xs text-slate-500 leading-relaxed">
          <strong className="text-charcoal font-medium">How plugins work:</strong> open <Link to="/studio" className="underline text-brand-200">Prompt Studio</Link> and your enabled plugins show as chips above the message box. When you send a message, each matching plugin adds its instruction to the prompt. Plugins work in demo mode too. They are stored in this browser only.
        </div>
      </Card>

      {pendingDelete && (
        <ConfirmDialog
          title="Delete this plugin?"
          message={`"${pendingDelete.name}" will be removed from My plugins. This cannot be undone.`}
          confirmLabel="Delete plugin"
          danger
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => { removeCustom(pendingDelete); setPendingDelete(null); }}
        />
      )}
    </div>
  );
}
