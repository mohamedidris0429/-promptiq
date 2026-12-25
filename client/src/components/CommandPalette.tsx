import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Search, CornerDownLeft, LayoutDashboard, Sparkles, Mic, ImageIcon, ClipboardList, Rocket, BookOpenText,
  History, Bookmark, KeyRound, HelpCircle, Compass, Hammer, MessageSquareCode, Puzzle, Command, Plus, GitCompare,
} from 'lucide-react';
import { cx } from './ui';

interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  icon: typeof Search;
  keywords?: string;
  run: () => void;
}

const NAV_ITEMS: Array<{ to: string; label: string; icon: typeof Search }> = [
  { to: '/', label: 'Home', icon: LayoutDashboard },
  { to: '/architect', label: 'Project Architect', icon: Compass },
  { to: '/builder', label: 'AI Project Builder', icon: Hammer },
  { to: '/studio', label: 'Prompt Studio', icon: MessageSquareCode },
  { to: '/plugins', label: 'Plugins', icon: Puzzle },
  { to: '/generator', label: 'Prompt Generator', icon: Sparkles },
  { to: '/voice', label: 'Voice Assistant', icon: Mic },
  { to: '/image', label: 'Image Analyzer', icon: ImageIcon },
  { to: '/planner', label: 'Project Planner', icon: ClipboardList },
  { to: '/app-planner', label: 'App Development', icon: Rocket },
  { to: '/research', label: 'Research Assistant', icon: BookOpenText },
  { to: '/history', label: 'Prompt History', icon: History },
  { to: '/saved', label: 'Saved Prompts', icon: Bookmark },
  { to: '/settings', label: 'API Settings', icon: KeyRound },
  { to: '/help', label: 'Help & About', icon: HelpCircle },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const inStudio = location.pathname === '/studio';

  function fireStudio(action: string) {
    window.dispatchEvent(new CustomEvent('promptiq:studio-action', { detail: { action } }));
  }

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [];
    if (inStudio) {
      list.push(
        { id: 'studio-new', label: 'Studio: New session', hint: 'Ctrl + K', icon: Plus, keywords: 'new session chat', run: () => fireStudio('new-session') },
        { id: 'studio-plan', label: 'Studio: Switch Build / Plan mode', hint: 'Toggle work mode', icon: MessageSquareCode, keywords: 'plan build mode', run: () => fireStudio('toggle-plan') },
        { id: 'studio-compare', label: 'Studio: Compare versions', hint: 'Open diff', icon: GitCompare, keywords: 'compare diff versions', run: () => fireStudio('toggle-compare') }
      );
    }
    for (const nav of NAV_ITEMS) {
      list.push({
        id: `nav-${nav.to}`,
        label: `Go to ${nav.label}`,
        hint: nav.to,
        icon: nav.icon,
        keywords: nav.label,
        run: () => navigate(nav.to),
      });
    }
    return list;
  }, [inStudio, navigate]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => `${item.label} ${item.hint || ''} ${item.keywords || ''}`.toLowerCase().includes(q));
  }, [items, query]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setOpen((v) => !v);
        setQuery('');
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);

  function runItem(item: PaletteItem) {
    setOpen(false);
    setQuery('');
    item.run();
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center bg-[#171717]/35 backdrop-blur-[2px] px-4 pt-[12vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div role="dialog" aria-label="Command palette" className="w-full max-w-lg rounded-2xl border border-line bg-white shadow-[0_30px_80px_-30px_rgba(23,23,23,0.55)] overflow-hidden">
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-line">
          <Search className="w-4 h-4 text-slate-500 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filtered[0]) { e.preventDefault(); runItem(filtered[0]); }
            }}
            placeholder="Type a page or action…"
            className="flex-1 bg-transparent text-sm text-charcoal placeholder:text-slate-500 focus:outline-none"
            aria-label="Search commands"
          />
          <kbd className="hidden sm:inline-flex items-center gap-1 rounded-md border border-line bg-ink-950 px-1.5 py-0.5 text-[10px] text-slate-500"><Command className="w-3 h-3" />P</kbd>
        </div>
        <div className="max-h-[340px] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-slate-500">No command matches.</p>
          ) : filtered.map((item, i) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => runItem(item)}
                className={cx(
                  'w-full flex items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors',
                  i === 0 ? 'bg-ink-950' : 'hover:bg-ink-950'
                )}
              >
                <span className="w-8 h-8 rounded-lg border border-line bg-white flex items-center justify-center shrink-0 text-charcoal"><Icon className="w-4 h-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-charcoal truncate">{item.label}</span>
                  {item.hint && <span className="block text-[10.5px] text-slate-500 truncate">{item.hint}</span>}
                </span>
                {i === 0 && <CornerDownLeft className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
              </button>
            );
          })}
        </div>
        <div className="px-4 py-2 border-t border-line bg-[#fbfaf7] text-[10.5px] text-slate-500 flex items-center justify-between">
          <span>Enter to run · Esc to close</span>
          <span className="hidden sm:flex items-center gap-1"><Command className="w-3 h-3" />P anywhere</span>
        </div>
      </div>
    </div>
  );
}
