import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Sparkles, Mic, ImageIcon, ClipboardList, Rocket, BookOpenText,
  History, Bookmark, KeyRound, HelpCircle, Menu, X, CheckCircle2, AlertCircle, Info, Settings2,
  Compass, Hammer, MessageSquareCode, Puzzle, LogIn, LogOut, UserCircle, Download,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { APP_VERSION, fetchLatestRelease, isNewerVersion } from '../lib/updateCheck';
import { CommandPalette } from './CommandPalette';
import { cx } from './ui';

const NAV = [
  { to: '/', label: 'Home', icon: LayoutDashboard, end: true },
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

function Brand() {
  return (
    <div className="flex items-center gap-3 px-1">
      <div className="w-9 h-9 rounded-xl bg-softblack ring-1 ring-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_8px_18px_-10px_rgba(23,23,23,0.7)] flex items-center justify-center">
        <Sparkles className="w-4 h-4 text-[#e8e2d4]" />
      </div>
      <div className="leading-tight">
        <div className="font-display text-[18px] font-semibold tracking-tight text-softblack">PROMPTIQ</div>
        <div className="text-[9.5px] tracking-[0.19em] uppercase text-olive">Think · Plan · Build</div>
      </div>
    </div>
  );
}

function ProviderChip() {
  const { status, staticPreview, browserAI } = useApp();
  const navigate = useNavigate();
  const configured = status?.route.configured;
  const demo = staticPreview && !configured;
  return (
    <button
      onClick={() => navigate('/settings')}
      className={cx(
        'w-full flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition-all duration-200 shadow-[0_1px_2px_rgba(23,23,23,0.04)]',
        configured || staticPreview
          ? 'border-line bg-white hover:bg-[#fbfaf7] hover:shadow-[0_6px_16px_-10px_rgba(23,23,23,0.25)] text-slate-300'
          : 'border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/15 text-amber-200'
      )}
    >
      {demo
        ? <Sparkles className="w-4 h-4 shrink-0 text-olive" />
        : configured ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" /> : <Settings2 className="w-4 h-4 shrink-0" />}
      <span className="min-w-0">
        <span className="block font-medium truncate">{demo ? 'Demo mode' : configured ? status?.route.provider : 'No AI provider yet'}</span>
        <span className="block text-[10px] opacity-80 truncate">
          {demo
            ? 'Built in your browser'
            : configured
              ? `${browserAI ? 'Browser key · ' : ''}${status?.route.chatModel}`
              : 'Tap to set up an API key'}
        </span>
      </span>
    </button>
  );
}

function AuthChip() {
  const { user, loading, signIn, signOut } = useAuth();
  if (loading) return null;
  if (user) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-xs">
        {user.photoURL ? (
          <img src={user.photoURL} alt="" className="w-6 h-6 rounded-full shrink-0" />
        ) : (
          <UserCircle className="w-4 h-4 shrink-0 text-slate-400" />
        )}
        <span className="min-w-0 flex-1 truncate text-charcoal">{user.displayName || user.email}</span>
        <button onClick={() => signOut()} className="shrink-0 text-slate-400 hover:text-charcoal" aria-label="Sign out">
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }
  return (
    <button
      onClick={() => signIn()}
      className="w-full flex items-center justify-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-xs font-medium text-charcoal hover:bg-[#fbfaf7] transition-colors"
    >
      <LogIn className="w-3.5 h-3.5" />
      Sign in with Google
    </button>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-6 pb-4"><Brand /></div>
      <div className="px-5 pb-2 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-olive">Workspace</div>
      <nav className="flex-1 overflow-y-auto px-3 py-1 space-y-1" aria-label="Main navigation">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cx(
                'group flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition-all duration-200',
                isActive
                  ? 'bg-white text-softblack border border-line shadow-[0_1px_2px_rgba(23,23,23,0.05),0_10px_22px_-16px_rgba(23,23,23,0.35)]'
                  : 'text-slate-400 hover:text-charcoal hover:bg-white/70 border border-transparent'
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={cx('w-4 h-4 shrink-0 transition-colors', isActive ? 'text-olive' : 'text-slate-500 group-hover:text-charcoal')} />
                <span className="truncate">{label}</span>
                {isActive && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-olive" aria-hidden="true" />}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="p-3 border-t border-line/80 space-y-2">
        <AuthChip />
        <ProviderChip />
        <p className="text-[10px] text-slate-500 px-1 leading-relaxed tracking-wide">Think better. Plan smarter. Build professionally.</p>
      </div>
    </div>
  );
}

function UpdateBanner() {
  const [info, setInfo] = useState<{ tag: string; downloadUrl: string } | null>(null);
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem('promptiq-update-dismissed') === '1');
  // The website is always the newest hosted build, so the APK update notice is only for the Android app.
  const isNativeApp = typeof window !== 'undefined' && Boolean((window as any).Capacitor?.isNativePlatform?.() || (window as any).Capacitor?.getPlatform?.() === 'android');
  useEffect(() => {
    if (dismissed || !isNativeApp) return;
    let cancelled = false;
    fetchLatestRelease().then((r) => {
      if (cancelled || !r) return;
      if (isNewerVersion(APP_VERSION, r.tag)) setInfo({ tag: r.tag, downloadUrl: r.downloadUrl });
    });
    return () => { cancelled = true; };
  }, [dismissed, isNativeApp]);
  if (dismissed || !info) return null;
  return (
    <div role="status" className="fixed top-3 left-1/2 -translate-x-1/2 z-[80] max-w-[min(640px,calc(100vw-2rem))] w-full">
      <div className="rounded-2xl border border-[#85866a]/40 bg-white px-4 py-3 shadow-[0_8px_24px_rgba(23,23,23,0.12)] flex items-center gap-3 text-sm text-charcoal">
        <Download className="w-4 h-4 shrink-0 text-olive" />
        <span className="flex-1">A new version ({info.tag}) is available.</span>
        <a href={info.downloadUrl} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-lg bg-[#85866a] text-white px-3 py-1.5 text-xs font-medium hover:opacity-90">Download</a>
        <button
          onClick={() => { sessionStorage.setItem('promptiq-update-dismissed', '1'); setDismissed(true); }}
          className="shrink-0 text-slate-400 hover:text-charcoal p-1"
          aria-label="Dismiss update notice"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function ToastHost() {
  const { toasts, dismissToast } = useApp();
  if (!toasts.length) return null;
  const icons = { success: CheckCircle2, error: AlertCircle, info: Info };
  const styles = {
    success: 'border-emerald-500/30 bg-white text-emerald-200',
    error: 'border-rose-500/30 bg-white text-rose-200',
    info: 'border-line bg-white text-charcoal',
  };
  return (
    <div className="fixed bottom-4 right-4 z-[70] flex flex-col gap-2 max-w-[min(360px,calc(100vw-2rem))]" aria-live="polite">
      {toasts.map((t) => {
        const Icon = icons[t.kind];
        return (
          <button key={t.id} onClick={() => dismissToast(t.id)} className={cx('fade-up flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm shadow-[0_8px_24px_rgba(23,23,23,0.10)] text-left', styles[t.kind])}>
            <Icon className="w-4 h-4 mt-0.5 shrink-0" />
            <span className="break-words">{t.text}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { staticPreview, browserAI } = useApp();

  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  return (
    <div className="min-h-full bg-paper text-charcoal">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 flex-col bg-[linear-gradient(180deg,#ffffff_0%,#fbfaf7_100%)] border-r border-line z-40 shadow-[8px_0_30px_-24px_rgba(23,23,23,0.25)]">
        <SidebarContent />
      </aside>

      {/* Mobile top bar */}
      <header className="lg:hidden sticky top-0 z-40 flex items-center justify-between gap-3 px-4 h-14 bg-paper/90 backdrop-blur-md border-b border-line">
        <Brand />
        <button
          onClick={() => setOpen(true)}
          className="p-2.5 rounded-lg text-charcoal hover:bg-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85866a]/60"
          aria-label="Open navigation menu"
          aria-expanded={open}
        >
          <Menu className="w-5 h-5" />
        </button>
      </header>

      {/* Mobile drawer */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-[#171717]/35" onClick={() => setOpen(false)} aria-hidden="true" />
          <div className="absolute inset-y-0 left-0 w-[82%] max-w-xs bg-white border-r border-line shadow-2xl flex flex-col">
            <div className="flex items-center justify-between p-4 pb-2">
              <Brand />
              <button onClick={() => setOpen(false)} className="p-2.5 rounded-lg text-charcoal hover:bg-ink-800" aria-label="Close navigation menu">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0"><SidebarContent onNavigate={() => setOpen(false)} /></div>
          </div>
        </div>
      )}

      <main className="lg:pl-64 min-h-screen">
        {staticPreview && (
          <div role="status" className="px-4 sm:px-6 lg:px-10 pt-5">
            <div className="mx-auto w-full max-w-6xl rounded-2xl border border-[#e3d5b5] bg-[#f7efdd]/80 backdrop-blur px-4 py-3 shadow-[0_1px_2px_rgba(23,23,23,0.03),0_10px_24px_-18px_rgba(120,90,40,0.35)] flex items-start gap-2.5 text-sm text-[#6b4e1f]">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#9c7a3a]" />
              <p className="leading-relaxed">
                <strong className="font-semibold">This site has no backend (browser mode).</strong>{' '}
                {browserAI
                  ? 'Your API key stays in this browser and requests go straight to your provider.'
                  : 'Add a provider key in API Settings to use real AI in this browser, or use the demo templates.'}
              </p>
            </div>
          </div>
        )}
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-10 py-6 sm:py-9 pb-16">
          {children}
        </div>
      </main>
      <UpdateBanner />
      <ToastHost />
      <CommandPalette />
    </div>
  );
}
