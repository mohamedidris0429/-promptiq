import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  MessageSquareCode, Plus, Trash2, Pencil, Send, Copy, Check, Download, Sparkles, Layers,
  FileText, FileJson, Settings2, ChevronDown, Wand2, Loader2, ArrowRight, GitCompare, X, Puzzle,
  FolderKanban, Mic, Volume2, RotateCcw, Upload, Bot, Terminal, Command, Lightbulb,
} from 'lucide-react';
import { api, type GenerateResponse } from '../lib/api';
import { copyText, downloadTxt, downloadMarkdown, formatDate, stripMarkdown } from '../lib/format';
import {
  STUDIO_TEMPLATES, STUDIO_TONES, STUDIO_LENGTHS, STUDIO_LANGUAGES, STUDIO_MODES,
  STUDIO_COMMANDS, STUDIO_MENTIONS,
  studioList, studioCreate, studioGet, studioUpdate, studioDelete, studioImportSession, studioMessage, studioVersion,
  studioTitleFromText, buildStudioPrompt, buildStudioInput, buildStudioPlan,
  parseStudioInput, diffLines, textStats,
  type StudioSession, type StudioSettings, type StudioMessage, type StudioProjectContext,
} from '../lib/promptStudio';
import {
  projectList, projectCreate, projectUpdate, projectDelete, projectGet,
  commandList, commandAdd, commandDelete,
  agentList, agentAdd, agentDelete, type StudioAgent,
} from '../lib/studioExtras';
import { pluginList, pluginInstructions, pluginSetEnabled, type Plugin } from '../lib/plugins';
import { useApp } from '../context/AppContext';
import { Alert, Badge, Button, Card, ConfirmDialog, PageHeader, Select, TextArea, cx, type ConfirmDialogProps } from '../components/ui';

function safeName(name: string): string {
  return name.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'prompt-studio';
}

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const EMPTY_CMD = { trigger: '', description: '', instruction: '' };
const GUIDE_KEY = 'promptiq-studio-guide-dismissed';

type StudioDialog = Omit<ConfirmDialogProps, 'onCancel'>;

export default function PromptStudioPage() {
  const { staticPreview, browserAI, toast } = useApp();
  const [sessions, setSessions] = useState<StudioSession[]>(() => studioList());
  const [activeId, setActiveId] = useState<string | null>(() => studioList()[0]?.id || null);
  const [projects, setProjects] = useState(() => projectList());
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [projectPanelOpen, setProjectPanelOpen] = useState(false);
  const [commands, setCommands] = useState(() => commandList());
  const [commandsOpen, setCommandsOpen] = useState(false);
  const [cmdForm, setCmdForm] = useState(EMPTY_CMD);
  const [agents, setAgents] = useState<StudioAgent[]>(() => agentList());
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [plugins, setPlugins] = useState<Plugin[]>(() => pluginList());
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [showSystem, setShowSystem] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareAId, setCompareAId] = useState('');
  const [compareBId, setCompareBId] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [dialog, setDialog] = useState<StudioDialog | null>(null);
  const [showGuide, setShowGuide] = useState(() => {
    try { return localStorage.getItem(GUIDE_KEY) !== '1'; } catch { return true; }
  });
  const recognitionRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const active = useMemo(() => sessions.find((s) => s.id === activeId) || null, [sessions, activeId]);
  const selectedVersion = active
    ? active.versions.find((v) => v.id === selectedVersionId) || active.versions[active.versions.length - 1] || null
    : null;

  const versions = active?.versions || [];
  const compareB = versions.find((v) => v.id === compareBId) || versions[versions.length - 1] || null;
  const compareA = versions.find((v) => v.id === compareAId) || versions[versions.length - 2] || versions[0] || null;
  const compareDiff = useMemo(
    () => (compareA && compareB ? diffLines(compareA.prompt, compareB.prompt) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [compareA?.id, compareB?.id]
  );

  const visibleSessions = useMemo(
    () => (projectFilter === 'all' ? sessions : sessions.filter((s) => s.projectId === projectFilter)),
    [sessions, projectFilter]
  );
  const activeProject = projectFilter !== 'all' ? projects.find((p) => p.id === projectFilter) || null : null;

  const applicablePlugins = useMemo(() => {
    const template = active?.settings.template || 'general';
    return plugins.filter((p) => p.template === 'all' || p.template === template);
  }, [plugins, active?.settings.template]);

  // Ctrl/Cmd + K starts a new session; the command palette sends studio actions too.
  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        startSession('general');
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectFilter]);

  useEffect(() => {
    function onAction(e: Event) {
      const action = (e as CustomEvent<{ action?: string }>).detail?.action;
      if (action === 'new-session') startSession('general');
      if (action === 'toggle-plan' && active) updateSettings({ workMode: active.settings.workMode === 'plan' ? 'build' : 'plan' });
      if (action === 'toggle-compare' && active && active.versions.length >= 2) setCompareOpen((v) => !v);
    }
    window.addEventListener('promptiq:studio-action', onAction);
    return () => window.removeEventListener('promptiq:studio-action', onAction);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, projectFilter]);

  useEffect(() => () => {
    window.speechSynthesis?.cancel();
    recognitionRef.current?.stop?.();
  }, []);

  function refresh() {
    setSessions(studioList());
  }

  function closeDialog() {
    setDialog(null);
  }

  function dismissGuide() {
    try { localStorage.setItem(GUIDE_KEY, '1'); } catch { /* ignore */ }
    setShowGuide(false);
  }

  function stopSpeaking() {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }

  function selectSession(id: string) {
    setActiveId(id);
    setSelectedVersionId(null);
    setCompareOpen(false);
    setEditingMsgId(null);
    setError(null);
    setInput('');
    setShowSystem(false);
    stopSpeaking();
  }

  function startSession(templateId = 'general') {
    const projectId = projectFilter !== 'all' ? projectFilter : null;
    const session = studioCreate(templateId, projectId);
    setSessions(studioList());
    setActiveId(session.id);
    setSelectedVersionId(null);
    setCompareOpen(false);
    setEditingMsgId(null);
    setError(null);
    setInput('');
    setShowSystem(false);
    return session;
  }

  function renameSession(session: StudioSession) {
    setDialog({
      title: 'Rename chat',
      inputLabel: 'Chat name',
      initialValue: session.title,
      placeholder: 'e.g. Gym landing page',
      confirmLabel: 'Save name',
      onConfirm: (name) => {
        studioUpdate(session.id, { title: studioTitleFromText(name) });
        refresh();
      },
    });
  }

  function removeSession(session: StudioSession) {
    setDialog({
      title: 'Delete this chat?',
      message: `"${session.title}" and its prompt versions will be removed from this browser. This cannot be undone.`,
      confirmLabel: 'Delete chat',
      danger: true,
      onConfirm: () => {
        studioDelete(session.id);
        const list = studioList();
        setSessions(list);
        if (activeId === session.id) {
          const next = list.find((s) => projectFilter === 'all' || s.projectId === projectFilter);
          if (next) selectSession(next.id);
          else { setActiveId(null); setSelectedVersionId(null); setEditingMsgId(null); setInput(''); }
        }
      },
    });
  }

  function updateSettings(patch: Partial<StudioSettings>) {
    if (!active) return;
    studioUpdate(active.id, { settings: { ...active.settings, ...patch } });
    refresh();
  }

  // ---------- Projects ----------

  function newProject() {
    setDialog({
      title: 'New project',
      message: 'A project keeps your custom instructions and notes for every chat inside it.',
      inputLabel: 'Project name',
      placeholder: 'e.g. FreshFit Gym website',
      confirmLabel: 'Create project',
      onConfirm: (name) => {
        const project = projectCreate(name);
        setProjects(projectList());
        setProjectFilter(project.id);
        setProjectPanelOpen(true);
        toast(`Project "${project.name}" created. Add instructions below.`, 'success');
      },
    });
  }

  function patchProject(patch: { name?: string; instructions?: string; notes?: string }) {
    if (!activeProject) return;
    projectUpdate(activeProject.id, patch);
    setProjects(projectList());
  }

  function removeProject() {
    if (!activeProject) return;
    const project = activeProject;
    setDialog({
      title: 'Delete this project?',
      message: `"${project.name}" will be removed. Its chats stay, but they leave the project.`,
      confirmLabel: 'Delete project',
      danger: true,
      onConfirm: () => {
        sessions.filter((s) => s.projectId === project.id).forEach((s) => studioUpdate(s.id, { projectId: null }));
        projectDelete(project.id);
        setProjects(projectList());
        setProjectFilter('all');
        setProjectPanelOpen(false);
        refresh();
        toast('Project deleted.', 'success');
      },
    });
  }

  function projectContextFor(session: StudioSession): StudioProjectContext | undefined {
    if (!session.projectId) return undefined;
    const project = projectGet(session.projectId);
    if (!project) return undefined;
    if (!project.instructions.trim() && !project.notes.trim()) return undefined;
    return { name: project.name, instructions: project.instructions, notes: project.notes };
  }

  // ---------- Plugins, agents, commands ----------

  function togglePlugin(id: string) {
    const plugin = plugins.find((p) => p.id === id);
    if (!plugin) return;
    pluginSetEnabled(id, !plugin.enabled);
    setPlugins(pluginList());
  }

  function applyAgent(id: string) {
    setSelectedAgentId(id);
    const agent = agents.find((a) => a.id === id);
    if (!agent || !active) return;
    updateSettings({ ...agent.settings });
    toast(`Agent "${agent.name}" applied.`, 'success');
  }

  function saveAgent() {
    if (!active) return;
    const s = active.settings;
    setDialog({
      title: 'Save as agent',
      message: 'An agent saves your current template, tone, length, mode and system instruction as a reusable preset.',
      inputLabel: 'Agent name',
      placeholder: 'e.g. My landing page style',
      confirmLabel: 'Save agent',
      onConfirm: (name) => {
        const created = agentAdd(name, { template: s.template, tone: s.tone, length: s.length, mode: s.mode, workMode: s.workMode, system: s.system });
        if (!created) { toast('Could not save the agent.', 'error'); return; }
        setAgents(agentList());
        setSelectedAgentId(created.id);
        toast(`Agent "${created.name}" saved.`, 'success');
      },
    });
  }

  function removeAgent() {
    const agent = agents.find((a) => a.id === selectedAgentId);
    if (!agent || agent.builtin) return;
    setDialog({
      title: 'Delete this agent?',
      message: `"${agent.name}" will be removed from your agent list.`,
      confirmLabel: 'Delete agent',
      danger: true,
      onConfirm: () => {
        agentDelete(agent.id);
        setAgents(agentList());
        setSelectedAgentId('');
        toast('Agent deleted.', 'success');
      },
    });
  }

  function saveCommand() {
    const created = commandAdd(cmdForm);
    if (!created) { toast('Add a trigger (letters only) and an instruction. The trigger must be new.', 'error'); return; }
    setCommands(commandList());
    setCmdForm(EMPTY_CMD);
    toast(`Command /${created.trigger} added.`, 'success');
  }

  function removeCommand(id: string) {
    commandDelete(id);
    setCommands(commandList());
    toast('Command deleted.', 'success');
  }

  // ---------- Chat ----------

  function slashCommandList() {
    return [
      ...STUDIO_COMMANDS,
      ...commands.map((c) => ({ cmd: `/${c.trigger}`, hint: c.description })),
    ];
  }

  async function send(preset?: string) {
    const raw = (preset ?? input).trim();
    if (!raw || busy) return;
    const parsed = parseStudioInput(raw, commands);
    let session = active;
    if (!session) session = startSession(parsed.settingsPatch.template || 'general');
    const settings: StudioSettings = { ...session.settings, ...parsed.settingsPatch };

    if (parsed.settingsOnly) {
      studioUpdate(session.id, { settings });
      refresh();
      setInput('');
      return;
    }

    const userMsg = studioMessage('user', parsed.effectiveText);
    const messages = [...session.messages, userMsg];
    const title = session.messages.length === 0 ? studioTitleFromText(parsed.effectiveText) : session.title;
    studioUpdate(session.id, { messages, title, settings });
    refresh();
    setInput('');
    stopSpeaking();

    if (settings.workMode === 'plan') {
      const plan = buildStudioPlan({ messages, settings, pluginInstructions: pluginInstructions(pluginList(), settings.template), projectContext: projectContextFor(session) });
      const planMsg = studioMessage('assistant', plan, 'plan');
      studioUpdate(session.id, { messages: [...messages, planMsg], pendingPlan: plan });
      refresh();
      return;
    }

    await buildPrompt(session.id, messages, settings);
  }

  async function buildPrompt(sessionId: string, messages: StudioMessage[], settings: StudioSettings) {
    const session = studioGet(sessionId);
    if (!session) return;
    setBusy(true);
    setError(null);
    const previousPrompt = session.versions[session.versions.length - 1]?.prompt || '';
    const nextLabel = `v${session.versions.length + 1}`;
    const pluginNotes = pluginInstructions(pluginList(), settings.template);
    const projectContext = projectContextFor(session);
    const extras: string[] = [];
    if (pluginNotes.length > 0) extras.push(`${pluginNotes.length} plugin(s)`);
    if (projectContext) extras.push('project instructions');
    const stepExtra = extras.length > 0 ? `\n5. Applied ${extras.join(' and ')}.` : '';

    try {
      let prompt: string;
      let stepsNote: string;

      if (staticPreview && !browserAI) {
        prompt = buildStudioPrompt({ messages, settings, previousPrompt, pluginInstructions: pluginNotes, projectContext });
        prompt = `${previousPrompt ? '> Demo mode: local refinement of the previous draft. Not AI output.' : '> Demo mode: built in your browser from a local template. Not AI output.'}\n\n${prompt}`;
        const templateLabel = STUDIO_TEMPLATES.find((t) => t.id === settings.template)?.label || 'General';
        stepsNote = [
          `**Prompt ${nextLabel} ready (demo template).**`,
          '',
          'Steps:',
          '1. Read your message and the earlier notes in this session.',
          `2. Applied template: ${templateLabel}.`,
          '3. Structured role, requirements, tone and output format.',
          '4. Updated the live prompt panel.',
        ].join('\n') + stepExtra;
      } else {
        const res = await api.post<GenerateResponse>('/ai/prompt/generate', {
          input: buildStudioInput({ messages, settings, previousPrompt, pluginInstructions: pluginNotes, projectContext }),
          module: 'generator',
          language: settings.language,
          mode: settings.mode,
          action: 'new',
        });
        prompt = res.needsClarification
          ? `The model needs more detail:\n\n${(res.questions || []).map((q) => `- ${q}`).join('\n')}\n\nReply below with the answers and send again.`
          : (res.output || '').trim();
        stepsNote = [
          `**Prompt ${nextLabel} ready.**`,
          '',
          'Steps:',
          '1. Sent the session context and settings to the model.',
          '2. Saved the returned prompt as a new version.',
          '3. Updated the live prompt panel.',
        ].join('\n') + (extras.length > 0 ? `\n4. Applied ${extras.join(' and ')}.` : '');
      }

      const version = studioVersion(session.versions.length + 1, prompt);
      const nextVersions = [...session.versions, version];
      const assistantMsg = studioMessage('assistant', stepsNote, 'prompt');
      studioUpdate(sessionId, { messages: [...messages, assistantMsg], versions: nextVersions, pendingPlan: '', settings });
      refresh();
      setSelectedVersionId(version.id);
      setCompareOpen(false);
      setCompareAId('');
      setCompareBId('');
    } catch (err: any) {
      setError(err?.message || 'Could not build the prompt.');
    } finally {
      setBusy(false);
    }
  }

  async function buildFromPlan() {
    if (!active || busy) return;
    await buildPrompt(active.id, active.messages, active.settings);
  }

  function regenerate() {
    if (!active || busy) return;
    if (active.settings.workMode === 'plan' && active.pendingPlan) { void buildFromPlan(); return; }
    void buildPrompt(active.id, active.messages, active.settings);
  }

  function startEditMessage(m: StudioMessage) {
    setEditingMsgId(m.id);
    setEditDraft(m.content);
    setError(null);
  }

  async function saveEditMessage(m: StudioMessage) {
    if (!active || busy) return;
    const content = editDraft.trim();
    if (!content) { toast('Message cannot be empty.', 'error'); return; }
    const idx = active.messages.findIndex((x) => x.id === m.id);
    if (idx < 0) return;
    const edited: StudioMessage = { ...m, content };
    const messages = [...active.messages.slice(0, idx), edited];
    studioUpdate(active.id, { messages, pendingPlan: '' });
    refresh();
    setEditingMsgId(null);
    if (active.settings.workMode === 'plan') {
      const plan = buildStudioPlan({ messages, settings: active.settings, pluginInstructions: pluginInstructions(pluginList(), active.settings.template), projectContext: projectContextFor(active) });
      studioUpdate(active.id, { messages: [...messages, studioMessage('assistant', plan, 'plan')], pendingPlan: plan });
      refresh();
      return;
    }
    await buildPrompt(active.id, messages, active.settings);
  }

  function deleteMessage(m: StudioMessage) {
    if (!active) return;
    const messages = active.messages.filter((x) => x.id !== m.id);
    studioUpdate(active.id, { messages });
    refresh();
    if (editingMsgId === m.id) setEditingMsgId(null);
  }

  async function copyMessage(text: string) {
    const ok = await copyText(text);
    toast(ok ? 'Copied.' : 'Copy failed. Select the text and copy it manually.', ok ? 'success' : 'error');
  }

  function toggleMic() {
    const w = window as any;
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) { toast('Voice input is not supported in this browser. Try Chrome or Edge.', 'error'); return; }
    if (listening) { recognitionRef.current?.stop?.(); setListening(false); return; }
    const rec = new SR();
    const lang = active?.settings.language;
    rec.lang = lang === 'tamil' ? 'ta-IN' : lang === 'hindi' ? 'hi-IN' : 'en-IN';
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event: any) => {
      const text = Array.from(event.results).map((r: any) => r[0]?.transcript || '').join(' ').trim();
      if (text) setInput((v) => `${v}${v && !v.endsWith(' ') ? ' ' : ''}${text}`);
    };
    rec.onerror = () => { setListening(false); toast('Voice input failed. Check the microphone permission.', 'error'); };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  }

  function toggleReadAloud() {
    if (!selectedVersion) return;
    if (speaking) { stopSpeaking(); return; }
    if (!('speechSynthesis' in window)) { toast('Read aloud is not supported in this browser.', 'error'); return; }
    const u = new SpeechSynthesisUtterance(stripMarkdown(selectedVersion.prompt).slice(0, 5000));
    u.lang = active?.settings.language === 'tamil' ? 'ta-IN' : active?.settings.language === 'hindi' ? 'hi-IN' : 'en-IN';
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    setSpeaking(true);
  }

  // ---------- Export / import ----------

  async function copyPrompt() {
    if (!selectedVersion) return;
    const ok = await copyText(selectedVersion.prompt);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
      toast('Prompt copied.', 'success');
    } else {
      toast('Copy failed. Select the text and copy it manually.', 'error');
    }
  }

  function exportPrompt(kind: 'txt' | 'md' | 'json') {
    if (!active || !selectedVersion) return;
    const base = `${safeName(active.title)}-${selectedVersion.label}`;
    if (kind === 'txt') downloadTxt(base, selectedVersion.prompt);
    else if (kind === 'md') downloadMarkdown(base, selectedVersion.prompt);
    else downloadJson(base, { title: active.title, exportedAt: new Date().toISOString(), settings: active.settings, version: selectedVersion.label, prompt: selectedVersion.prompt, messages: active.messages, versions: active.versions });
    toast(`${kind.toUpperCase()} file exported.`, 'success');
  }

  function exportSession() {
    if (!active) return;
    downloadJson(`${safeName(active.title)}-session`, { kind: 'promptiq-studio-session', title: active.title, settings: active.settings, messages: active.messages, versions: active.versions });
    toast('Session exported as JSON.', 'success');
  }

  function importSession(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        const session = studioImportSession(data);
        if (!session) { toast('This file is not a valid Prompt Studio session.', 'error'); return; }
        refresh();
        selectSession(session.id);
        setProjectFilter('all');
        toast('Session imported.', 'success');
      } catch {
        toast('Could not read this file. Use a session JSON export.', 'error');
      }
    };
    reader.readAsText(file);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
      e.preventDefault();
      void send();
    }
  }

  // ---------- Derived UI helpers ----------

  const templateExample = active
    ? STUDIO_TEMPLATES.find((t) => t.id === active.settings.template)?.example || STUDIO_TEMPLATES[0].example
    : STUDIO_TEMPLATES[0].example;

  const allCommands = slashCommandList();
  const slashMatches = input.startsWith('/') && !/\s/.test(input)
    ? allCommands.filter((c) => c.cmd.slice(1).startsWith(input.slice(1).toLowerCase()))
    : [];
  const mentionMatch = input.match(/(?:^|\s)@([a-z]*)$/i);
  const mentionMatches = mentionMatch
    ? STUDIO_MENTIONS.filter((m) => m.template.startsWith(mentionMatch[1].toLowerCase()))
    : [];
  const inputWords = input.trim() ? input.trim().split(/\s+/).length : 0;

  function pickCommand(cmd: string) {
    setInput(cmd === '/translate' ? '/translate ' : `${cmd} `);
  }
  function pickMention(token: string) {
    setInput(input.replace(/@([a-z]*)$/i, `${token} `));
  }

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) || null;

  return (
    <div className="space-y-6 rise-in">
      <PageHeader
        title="Prompt Studio"
        subtitle="Chat step by step to build one strong prompt. Use projects for saved instructions, agents as presets, plugins and custom commands as add-ons. Every reply keeps a new version. Press Ctrl+P for the command palette."
        icon={<MessageSquareCode className="w-5 h-5" />}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge className="bg-white text-slate-400 border-line">
          <Sparkles className="w-3 h-3 text-olive" /> {staticPreview && !browserAI ? 'Demo mode — local template builder, not AI' : 'Connected to your AI provider'}
        </Badge>
        <Badge className="bg-white text-slate-400 border-line"><Layers className="w-3 h-3 text-olive" /> {sessions.length} session(s)</Badge>
        <Badge className="bg-white text-slate-400 border-line"><FolderKanban className="w-3 h-3 text-olive" /> {projects.length} project(s)</Badge>
        <Badge className="bg-white text-slate-400 border-line hidden sm:inline-flex"><Command className="w-3 h-3 text-olive" /> Ctrl+P palette</Badge>
      </div>

      {showGuide && (
        <Card className="p-4 sm:p-5 border-olive/40 bg-[#fbf9f2]">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-olive/15 text-olive flex items-center justify-center shrink-0"><Lightbulb className="w-4 h-4" /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-charcoal">New here? Prompt Studio in 4 simple steps</h2>
              <ol className="mt-2 grid sm:grid-cols-2 gap-x-5 gap-y-1 text-xs text-slate-400 list-decimal pl-4 leading-relaxed">
                <li>Type your idea in simple words. Any language is fine.</li>
                <li>Add details in the next messages. Each reply makes a new version.</li>
                <li>Press <strong className="text-charcoal font-medium">Copy</strong> and paste the prompt in your AI tool.</li>
                <li>Use Projects for saved rules, Plugins for add-ons and Agents for presets.</li>
              </ol>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="primary" onClick={() => startSession('general')}><Plus className="w-3.5 h-3.5" /> Start a new chat</Button>
                <Button size="sm" variant="secondary" onClick={dismissGuide}>Got it, hide this</Button>
              </div>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        {/* Sidebar */}
        <Card className="p-3 hidden lg:flex flex-col gap-2 h-fit lg:sticky lg:top-4">
          <div className="space-y-2 border-b border-line pb-3">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-olive px-1">Projects</span>
            <Select value={projectFilter} onChange={(e) => { setProjectFilter(e.target.value); setProjectPanelOpen(false); }} aria-label="Project filter">
              <option value="all">All sessions</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
            <div className="flex gap-1.5">
              <Button size="sm" variant="secondary" className="flex-1" onClick={newProject}><Plus className="w-3.5 h-3.5" /> Project</Button>
              {activeProject && (
                <Button size="sm" variant="ghost" onClick={() => setProjectPanelOpen((v) => !v)} title="Project instructions" aria-label="Edit project instructions"><Settings2 className="w-3.5 h-3.5" /></Button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between px-1 pt-1">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-olive">Sessions</span>
            <Button size="sm" variant="secondary" onClick={() => startSession('general')}><Plus className="w-3.5 h-3.5" /> New</Button>
          </div>
          {visibleSessions.length === 0 ? (
            <p className="text-xs text-slate-500 px-1 py-2">{projectFilter === 'all' ? 'No sessions yet. Pick a template to start.' : 'No sessions in this project yet. Press New.'}</p>
          ) : (
            <div className="space-y-1 max-h-[300px] overflow-y-auto pr-0.5">
              {visibleSessions.map((s) => (
                <div key={s.id} className={cx(
                  'group flex items-center gap-1 rounded-xl border px-2 py-1.5 transition-colors',
                  s.id === activeId ? 'border-line bg-white shadow-[0_1px_2px_rgba(23,23,23,0.05)]' : 'border-transparent hover:bg-white/70'
                )}>
                  <button onClick={() => selectSession(s.id)} className="flex-1 min-w-0 text-left" title={s.title}>
                    <span className="block text-xs font-medium text-charcoal truncate">{s.title}</span>
                    <span className="block text-[10px] text-slate-500">{formatDate(s.updatedAt)}{s.versions.length ? ` · ${s.versions.length} ver` : ''}</span>
                  </button>
                  <button onClick={() => renameSession(s)} title="Rename session" aria-label={`Rename ${s.title}`} className="p-1 rounded-md text-slate-500 hover:text-charcoal hover:bg-white">
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button onClick={() => removeSession(s)} title="Delete session" aria-label={`Delete ${s.title}`} className="p-1 rounded-md text-slate-500 hover:text-rose-500 hover:bg-white">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-line pt-2.5 flex gap-1.5">
            <Button size="sm" variant="secondary" className="flex-1" onClick={exportSession} disabled={!active} title="Export the active session as JSON"><Download className="w-3.5 h-3.5" /> Export</Button>
            <Button size="sm" variant="secondary" className="flex-1" onClick={() => fileInputRef.current?.click()} title="Import a session JSON file"><Upload className="w-3.5 h-3.5" /> Import</Button>
            <input ref={fileInputRef} type="file" accept="application/json,.json" className="hidden" onChange={importSession} aria-label="Import session file" />
          </div>
        </Card>

        <div className="space-y-4 min-w-0">
          {/* Mobile session + project picker */}
          <div className="lg:hidden space-y-2">
            <div className="flex gap-2">
              <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} aria-label="Project filter">
                <option value="all">All sessions</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
              <Button variant="secondary" onClick={newProject} title="New project"><FolderKanban className="w-4 h-4" /></Button>
            </div>
            {visibleSessions.length > 0 && (
              <div className="flex gap-2">
                <Select value={activeId || ''} onChange={(e) => selectSession(e.target.value)} aria-label="Session">
                  {visibleSessions.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                </Select>
                <Button variant="secondary" onClick={() => startSession('general')} title="New session"><Plus className="w-4 h-4" /></Button>
                <Button variant="secondary" onClick={exportSession} disabled={!active} title="Export session"><Download className="w-4 h-4" /></Button>
                <Button variant="secondary" onClick={() => fileInputRef.current?.click()} title="Import session"><Upload className="w-4 h-4" /></Button>
              </div>
            )}
          </div>

          {/* Project instructions panel */}
          {activeProject && projectPanelOpen && (
            <Card className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <FolderKanban className="w-4 h-4 text-olive" />
                <span className="text-sm font-semibold text-charcoal">Project: {activeProject.name}</span>
                <Button size="sm" variant="ghost" className="ml-auto" onClick={removeProject}><Trash2 className="w-3.5 h-3.5" /> Delete project</Button>
                <Button size="sm" variant="ghost" onClick={() => setProjectPanelOpen(false)}><X className="w-3.5 h-3.5" /> Close</Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-300 mb-1.5">Custom instructions (added to every prompt in this project)</span>
                  <TextArea
                    value={activeProject.instructions}
                    onChange={(e) => patchProject({ instructions: e.target.value })}
                    rows={3}
                    maxLength={2000}
                    placeholder="e.g. Always write for a beginner audience. Keep answers under 300 words."
                    aria-label="Project instructions"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-medium text-slate-300 mb-1.5">Project notes / knowledge</span>
                  <TextArea
                    value={activeProject.notes}
                    onChange={(e) => patchProject({ notes: e.target.value })}
                    rows={3}
                    maxLength={4000}
                    placeholder="e.g. Brand name: FreshFit. Colours: olive and cream. Phone: 98765 43210."
                    aria-label="Project notes"
                  />
                </label>
              </div>
              <p className="text-[11px] text-slate-500 mt-2">Saved as you type. New sessions from this project use these instructions and notes.</p>
            </Card>
          )}

          {!active ? (
            <Card className="p-5 sm:p-6">
              <h2 className="text-sm font-semibold text-charcoal">Start a new prompt session</h2>
              <p className="text-xs text-slate-500 mt-1 mb-4">Pick a template. You can change it at any time. Each message refines the same prompt.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {STUDIO_TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => startSession(t.id)}
                    className="group text-left rounded-2xl border border-line bg-white p-4 hover:border-ink-600 hover:-translate-y-0.5 hover:shadow-[0_1px_2px_rgba(23,23,23,0.04),0_18px_36px_-22px_rgba(23,23,23,0.35)] transition-all duration-200"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-charcoal">{t.label}</span>
                      <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-charcoal group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{t.hint}</p>
                    <p className="text-[11px] text-slate-500 mt-2 italic break-words">“{t.example}”</p>
                  </button>
                ))}
              </div>
            </Card>
          ) : (
            <Card className="overflow-hidden flex flex-col">
              {/* Controls */}
              <div className="border-b border-line bg-[#fbfaf7] px-3 sm:px-4 py-3 space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {STUDIO_TEMPLATES.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => updateSettings({ template: t.id })}
                      className={cx(
                        'rounded-full border px-3 py-1 text-[11px] font-medium transition-colors',
                        active.settings.template === t.id
                          ? 'border-olive bg-olive/10 text-charcoal shadow-[0_1px_2px_rgba(23,23,23,0.05)]'
                          : 'border-line bg-white text-slate-400 hover:text-charcoal'
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Select value={active.settings.tone} onChange={(e) => updateSettings({ tone: e.target.value })} aria-label="Tone">
                    {STUDIO_TONES.map((t) => <option key={t.value} value={t.value}>Tone: {t.label}</option>)}
                  </Select>
                  <Select value={active.settings.length} onChange={(e) => updateSettings({ length: e.target.value })} aria-label="Length">
                    {STUDIO_LENGTHS.map((l) => <option key={l.value} value={l.value}>Length: {l.label}</option>)}
                  </Select>
                  <Select value={active.settings.language} onChange={(e) => updateSettings({ language: e.target.value })} aria-label="Language">
                    {STUDIO_LANGUAGES.map((l) => <option key={l.value} value={l.value}>Language: {l.label}</option>)}
                  </Select>
                  <Select value={active.settings.mode} onChange={(e) => updateSettings({ mode: e.target.value })} aria-label="Mode">
                    {STUDIO_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </Select>
                </div>

                {/* Agents */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500"><Bot className="w-3.5 h-3.5" /> Agent</span>
                  <div className="w-52">
                    <Select value={selectedAgentId} onChange={(e) => applyAgent(e.target.value)} aria-label="Agent preset">
                      <option value="">Choose an agent (optional)</option>
                      {agents.map((a) => <option key={a.id} value={a.id}>{a.name}{a.builtin ? '' : ' (custom)'}</option>)}
                    </Select>
                  </div>
                  <Button size="sm" variant="secondary" onClick={saveAgent}>Save current as agent</Button>
                  {selectedAgent && !selectedAgent.builtin && (
                    <Button size="sm" variant="ghost" onClick={removeAgent} title="Delete this custom agent"><Trash2 className="w-3.5 h-3.5" /></Button>
                  )}
                  {selectedAgent && <span className="text-[10.5px] text-slate-500 hidden xl:inline">{selectedAgent.description}</span>}
                </div>

                {/* Work mode */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-line bg-white p-0.5 shadow-[0_1px_2px_rgba(23,23,23,0.04)]">
                    {(['build', 'plan'] as const).map((w) => (
                      <button
                        key={w}
                        onClick={() => updateSettings({ workMode: w })}
                        className={cx(
                          'px-3 py-1 text-[11px] font-medium rounded-[10px] transition-colors',
                          active.settings.workMode === w ? 'bg-softblack text-white shadow-[0_4px_10px_-6px_rgba(23,23,23,0.6)]' : 'text-slate-400 hover:text-charcoal'
                        )}
                        aria-pressed={active.settings.workMode === w}
                      >
                        {w === 'build' ? 'Build mode' : 'Plan mode'}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {active.settings.workMode === 'plan' ? 'Shows the plan first. Press Build prompt to write it.' : 'Writes or updates the prompt on every message.'}
                  </span>
                </div>

                {/* Plugins */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500"><Puzzle className="w-3.5 h-3.5" /> Plugins</span>
                  {applicablePlugins.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => togglePlugin(p.id)}
                      title={p.description || p.instruction}
                      aria-pressed={p.enabled}
                      className={cx(
                        'rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium transition-colors',
                        p.enabled ? 'border-olive bg-olive/15 text-charcoal' : 'border-line bg-white text-slate-400 hover:text-charcoal'
                      )}
                    >
                      {p.name}
                    </button>
                  ))}
                  <Link to="/plugins" className="text-[10.5px] underline text-brand-200 ml-1">Manage plugins</Link>
                </div>

                {/* System instructions */}
                <div>
                  <button
                    onClick={() => setShowSystem((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-charcoal"
                    aria-expanded={showSystem}
                  >
                    <Settings2 className="w-3.5 h-3.5" /> System instruction (optional)
                    <ChevronDown className={cx('w-3.5 h-3.5 transition-transform', showSystem && 'rotate-180')} />
                  </button>
                  {showSystem && (
                    <TextArea
                      value={active.settings.system}
                      onChange={(e) => updateSettings({ system: e.target.value })}
                      rows={2}
                      maxLength={1000}
                      placeholder="e.g. Always answer like a strict teacher; never use jargon."
                      className="mt-2"
                      aria-label="System instruction"
                    />
                  )}
                </div>
              </div>

              <div className="grid xl:grid-cols-[minmax(0,1fr)_400px]">
                {/* Chat */}
                <div className="flex flex-col min-w-0 border-b xl:border-b-0 xl:border-r border-line">
                  <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-4 space-y-3 max-h-[520px] min-h-[250px]">
                    {active.messages.length === 0 ? (
                      <div className="text-center py-8 px-3">
                        <div className="w-11 h-11 mx-auto rounded-2xl bg-softblack text-[#e8e2d4] flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_8px_18px_-10px_rgba(23,23,23,0.5)]">
                          <Sparkles className="w-4 h-4" />
                        </div>
                        <p className="text-sm font-semibold text-charcoal mt-3">Describe your idea to start</p>
                        <p className="text-xs text-slate-400 mt-1 max-w-[300px] mx-auto">Every message adds detail. Each reply creates a new prompt version.</p>
                        <button
                          onClick={() => setInput(templateExample)}
                          className="mt-4 text-xs rounded-full border border-line bg-white hover:bg-[#fbfaf7] hover:border-ink-600 text-slate-400 hover:text-charcoal px-3 py-1.5 transition-colors"
                        >
                          Try an example
                        </button>
                      </div>
                    ) : active.messages.map((m, idx) => {
                      const isLastAssistant = idx === active.messages.length - 1 && m.role === 'assistant';
                      const isEditing = editingMsgId === m.id;
                      return (
                        <div key={m.id} className={cx('flex flex-col', m.role === 'user' ? 'items-end' : 'items-start')}>
                          <div className={cx(
                            'max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
                            m.role === 'user'
                              ? 'bg-softblack text-white rounded-br-md shadow-[0_8px_20px_-14px_rgba(23,23,23,0.6)]'
                              : m.kind === 'plan'
                                ? 'bg-[#f7f4ea] border border-olive/40 text-charcoal rounded-bl-md'
                                : 'bg-ink-950 border border-line text-charcoal rounded-bl-md'
                          )}>
                            {m.role === 'user' ? (
                              isEditing ? (
                                <div className="space-y-2">
                                  <TextArea
                                    value={editDraft}
                                    onChange={(e) => setEditDraft(e.target.value)}
                                    rows={3}
                                    maxLength={10000}
                                    className="bg-white text-charcoal"
                                    aria-label="Edit message"
                                  />
                                  <div className="flex flex-wrap gap-1.5">
                                    <Button size="sm" variant="primary" onClick={() => void saveEditMessage(m)} loading={busy} disabled={busy}>
                                      <Check className="w-3.5 h-3.5" /> Save & resend
                                    </Button>
                                    <Button size="sm" variant="secondary" onClick={() => setEditingMsgId(null)} disabled={busy}>Cancel</Button>
                                  </div>
                                  <p className="text-[10px] text-white/60">Messages after this one are replaced. Older versions stay in history.</p>
                                </div>
                              ) : (
                                <span className="whitespace-pre-wrap break-words">{m.content}</span>
                              )
                            ) : (
                              <div className="md" style={{ fontSize: '13px' }}><ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown></div>
                            )}
                            <div className={cx('text-[10px] mt-1', m.role === 'user' ? 'text-white/50' : 'text-slate-500')}>{formatDate(m.at)}</div>
                          </div>
                          {!isEditing && (
                            <div className="flex items-center gap-0.5 mt-1">
                              <button onClick={() => void copyMessage(m.content)} title="Copy message" aria-label="Copy message" className="p-1 rounded-md text-slate-500 hover:text-charcoal hover:bg-white"><Copy className="w-3 h-3" /></button>
                              {m.role === 'user' ? (
                                <>
                                  <button onClick={() => startEditMessage(m)} title="Edit and resend" aria-label="Edit message" className="p-1 rounded-md text-slate-500 hover:text-charcoal hover:bg-white"><Pencil className="w-3 h-3" /></button>
                                  <button onClick={() => deleteMessage(m)} title="Delete message" aria-label="Delete message" className="p-1 rounded-md text-slate-500 hover:text-rose-500 hover:bg-white"><Trash2 className="w-3 h-3" /></button>
                                </>
                              ) : (
                                isLastAssistant && (
                                  <button onClick={regenerate} disabled={busy} title="Regenerate reply" aria-label="Regenerate reply" className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10.5px] text-slate-500 hover:text-charcoal hover:bg-white disabled:opacity-50">
                                    <RotateCcw className="w-3 h-3" /> Regenerate
                                  </button>
                                )
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {busy && (
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Building the prompt…
                      </div>
                    )}
                  </div>

                  {error && <div className="px-3 sm:px-4 pb-2"><Alert kind="error" onClose={() => setError(null)}>{error}</Alert></div>}

                  {active.pendingPlan && active.settings.workMode === 'plan' && (
                    <div className="mx-3 sm:mx-4 mb-2 rounded-2xl border border-olive/40 bg-olive/10 px-3.5 py-2.5 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-charcoal"><strong className="font-semibold">Plan ready.</strong> Review it, or add more notes first.</span>
                      <Button size="sm" variant="primary" className="ml-auto" onClick={buildFromPlan} loading={busy} disabled={busy}>
                        <Wand2 className="w-3.5 h-3.5" /> Build prompt
                      </Button>
                    </div>
                  )}

                  <div className="border-t border-line p-3 sm:p-4 bg-white">
                    {commandsOpen && (
                      <div className="mb-3 rounded-2xl border border-line bg-[#fbfaf7] p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-charcoal inline-flex items-center gap-1.5"><Terminal className="w-3.5 h-3.5 text-olive" /> Custom commands</span>
                          <button onClick={() => setCommandsOpen(false)} className="p-1 rounded-md text-slate-500 hover:text-charcoal hover:bg-white" aria-label="Close commands"><X className="w-3.5 h-3.5" /></button>
                        </div>
                        {commands.length > 0 && (
                          <div className="space-y-1">
                            {commands.map((c) => (
                              <div key={c.id} className="flex items-center gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5">
                                <span className="text-[11px] font-semibold text-charcoal w-24 shrink-0 truncate">/{c.trigger}</span>
                                <span className="text-[11px] text-slate-400 flex-1 truncate">{c.description}</span>
                                <button onClick={() => removeCommand(c.id)} title="Delete command" aria-label={`Delete command ${c.trigger}`} className="p-1 rounded-md text-slate-500 hover:text-rose-500 hover:bg-ink-950"><Trash2 className="w-3 h-3" /></button>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            value={cmdForm.trigger}
                            onChange={(e) => setCmdForm((f) => ({ ...f, trigger: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))}
                            placeholder="trigger (e.g. blog)"
                            maxLength={24}
                            className="rounded-xl bg-white border border-ink-600 px-3 py-1.5 text-xs text-charcoal placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#85866a]/45"
                            aria-label="Command trigger"
                          />
                          <input
                            value={cmdForm.description}
                            onChange={(e) => setCmdForm((f) => ({ ...f, description: e.target.value }))}
                            placeholder="short description"
                            maxLength={120}
                            className="rounded-xl bg-white border border-ink-600 px-3 py-1.5 text-xs text-charcoal placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#85866a]/45"
                            aria-label="Command description"
                          />
                        </div>
                        <TextArea
                          value={cmdForm.instruction}
                          onChange={(e) => setCmdForm((f) => ({ ...f, instruction: e.target.value }))}
                          rows={2}
                          maxLength={1000}
                          placeholder="Instruction added to the prompt, e.g. Write the result as a short blog post with headings."
                          aria-label="Command instruction"
                        />
                        <Button size="sm" variant="primary" onClick={saveCommand}><Plus className="w-3.5 h-3.5" /> Add command</Button>
                      </div>
                    )}

                    <div className="relative">
                      {slashMatches.length > 0 && (
                        <div className="absolute bottom-full left-0 right-0 mb-2 rounded-xl border border-line bg-white shadow-[0_18px_40px_-20px_rgba(23,23,23,0.45)] p-1 z-20 max-h-56 overflow-y-auto">
                          {slashMatches.map((c) => (
                            <button
                              key={c.cmd}
                              type="button"
                              onMouseDown={(e) => { e.preventDefault(); pickCommand(c.cmd); }}
                              className="w-full flex items-start gap-3 rounded-lg px-3 py-2 text-left hover:bg-ink-950"
                            >
                              <span className="text-xs font-semibold text-charcoal shrink-0 w-24">{c.cmd}</span>
                              <span className="text-[11px] text-slate-400 leading-relaxed">{c.hint}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {mentionMatches.length > 0 && (
                        <div className="absolute bottom-full left-0 right-0 mb-2 rounded-xl border border-line bg-white shadow-[0_18px_40px_-20px_rgba(23,23,23,0.45)] p-1 z-20 max-h-56 overflow-y-auto">
                          {mentionMatches.map((m) => (
                            <button
                              key={m.token}
                              type="button"
                              onMouseDown={(e) => { e.preventDefault(); pickMention(m.token); }}
                              className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-ink-950"
                            >
                              <span className="text-xs font-semibold text-charcoal shrink-0 w-28">{m.token}</span>
                              <span className="text-[11px] text-slate-400">{m.hint}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      <TextArea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={onKeyDown}
                        rows={3}
                        maxLength={10000}
                        placeholder="Add details or a change… Try /improve, /shorten, /translate tamil, /checklist, your custom commands, or @website for a template"
                        aria-label="Message"
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10.5px] text-slate-500">
                      <span>{inputWords} word(s) · {input.length}/10,000</span>
                      <span className="hidden sm:block">Enter to send · Shift+Enter new line</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Button variant="primary" onClick={() => send()} loading={busy} disabled={busy || !input.trim()}>
                        <Send className="w-3.5 h-3.5" /> Send
                      </Button>
                      <Button variant="secondary" onClick={toggleMic} title={listening ? 'Stop voice input' : 'Dictate your message'}>
                        <Mic className={cx('w-3.5 h-3.5', listening ? 'text-rose-500 animate-pulse' : 'text-olive')} /> {listening ? 'Listening…' : 'Speak'}
                      </Button>
                      {active.versions.length > 0 && (
                        <Button variant="secondary" onClick={() => send('/improve')} disabled={busy}>
                          <Wand2 className="w-3.5 h-3.5" /> Improve prompt
                        </Button>
                      )}
                    </div>
                    {active.versions.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10.5px] text-slate-500">Quick edits:</span>
                        {[
                          { label: 'Shorter', text: '/shorten' },
                          { label: 'Add tests', text: 'Add a clear test plan with edge cases.' },
                          { label: 'Tamil', text: '/translate tamil' },
                          { label: 'For beginners', text: 'Simplify the language for a beginner and remove jargon.' },
                        ].map((q) => (
                          <button key={q.label} type="button" onClick={() => send(q.text)} disabled={busy}
                            className="rounded-full border border-line bg-white px-2.5 py-0.5 text-[10.5px] text-slate-400 hover:text-charcoal hover:border-ink-600 transition-colors disabled:opacity-50">
                            {q.label}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {allCommands.slice(0, 7).map((c) => (
                        <button
                          key={c.cmd}
                          type="button"
                          onClick={() => pickCommand(c.cmd)}
                          className="rounded-full border border-line bg-white px-2.5 py-0.5 text-[10.5px] text-slate-400 hover:text-charcoal hover:border-ink-600 transition-colors"
                        >
                          {c.cmd}
                        </button>
                      ))}
                      {STUDIO_MENTIONS.slice(0, 3).map((m) => (
                        <button
                          key={m.token}
                          type="button"
                          onClick={() => setInput((v) => `${v}${v.endsWith(' ') || !v ? '' : ' '}${m.token} `)}
                          className="rounded-full border border-line bg-white px-2.5 py-0.5 text-[10.5px] text-slate-400 hover:text-charcoal hover:border-ink-600 transition-colors"
                        >
                          {m.token}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setCommandsOpen((v) => !v)}
                        className="rounded-full border border-dashed border-ink-600 bg-white px-2.5 py-0.5 text-[10.5px] text-slate-500 hover:text-charcoal transition-colors inline-flex items-center gap-1"
                      >
                        <Terminal className="w-3 h-3" /> Custom commands
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live preview */}
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-2 px-3 sm:px-4 py-3 border-b border-line bg-[#fbfaf7]">
                    <Layers className="w-3.5 h-3.5 text-olive shrink-0" />
                    <span className="text-xs font-semibold text-charcoal">Live prompt</span>
                    {active.versions.length > 0 && (
                      <div className="ml-auto w-48">
                        <Select
                          value={selectedVersion?.id || ''}
                          onChange={(e) => setSelectedVersionId(e.target.value)}
                          aria-label="Prompt version"
                        >
                          {[...active.versions].reverse().map((v) => (
                            <option key={v.id} value={v.id}>{v.label} · {formatDate(v.at)}</option>
                          ))}
                        </Select>
                      </div>
                    )}
                  </div>

                  {selectedVersion ? (
                    <>
                      <div className="flex flex-wrap items-center gap-1.5 px-3 sm:px-4 py-2.5 border-b border-line">
                        <Button size="sm" variant="ghost" onClick={copyPrompt} title="Copy prompt">
                          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />} Copy
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => exportPrompt('txt')} title="Download TXT"><FileText className="w-3.5 h-3.5" /> TXT</Button>
                        <Button size="sm" variant="ghost" onClick={() => exportPrompt('md')} title="Download Markdown"><Download className="w-3.5 h-3.5" /> MD</Button>
                        <Button size="sm" variant="ghost" onClick={() => exportPrompt('json')} title="Download JSON"><FileJson className="w-3.5 h-3.5" /> JSON</Button>
                        <Button size="sm" variant="ghost" onClick={toggleReadAloud} title={speaking ? 'Stop reading' : 'Read aloud'}>
                          <Volume2 className={cx('w-3.5 h-3.5', speaking && 'text-rose-500')} /> {speaking ? 'Stop' : 'Listen'}
                        </Button>
                        {active.versions.length >= 2 && (
                          <Button
                            size="sm"
                            variant={compareOpen ? 'primary' : 'ghost'}
                            onClick={() => setCompareOpen((v) => !v)}
                            title="Compare two versions"
                            className="ml-auto"
                          >
                            {compareOpen ? <X className="w-3.5 h-3.5" /> : <GitCompare className="w-3.5 h-3.5" />} {compareOpen ? 'Close' : 'Compare'}
                          </Button>
                        )}
                      </div>
                      {compareOpen && compareA && compareB ? (
                        <div className="p-3 sm:p-4 overflow-y-auto max-h-[520px] min-h-[240px] space-y-3">
                          <div className="grid grid-cols-2 gap-2">
                            <label className="block">
                              <span className="block text-[10px] uppercase tracking-[0.13em] font-semibold text-slate-500 mb-1">Older (A)</span>
                              <Select value={compareA.id} onChange={(e) => setCompareAId(e.target.value)} aria-label="Older version">
                                {active.versions.map((v) => <option key={v.id} value={v.id}>{v.label} · {formatDate(v.at)}</option>)}
                              </Select>
                            </label>
                            <label className="block">
                              <span className="block text-[10px] uppercase tracking-[0.13em] font-semibold text-slate-500 mb-1">Newer (B)</span>
                              <Select value={compareB.id} onChange={(e) => setCompareBId(e.target.value)} aria-label="Newer version">
                                {active.versions.map((v) => <option key={v.id} value={v.id}>{v.label} · {formatDate(v.at)}</option>)}
                              </Select>
                            </label>
                          </div>
                          {(() => {
                            const a = textStats(compareA.prompt);
                            const b = textStats(compareB.prompt);
                            const delta = b.words - a.words;
                            return (
                              <div className="grid grid-cols-3 gap-2 text-center">
                                <div className="rounded-xl border border-line bg-white px-2 py-2">
                                  <div className="text-[10px] uppercase tracking-wide text-slate-500">{compareA.label} words</div>
                                  <div className="font-display text-lg font-semibold text-softblack tabular-nums">{a.words}</div>
                                </div>
                                <div className="rounded-xl border border-line bg-white px-2 py-2">
                                  <div className="text-[10px] uppercase tracking-wide text-slate-500">{compareB.label} words</div>
                                  <div className="font-display text-lg font-semibold text-softblack tabular-nums">{b.words}</div>
                                </div>
                                <div className="rounded-xl border border-line bg-white px-2 py-2">
                                  <div className="text-[10px] uppercase tracking-wide text-slate-500">Change</div>
                                  <div className={cx('font-display text-lg font-semibold tabular-nums', delta > 0 ? 'text-emerald-500' : delta < 0 ? 'text-rose-500' : 'text-slate-500')}>
                                    {delta > 0 ? `+${delta}` : delta}
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                          <div className="rounded-xl border border-line overflow-hidden bg-white">
                            {compareDiff.length === 0 ? (
                              <p className="px-3 py-4 text-xs text-slate-500 text-center">Both versions are the same.</p>
                            ) : compareDiff.map((line, i) => (
                              line.type === 'same' && line.text.trim() === '' ? (
                                <div key={i} className="h-2" aria-hidden="true" />
                              ) : (
                                <div
                                  key={i}
                                  className={cx(
                                    'px-3 py-1 text-[11.5px] font-mono whitespace-pre-wrap break-words',
                                    line.type === 'added'
                                      ? 'bg-emerald-500/10 text-emerald-200'
                                      : line.type === 'removed'
                                        ? 'bg-rose-500/10 text-rose-200'
                                        : 'text-slate-500'
                                  )}
                                >
                                  <span className="inline-block w-4 select-none opacity-70">
                                    {line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' '}
                                  </span>
                                  {line.text || ' '}
                                </div>
                              )
                            ))}
                          </div>
                          <p className="text-[11px] text-slate-500">Green = added in {compareB.label}. Red = removed from {compareA.label}.</p>
                        </div>
                      ) : (
                        <div className="p-3 sm:p-4 overflow-y-auto max-h-[520px] min-h-[240px]">
                          <div className="md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{selectedVersion.prompt}</ReactMarkdown></div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-center px-5 py-10 min-h-[240px]">
                      <Sparkles className="w-5 h-5 text-olive" />
                      <p className="text-sm font-medium text-charcoal mt-2">Your prompt appears here</p>
                      <p className="text-xs text-slate-500 mt-1 max-w-[250px]">Send your first message or pick an example. Every version is kept so you can compare or reuse it.</p>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>

      {dialog && (
        <ConfirmDialog
          {...dialog}
          onCancel={closeDialog}
          onConfirm={(value) => {
            closeDialog();
            dialog.onConfirm(value);
          }}
        />
      )}
    </div>
  );
}
