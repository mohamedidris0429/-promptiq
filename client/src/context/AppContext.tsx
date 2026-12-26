import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, type Preferences, type StatusResponse } from '../lib/api';
import { isLocalMode } from '../lib/localApi';

export interface Toast { id: number; kind: 'success' | 'error' | 'info'; text: string }

interface AppContextValue {
  status: StatusResponse | null;
  prefs: Preferences | null;
  staticPreview: boolean;
  /** True when the static site has a provider connected in this browser. */
  browserAI: boolean;
  refreshStatus: () => Promise<StatusResponse | null>;
  savePrefs: (patch: Partial<Preferences>) => Promise<void>;
  toast: (text: string, kind?: Toast['kind']) => void;
  toasts: Toast[];
  dismissToast: (id: number) => void;
}

const fallbackPrefs: Preferences = {
  language: 'auto', mode: 'balanced', voiceEnabled: true, autoSubmit: false, ttsEnabled: true,
  silenceMs: 1800, maxRecordMs: 60000, sttEngine: 'auto', sttLanguage: 'auto', speechRate: 1, speechPitch: 1,
  voiceName: '', speechLanguage: 'en-IN', appDevLevel: 'beginner',
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [staticPreview, setStaticPreview] = useState(false);
  const [browserAI, setBrowserAI] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const idRef = useRef(1);

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const toast = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    const id = idRef.current++;
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const s = await api.get<StatusResponse>('/ai/status');
      const local = isLocalMode();
      setStaticPreview(local);
      setBrowserAI(local && Boolean(s.route?.configured));
      setStatus(s);
      setPrefs((p) => p ?? s.preferences);
      return s;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NO_BACKEND') setStaticPreview(true);
      return null;
    }
  }, []);

  const savePrefs = useCallback(async (patch: Partial<Preferences>) => {
    const res = await api.put<{ preferences: Preferences }>('/ai/settings', patch);
    setPrefs(res.preferences);
    setStatus((s) => (s ? { ...s, preferences: res.preferences } : s));
  }, []);

  useEffect(() => {
    refreshStatus().then((s) => { if (s) setPrefs(s.preferences); });
  }, [refreshStatus]);

  const value = useMemo<AppContextValue>(
    () => ({ status, prefs: prefs ?? fallbackPrefs, staticPreview, browserAI, refreshStatus, savePrefs, toast, toasts, dismissToast }),
    [status, prefs, staticPreview, browserAI, refreshStatus, savePrefs, toast, toasts, dismissToast]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
