import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { stripMarkdown } from '../lib/format';

type Engine = 'server' | 'browser' | 'none';

export interface TtsState {
  speaking: boolean;
  paused: boolean;
  engine: Engine;
  browserSupported: boolean;
  /** Resolves when playback finishes, is stopped, or fails. Never rejects. */
  speak: (text: string) => Promise<boolean>;
  stop: () => void;
  pause: () => void;
  resume: () => void;
}

/**
 * Text-to-speech with two real engines:
 *  - 'server': OpenAI-compatible /audio/speech through the backend (when a TTS model is configured)
 *  - 'browser': window.speechSynthesis (no API key needed; voice quality depends on the OS)
 */
export function useTts(): TtsState {
  const { status, prefs, toast } = useApp();
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const finishRef = useRef<((ok: boolean) => void) | null>(null);
  const sessionRef = useRef(0);

  const browserSupported = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  const serverAvailable = !!status?.route.hasTts;
  const engine: Engine = serverAvailable ? 'server' : browserSupported ? 'browser' : 'none';

  const cleanup = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (browserSupported) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
  }, [browserSupported]);

  const finish = useCallback((ok: boolean) => {
    const f = finishRef.current;
    finishRef.current = null;
    if (f) f(ok);
  }, []);

  const stop = useCallback(() => {
    sessionRef.current++;
    cleanup();
    setSpeaking(false);
    setPaused(false);
    finish(true);
  }, [cleanup, finish]);

  useEffect(() => () => {
    sessionRef.current++;
    cleanup();
    finishRef.current = null;
  }, [cleanup]);

  const speakBrowser = useCallback(async (text: string, session: number): Promise<boolean> => {
    if (!browserSupported) return false;
    const synth = window.speechSynthesis;
    synth.cancel();
    const voices = synth.getVoices();
    const lang = prefs?.speechLanguage || 'en-IN';
    const chosen =
      voices.find((v) => prefs?.voiceName && v.name === prefs.voiceName) ||
      voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(lang.split('-')[0].toLowerCase())) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    // Split long text into sentence-sized chunks. Some browsers cut off long utterances.
    const chunks: string[] = [];
    let rest = text;
    while (rest.length > 0 && chunks.length < 60) {
      if (rest.length <= 220) { chunks.push(rest); break; }
      let cut = rest.lastIndexOf('. ', 220);
      if (cut < 80) cut = rest.lastIndexOf(' ', 220);
      if (cut < 1) cut = 220;
      chunks.push(rest.slice(0, cut + 1));
      rest = rest.slice(cut + 1).trimStart();
    }
    return new Promise<boolean>((resolve) => {
      let i = 0;
      let done = false;
      finishRef.current = (ok) => { if (!done) { done = true; resolve(ok); } };
      const next = () => {
        if (done || session !== sessionRef.current) return;
        if (i >= chunks.length) { done = true; resolve(true); return; }
        const u = new SpeechSynthesisUtterance(chunks[i++]);
        if (chosen) u.voice = chosen;
        u.lang = chosen?.lang || lang;
        u.rate = prefs?.speechRate || 1;
        u.pitch = prefs?.speechPitch || 1;
        u.onend = () => next();
        u.onerror = (ev) => {
          const err = (ev as SpeechSynthesisErrorEvent).error;
          if (err === 'canceled' || err === 'interrupted' || done) { done = true; resolve(true); return; }
          done = true;
          finishRef.current = null;
          toast(`Speech synthesis failed (${err || 'unknown error'}).`, 'error');
          resolve(false);
        };
        synth.speak(u);
      };
      next();
    });
  }, [browserSupported, prefs, toast]);

  const speak = useCallback(async (rawText: string): Promise<boolean> => {
    const text = stripMarkdown(rawText);
    if (!text) return false;
    const session = ++sessionRef.current;
    cleanup();
    setSpeaking(true);
    setPaused(false);

    if (serverAvailable) {
      try {
        const res = await fetch('/api/ai/voice/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ input: text }),
        });
        if (session !== sessionRef.current) return true;
        if (!res.ok) {
          let msg = `Speech service error (${res.status}).`;
          try { const j = await res.json(); msg = j?.error?.message || msg; } catch { /* ignore */ }
          throw new Error(msg);
        }
        const blob = await res.blob();
        if (session !== sessionRef.current) return true;
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;
        const ok = await new Promise<boolean>((resolve) => {
          audio.onended = () => resolve(true);
          audio.onerror = () => resolve(false);
          finishRef.current = (stopped) => { audio.pause(); resolve(stopped); };
          audio.play().catch(() => resolve(false));
        });
        if (session === sessionRef.current) {
          finishRef.current = null;
          cleanup();
          setSpeaking(false);
          setPaused(false);
          if (!ok) toast('Could not play the server speech audio.', 'error');
        }
        return ok;
      } catch (err: any) {
        if (session !== sessionRef.current) return true;
        finishRef.current = null;
        cleanup();
        setSpeaking(false);
        setPaused(false);
        if (browserSupported) {
          toast(`${err?.message || 'Server speech failed.'} Trying the browser voice.`, 'info');
          setSpeaking(true);
          const okBrowser = await speakBrowser(text, session);
          if (session === sessionRef.current) { finishRef.current = null; setSpeaking(false); setPaused(false); }
          return okBrowser;
        }
        toast(err?.message || 'Could not read the response aloud.', 'error');
        return false;
      }
    }

    if (browserSupported) {
      const ok = await speakBrowser(text, session);
      if (session === sessionRef.current) { finishRef.current = null; setSpeaking(false); setPaused(false); }
      return ok;
    }

    setSpeaking(false);
    toast('Read aloud is not available. Configure a TTS model in API Settings or use Chrome or Edge.', 'error');
    return false;
  }, [cleanup, serverAvailable, browserSupported, speakBrowser, toast]);

  const pause = useCallback(() => {
    if (audioRef.current) { audioRef.current.pause(); setPaused(true); }
    if (browserSupported && window.speechSynthesis.speaking) { window.speechSynthesis.pause(); setPaused(true); }
  }, [browserSupported]);

  const resume = useCallback(() => {
    if (audioRef.current) { audioRef.current.play().catch(() => {}); setPaused(false); }
    if (browserSupported && window.speechSynthesis.paused) { window.speechSynthesis.resume(); setPaused(false); }
  }, [browserSupported]);

  return { speaking, paused, engine, browserSupported, speak, stop, pause, resume };
}
