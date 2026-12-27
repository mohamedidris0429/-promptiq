import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Mic, Square, XCircle, RotateCcw, Send, Volume2, Info, AlertTriangle, Settings2, MessageSquareText,
} from 'lucide-react';
import { api, type GenerateResponse, type PromptItem } from '../lib/api';
import { useApp } from '../context/AppContext';
import { demoCreate, demoGenerate } from '../lib/demo';
import { useTts } from '../hooks/useTts';
import { ResultPanel, SetupNeeded, type TransformAction } from '../components/ResultPanel';
import { Alert, Badge, Button, Card, PageHeader, Select, TextArea, cx } from '../components/ui';

type VoiceState = 'IDLE' | 'REQUESTING' | 'LISTENING' | 'TRANSCRIBING' | 'EDITING' | 'THINKING' | 'SPEAKING' | 'COMPLETED' | 'ERROR';

const STATE_LABEL: Record<VoiceState, string> = {
  IDLE: 'Idle',
  REQUESTING: 'Requesting microphone…',
  LISTENING: 'Listening…',
  TRANSCRIBING: 'Transcribing…',
  EDITING: 'Check the transcription',
  THINKING: 'Thinking…',
  SPEAKING: 'Speaking…',
  COMPLETED: 'Completed',
  ERROR: 'Needs attention',
};

const STATE_STYLE: Record<VoiceState, string> = {
  IDLE: 'bg-ink-800 text-slate-300 border-ink-600',
  REQUESTING: 'bg-amber-500/10 text-amber-200 border-amber-500/30',
  LISTENING: 'bg-rose-500/15 text-rose-200 border-rose-500/40',
  TRANSCRIBING: 'bg-cyan-500/10 text-cyan-200 border-cyan-500/30',
  EDITING: 'bg-brand-500/15 text-brand-200 border-brand-500/35',
  THINKING: 'bg-amber-500/10 text-amber-200 border-amber-500/30',
  SPEAKING: 'bg-accent-500/15 text-accent-300 border-accent-500/35',
  COMPLETED: 'bg-emerald-500/10 text-emerald-200 border-emerald-500/30',
  ERROR: 'bg-rose-500/10 text-rose-200 border-rose-500/30',
};

const STT_LANGS: Array<{ value: string; label: string; bcp: string }> = [
  { value: 'auto', label: 'Auto detect (Tamil / English / mixed)', bcp: '' },
  { value: 'english', label: 'English', bcp: 'en-IN' },
  { value: 'tamil', label: 'தமிழ் (Tamil)', bcp: 'ta-IN' },
  { value: 'hindi', label: 'हिन्दी (Hindi)', bcp: 'hi-IN' },
];

function pickRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

function extFromMime(mime: string) {
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mp4')) return 'm4a';
  if (mime.includes('wav')) return 'wav';
  return 'webm';
}

function fmtDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default function VoiceAssistant() {
  const location = useLocation();
  const { prefs, status, savePrefs, toast, staticPreview, browserAI } = useApp();
  const tts = useTts();

  const [voiceState, setVoiceState] = useState<VoiceState>('IDLE');
  const stateRef = useRef<VoiceState>('IDLE');
  const [transcript, setTranscript] = useState('');
  const transcriptRef = useRef('');
  const [interim, setInterim] = useState('');
  const interimRef = useRef('');
  const [levels, setLevels] = useState<number[]>([]);
  const [durationMs, setDurationMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [continuous, setContinuous] = useState(false);
  const continuousRef = useRef(false);
  const [sttLang, setSttLang] = useState(prefs?.sttLanguage || 'auto');
  const [result, setResult] = useState<{ output: string; meta: any; promptId: number | null; isSaved: boolean } | null>(null);
  const [transformBusy, setTransformBusy] = useState(false);

  // Media / recognition refs
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const speechStartedRef = useRef(false);
  const lastVoiceAtRef = useRef(0);
  const levelsRef = useRef<number[]>([]);
  const frameRef = useRef(0);
  const stopReasonRef = useRef<'manual' | 'silence' | 'timeout'>('manual');
  const cancelledRef = useRef(false);
  const sessionRef = useRef(0);
  const recogRef = useRef<any>(null);
  const finalTextRef = useRef('');
  const lastResultAtRef = useRef(0);
  const recogErrorRef = useRef<string | null>(null);
  const sendingRef = useRef(false);
  const mountedRef = useRef(true);
  const autoStartedRef = useRef(false);
  const ttsRef = useRef(tts);
  ttsRef.current = tts;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const SpeechCtor: any = typeof window !== 'undefined'
    ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    : null;
  const browserSttSupported = !!SpeechCtor;
  const serverSttAvailable = !!status?.route.hasStt;
  const enginePref = prefs?.sttEngine || 'auto';
  const engine: 'server' | 'browser' | 'none' =
    enginePref === 'server' ? (serverSttAvailable ? 'server' : 'none')
      : enginePref === 'browser' ? (browserSttSupported ? 'browser' : 'none')
        : serverSttAvailable ? 'server' : browserSttSupported ? 'browser' : 'none';

  const setState = useCallback((s: VoiceState) => {
    stateRef.current = s;
    setVoiceState(s);
  }, []);

  const setMountedState = useCallback((s: VoiceState) => {
    if (!mountedRef.current) return;
    setState(s);
  }, [setState]);

  const clearTimers = useCallback(() => {
    if (rafRef.current !== null) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    if (timerRef.current !== null) { clearInterval(timerRef.current); timerRef.current = null; }
  }, []);

  const releaseMedia = useCallback(() => {
    clearTimers();
    if (recorderRef.current) {
      try { recorderRef.current.onstop = null; if (recorderRef.current.state !== 'inactive') recorderRef.current.stop(); } catch { /* ignore */ }
      recorderRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    levelsRef.current = [];
  }, [clearTimers]);

  const stopPlayback = useCallback(() => {
    ttsRef.current.stop();
  }, []);

  // ---------------- Server-engine transcription ----------------
  const transcribeServer = useCallback(async (blob: Blob, mime: string, session: number) => {
    setMountedState('TRANSCRIBING');
    try {
      const form = new FormData();
      form.append('audio', blob, `recording.${extFromMime(mime)}`);
      form.append('language', sttLang === 'auto' ? 'auto' : sttLang);
      const res = await api.postForm<{ text: string; model: string }>('/ai/voice/transcribe', form);
      if (session !== sessionRef.current || !mountedRef.current) return;
      const text = (res.text || '').trim();
      if (!text) {
        setError('No speech was recognized. Please try again and speak clearly.');
        setMountedState('ERROR');
        return;
      }
      transcriptRef.current = text;
      setTranscript(text);
      setError(null);
      setState('EDITING');
    } catch (err: any) {
      if (session !== sessionRef.current || !mountedRef.current) return;
      setError(err?.message || 'Transcription failed. Check the network and STT model, then retry.');
      setMountedState('ERROR');
    }
  }, [sttLang, setMountedState]);

  const finalizeServerCapture = useCallback((session: number) => {
    clearTimers();
    const mime = recogMimeRef.current || 'audio/webm';
    const chunks = chunksRef.current;
    const speechStarted = speechStartedRef.current;
    const reason = stopReasonRef.current;
    chunksRef.current = [];
    releaseMedia();
    if (!mountedRef.current || cancelledRef.current || session !== sessionRef.current) {
      setMountedState('IDLE');
      return;
    }
    setLevels([]);
    const blob = new Blob(chunks, { type: mime });
    if (!speechStarted) {
      setError('No speech was detected. Hold the microphone button, wait for "Listening", then speak clearly.');
      setMountedState(reason === 'timeout' ? 'IDLE' : 'ERROR');
      return;
    }
    if (blob.size < 1200) {
      setError('The recording is empty or too short. Please try again.');
      setMountedState('ERROR');
      return;
    }
    void transcribeServer(blob, mime, session);
  }, [clearTimers, releaseMedia, transcribeServer, setMountedState]);

  const recogMimeRef = useRef('audio/webm');

  const startServerRecording = useCallback(async () => {
    setError(null);
    setStatusNote(null);
    stopPlayback();
    stopBrowserRecognitionRef.current?.();
    setState('REQUESTING');
    const session = ++sessionRef.current;
    cancelledRef.current = false;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw Object.assign(new Error('unsupported'), { name: 'UnsupportedError' });
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (session !== sessionRef.current || !mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx: AudioContext = new AudioCtx();
      audioCtxRef.current = ctx;
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.5;
      source.connect(analyser);

      const mime = pickRecorderMime();
      recogMimeRef.current = mime || 'audio/webm';
      let recorder: MediaRecorder;
      try {
        recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }
      recogMimeRef.current = recorder.mimeType || mime || 'audio/webm';
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data); };
      recorder.onstop = () => finalizeServerCapture(session);
      recorder.onerror = () => {
        if (session !== sessionRef.current) return;
        releaseMedia();
        setError('Audio recording failed on this device. Try another browser.');
        setMountedState('ERROR');
      };
      recorderRef.current = recorder;
      recorder.start(200);

      startedAtRef.current = performance.now();
      speechStartedRef.current = false;
      lastVoiceAtRef.current = startedAtRef.current;
      levelsRef.current = [];
      frameRef.current = 0;
      setDurationMs(0);
      setLevels([]);
      setState('LISTENING');

      const silenceMs = prefsRef.current?.silenceMs || 1800;
      const maxMs = prefsRef.current?.maxRecordMs || 60000;
      const buf = new Uint8Array(analyser.fftSize);

      const loop = () => {
        if (session !== sessionRef.current || !mountedRef.current) return;
        const rec = recorderRef.current;
        if (!rec || rec.state === 'inactive') return;
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / buf.length);
        const level = Math.min(1, rms * 4);
        const now = performance.now();
        if (level > 0.12) {
          speechStartedRef.current = true;
          lastVoiceAtRef.current = now;
        }
        frameRef.current++;
        if (frameRef.current % 3 === 0) {
          const next = levelsRef.current.length >= 40 ? levelsRef.current.slice(1) : levelsRef.current.slice();
          next.push(level);
          levelsRef.current = next;
          setLevels(next);
          setDurationMs(now - startedAtRef.current);
        }
        if (speechStartedRef.current && now - lastVoiceAtRef.current > silenceMs) {
          stopServerCaptureRef.current?.('silence');
          return;
        }
        if (now - startedAtRef.current > maxMs) {
          stopServerCaptureRef.current?.('timeout');
          return;
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (e: any) {
      if (session !== sessionRef.current) return;
      releaseMedia();
      setMountedState('ERROR');
      const name = e?.name || '';
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
        setError('Microphone permission was denied. Allow microphone access for this site in your browser settings, then try again.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setError('No microphone was found. Connect a microphone or headset and try again.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setError('The microphone is busy or cannot be read. Close other apps that use it and try again.');
      } else if (name === 'UnsupportedError' || !navigator.mediaDevices) {
        setError('This browser or page does not allow microphone capture. Use Chrome or Edge on HTTPS or localhost.');
      } else {
        setError(`Could not start the microphone: ${e?.message || name || 'unknown error'}`);
      }
    }
  }, [finalizeServerCapture, releaseMedia, setMountedState, setState, stopPlayback]);

  const stopServerCapture = useCallback((reason: 'manual' | 'silence' | 'timeout') => {
    if (stateRef.current !== 'LISTENING' && stateRef.current !== 'REQUESTING') return;
    stopReasonRef.current = reason;
    clearTimers();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try { rec.stop(); } catch { finalizeServerCapture(sessionRef.current); }
    } else {
      finalizeServerCapture(sessionRef.current);
    }
    if (reason === 'manual') setStatusNote('Stopped. Transcribing the recording…');
    if (reason === 'silence') setStatusNote('Silence detected. Transcription started.');
    if (reason === 'timeout') setStatusNote('Maximum recording length reached. Transcription started.');
  }, [clearTimers, finalizeServerCapture]);
  const stopServerCaptureRef = useRef(stopServerCapture);
  stopServerCaptureRef.current = stopServerCapture;

  // ---------------- Browser-engine recognition (Web Speech API) ----------------
  const bcpLang = useCallback(() => {
    const entry = STT_LANGS.find((l) => l.value === sttLang);
    if (entry && entry.bcp) return entry.bcp;
    return prefsRef.current?.speechLanguage || 'en-IN';
  }, [sttLang]);

  const stopBrowserRecognition = useCallback(() => {
    clearTimers();
    const rec = recogRef.current;
    if (rec) {
      try { rec.stop(); } catch { /* ignore */ }
    }
    if (stateRef.current === 'LISTENING') setState('TRANSCRIBING');
  }, [clearTimers, setState]);
  const stopBrowserRecognitionRef = useRef(stopBrowserRecognition);
  stopBrowserRecognitionRef.current = stopBrowserRecognition;

  const startBrowserRecognition = useCallback(() => {
    if (!SpeechCtor) return;
    setError(null);
    setStatusNote(null);
    stopPlayback();
    setState('REQUESTING');
    const session = ++sessionRef.current;
    cancelledRef.current = false;
    recogErrorRef.current = null;
    finalTextRef.current = '';
    interimRef.current = '';
    lastResultAtRef.current = performance.now();
    startedAtRef.current = performance.now();
    setInterim('');
    setDurationMs(0);

    const rec = new SpeechCtor();
    rec.lang = bcpLang();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    recogRef.current = rec;

    rec.onstart = () => {
      if (session !== sessionRef.current) return;
      setMountedState('LISTENING');
      const silenceMs = prefsRef.current?.silenceMs || 1800;
      const maxMs = prefsRef.current?.maxRecordMs || 60000;
      clearTimers();
      timerRef.current = window.setInterval(() => {
        if (session !== sessionRef.current) return;
        const now = performance.now();
        setDurationMs(now - startedAtRef.current);
        const hasSpeech = (finalTextRef.current + interimRef.current).trim().length > 0;
        if (now - startedAtRef.current > maxMs) { stopBrowserRecognitionRef.current(); return; }
        if (hasSpeech && now - lastResultAtRef.current > silenceMs) stopBrowserRecognitionRef.current();
      }, 200);
    };
    rec.onresult = (ev: any) => {
      if (session !== sessionRef.current) return;
      let interimStr = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        const text = r[0]?.transcript || '';
        if (r.isFinal) finalTextRef.current = (finalTextRef.current + ' ' + text).trim();
        else interimStr += text;
      }
      interimRef.current = interimStr;
      setInterim(interimStr);
      lastResultAtRef.current = performance.now();
    };
    rec.onerror = (ev: any) => {
      if (session !== sessionRef.current) return;
      const code = ev?.error || 'unknown';
      if (code === 'aborted') return;
      recogErrorRef.current = code;
    };
    rec.onend = () => {
      if (recogRef.current === rec) recogRef.current = null;
      clearTimers();
      if (!mountedRef.current || cancelledRef.current || session !== sessionRef.current) {
        setMountedState('IDLE');
        return;
      }
      const errCode = recogErrorRef.current;
      const text = (finalTextRef.current + ' ' + interimRef.current).replace(/\s+/g, ' ').trim();
      setDurationMs(performance.now() - startedAtRef.current);
      if (errCode) {
        const map: Record<string, string> = {
          'not-allowed': 'Microphone permission was denied. Allow microphone access in the browser site settings.',
          'service-not-allowed': 'Speech recognition is blocked by the browser settings or an insecure connection.',
          'audio-capture': 'No working microphone was found.',
          'network': 'Speech recognition needs a network connection and could not reach the browser speech service.',
          'language-not-supported': 'This language is not supported by the browser speech recognition.',
          'no-speech': 'No speech was detected. Please try again and speak clearly.',
        };
        setError(map[errCode] || `Speech recognition failed (${errCode}). Please try again.`);
        setMountedState('ERROR');
        return;
      }
      if (!text) {
        setError('No speech was recognized. Please try again and speak clearly.');
        setMountedState('ERROR');
        return;
      }
      transcriptRef.current = text;
      setTranscript(text);
      setInterim('');
      setError(null);
      setState('EDITING');
    };
    try {
      rec.start();
    } catch (e: any) {
      recogRef.current = null;
      setError(`Could not start speech recognition: ${e?.message || 'unknown error'}`);
      setMountedState('ERROR');
    }
  }, [SpeechCtor, bcpLang, clearTimers, setMountedState, setState, stopPlayback]);

  const startListening = useCallback(() => {
    const st = stateRef.current;
    if (st === 'LISTENING' || st === 'REQUESTING' || st === 'TRANSCRIBING' || st === 'THINKING') return;
    if (engine === 'none') {
      setError(enginePref === 'server'
        ? 'Server speech-to-text is selected, but no STT model is configured. Add one in API Settings or switch the engine to Browser.'
        : enginePref === 'browser'
          ? 'Browser speech recognition is not supported in this browser. Use Chrome or Edge, or configure a server STT model.'
          : 'Speech-to-text is not available. Add an STT model in API Settings, or use Chrome or Edge for browser speech recognition. You can still type below.');
      setState('ERROR');
      return;
    }
    if (engine === 'server') void startServerRecording();
    else startBrowserRecognition();
  }, [engine, enginePref, setState, startBrowserRecognition, startServerRecording]);

  const cancelCapture = useCallback(() => {
    cancelledRef.current = true;
    sessionRef.current++;
    if (recogRef.current) {
      try { recogRef.current.abort(); } catch { /* ignore */ }
      recogRef.current = null;
    }
    releaseMedia();
    setLevels([]);
    setInterim('');
    setDurationMs(0);
    setStatusNote(null);
    setState('IDLE');
  }, [releaseMedia, setState]);

  const stopListening = useCallback(() => {
    if (stateRef.current !== 'LISTENING') return;
    if (engine === 'server') stopServerCapture('manual');
    else stopBrowserRecognition();
  }, [engine, stopBrowserRecognition, stopServerCapture]);

  // ---------------- Send to AI ----------------
  const sendToAI = useCallback(async (overrideText?: string) => {
    const text = (overrideText ?? transcriptRef.current).trim();
    if (!text) { toast('There is no request to send. Record or type something first.', 'info'); return; }
    if (sendingRef.current) return;
    if (stateRef.current === 'LISTENING' || stateRef.current === 'REQUESTING') cancelCapture();
    if (stateRef.current === 'TRANSCRIBING' || stateRef.current === 'THINKING') return;
    sendingRef.current = true;
    stopPlayback();
    setError(null);
    setState('THINKING');
    try {
      const language = prefsRef.current?.language || 'auto';
      const mode = prefsRef.current?.mode || 'balanced';
      let res: GenerateResponse;
      if (staticPreview && !browserAI) {
        // Demo mode on the static site: build the answer from a local template, not AI.
        const demo = demoGenerate({ module: 'voice', input: text, language, mode });
        const item = demoCreate({
          module: 'voice',
          title: text.length > 70 ? `${text.slice(0, 70)}…` : text,
          userInput: text, output: demo.output, language, mode, meta: demo.meta,
        });
        res = { output: demo.output, meta: demo.meta, promptId: item.id };
      } else {
        res = await api.post<GenerateResponse>('/ai/prompt/generate', { input: text, module: 'voice', language, mode });
      }
      if (!mountedRef.current) return;
      if (res.needsClarification) {
        setError(`PROMPTIQ needs a little more detail: ${(res.questions || []).join(' ')}`);
        setMountedState('EDITING');
        return;
      }
      setResult({ output: res.output || '', meta: res.meta || null, promptId: res.promptId ?? null, isSaved: false });
      setMountedState('COMPLETED');
      const shouldSpeak = !!prefsRef.current?.ttsEnabled;
      if (shouldSpeak) {
        setMountedState('SPEAKING');
        await ttsRef.current.speak(res.output || '');
      }
      if (!mountedRef.current) return;
      setMountedState('COMPLETED');
      if (continuousRef.current) {
        window.setTimeout(() => {
          if (mountedRef.current && continuousRef.current && stateRef.current === 'COMPLETED') startListening();
        }, 400);
      }
    } catch (err: any) {
      if (!mountedRef.current) return;
      setError(err?.message || 'The request failed. Check your connection and AI settings, then try again.');
      setMountedState('ERROR');
    } finally {
      sendingRef.current = false;
    }
  }, [cancelCapture, setMountedState, setState, startListening, stopPlayback, toast, staticPreview, browserAI]);

  const transformResult = useCallback(async (action: TransformAction) => {
    if (!result || transformBusy) return;
    setTransformBusy(true);
    setError(null);
    try {
      const language = prefsRef.current?.language || 'auto';
      const mode = prefsRef.current?.mode || 'balanced';
      const inputText = transcriptRef.current.trim() || 'Voice request';
      const res: GenerateResponse = staticPreview && !browserAI
        ? ({ ...demoGenerate({ module: 'voice', input: inputText, language, mode, action, previousOutput: result.output }), promptId: undefined } as GenerateResponse)
        : await api.post<GenerateResponse>('/ai/prompt/generate', {
            input: inputText, module: 'voice', language, mode, action, previousOutput: result.output,
          });
      if (!mountedRef.current) return;
      const output = res.output || '';
      const pid = res.promptId ?? result.promptId;
      if (pid) await api.put<{ item: PromptItem }>(`/prompts/${pid}`, { output }).catch(() => null);
      setResult((r) => (r ? { ...r, output, meta: res.meta || r.meta, promptId: pid } : r));
      if (prefsRef.current?.ttsEnabled) { setState('SPEAKING'); await ttsRef.current.speak(output); if (mountedRef.current) setState('COMPLETED'); }
    } catch (err: any) {
      if (mountedRef.current) setError(err?.message || 'The action failed. Try again.');
    } finally {
      if (mountedRef.current) setTransformBusy(false);
    }
  }, [result, transformBusy, setState, staticPreview, browserAI]);

  // Continuous mode ref sync
  useEffect(() => { continuousRef.current = continuous; }, [continuous]);

  // Cleanup on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelledRef.current = true;
      sessionRef.current++;
      if (recogRef.current) { try { recogRef.current.abort(); } catch { /* ignore */ } recogRef.current = null; }
      releaseMedia();
      ttsRef.current.stop();
    };
  }, [releaseMedia]);

  // Auto-start when opened from the dashboard microphone button
  useEffect(() => {
    if (!(location.state as any)?.autoStart || autoStartedRef.current) return;
    if (!status) return; // wait for status so the engine is known
    autoStartedRef.current = true;
    const t = window.setTimeout(() => startListening(), 300);
    return () => window.clearTimeout(t);
  }, [location.state, status, startListening]);

  const isListening = voiceState === 'LISTENING' || voiceState === 'REQUESTING';
  const isBusy = voiceState === 'TRANSCRIBING' || voiceState === 'THINKING';

  async function changePref(patch: Record<string, unknown>) {
    try { await savePrefs(patch as any); }
    catch { toast('Could not save the voice setting.', 'error'); }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Voice Assistant"
        subtitle="Speak naturally in Tamil, English or Tanglish. Check the transcription, then send it to AI. You can edit it before sending."
        icon={<Mic className="w-5 h-5" />}
      />

      {!status?.route.configured && <SetupNeeded message="No AI provider is configured. Voice capture works, but AI answers need a provider." />}

      {/* Status + engine */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={cx('px-3 py-1 text-xs', STATE_STYLE[voiceState])} aria-live="polite">
              <span className={cx('w-1.5 h-1.5 rounded-full', isListening ? 'bg-rose-400 blink' : voiceState === 'SPEAKING' ? 'bg-accent-400 blink' : 'bg-slate-400')} />
              {STATE_LABEL[voiceState]}
            </Badge>
            {isListening && <Badge className="bg-ink-800 text-slate-200 border-ink-600 tabular-nums">{fmtDuration(durationMs)}</Badge>}
            <Badge className="bg-ink-800 text-slate-400 border-ink-600">
              {engine === 'server' ? `Engine: server STT (${status?.route.sttModel})` : engine === 'browser' ? 'Engine: browser speech recognition' : 'Engine: not available'}
            </Badge>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Volume2 className="w-3.5 h-3.5" />
            Speech output: {status?.route.hasTts ? `server TTS (${status.route.ttsModel})` : tts.browserSupported ? 'browser voice' : 'not available'}
          </div>
        </div>

        {/* Voice controls */}
        <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => { setTranscript(''); transcriptRef.current = ''; setResult(null); startListening(); }}
              disabled={isBusy || isListening || engine === 'none'}
              className={cx(
                'relative w-16 h-16 rounded-full flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 disabled:opacity-40 disabled:cursor-not-allowed',
                isListening ? 'bg-rose-600 text-white mic-ring' : 'bg-brand-500 hover:bg-brand-600 text-white'
              )}
              aria-label={isListening ? 'Recording in progress' : 'Start voice recording'}
              title={engine === 'none' ? 'Speech recognition is not available' : 'Start speaking'}
            >
              <Mic className="w-7 h-7" />
            </button>
            <div className="min-w-0">
              {isListening ? (
                <div className="text-sm font-medium text-rose-200">Recording… speak now</div>
              ) : (
                <div className="text-sm font-medium text-slate-200">{voiceState === 'EDITING' ? 'Recording again?' : 'Tap to speak'}</div>
              )}
              <div className="text-xs text-slate-500">
                Auto-stops after {((prefs?.silenceMs || 1800) / 1000).toFixed(1)}s of silence · max {Math.round((prefs?.maxRecordMs || 60000) / 1000)}s
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {isListening && (
              <>
                <Button variant="primary" onClick={stopListening}><Square className="w-3.5 h-3.5" /> Stop &amp; Transcribe</Button>
                <Button variant="ghost" onClick={cancelCapture}><XCircle className="w-4 h-4" /> Cancel</Button>
              </>
            )}
            {(voiceState === 'EDITING' || voiceState === 'ERROR' || voiceState === 'COMPLETED') && !isBusy && (
              <Button variant="secondary" onClick={() => startListening()}><RotateCcw className="w-3.5 h-3.5" /> Record again</Button>
            )}
            {isBusy && (
              <Button variant="secondary" disabled><span className="w-3.5 h-3.5 rounded-full border-2 border-slate-400 border-t-transparent animate-spin inline-block" /> {STATE_LABEL[voiceState]}</Button>
            )}
          </div>
        </div>

        {/* Waveform (only real levels from the live audio stream) */}
        {engine === 'server' && isListening && (
          <div className="mt-4">
            <div className="h-14 flex items-end gap-[3px] rounded-lg bg-ink-900 border border-ink-700 px-3 py-2" aria-hidden="true">
              {Array.from({ length: 40 }).map((_, i) => {
                const v = levels[i] ?? 0;
                return <div key={i} className="flex-1 rounded-sm bg-gradient-to-t from-charcoal to-olive transition-[height] duration-75" style={{ height: `${Math.max(4, Math.round(v * 100))}%` }} />;
              })}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">Live microphone level. Recording {speechStartedRef.current ? 'has detected speech' : 'is waiting for speech'}.</div>
          </div>
        )}
        {engine === 'browser' && isListening && (
          <div className="mt-4 rounded-lg bg-ink-900 border border-ink-700 px-4 py-3 text-sm text-slate-300 min-h-[52px]">
            {interim || <span className="text-slate-500">Listening… your words will appear here as you speak.</span>}
          </div>
        )}

        {statusNote && !error && (
          <div className="mt-3 text-xs text-slate-400 flex items-center gap-1.5"><Info className="w-3.5 h-3.5" /> {statusNote}</div>
        )}
        {error && (
          <div className="mt-4">
            <Alert kind="error" onClose={() => setError(null)}>{error}</Alert>
          </div>
        )}
      </Card>

      {/* Transcription + send */}
      <Card className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-charcoal"><MessageSquareText className="w-4 h-4 text-slate-400" /> Transcription</div>
          <span className="text-[11px] text-slate-500">Editable before sending</span>
        </div>
        <TextArea
          value={transcript}
          onChange={(e) => { setTranscript(e.target.value); transcriptRef.current = e.target.value; }}
          rows={4}
          disabled={isBusy || isListening}
          placeholder="Your speech appears here. You can edit it, or type a request directly (for example: Bro, enakku oru website create pannanum. Athula login system and AI voice assistant venum.)"
          aria-label="Transcription (editable)"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={() => sendToAI()} loading={voiceState === 'THINKING'} disabled={!transcript.trim() || isBusy || isListening}>
            <Send className="w-3.5 h-3.5" /> Send to AI
          </Button>
          <Button variant="ghost" onClick={() => { setTranscript(''); transcriptRef.current = ''; setStatusNote(null); }} disabled={!transcript || isBusy || isListening}>Clear</Button>
          <label className="flex items-center gap-2 text-xs text-slate-300 ml-auto cursor-pointer select-none">
            <input type="checkbox" checked={continuous} onChange={(e) => setContinuous(e.target.checked)} className="accent-brand-500 w-4 h-4" />
            Continuous conversation
          </label>
        </div>
        {continuous && (
          <p className="text-[11px] text-slate-500 mt-2">
            Continuous mode is ON: after PROMPTIQ finishes speaking, the microphone opens again. The status badge always shows when the microphone is active. Turn it off or press Cancel to stop.
          </p>
        )}
      </Card>

      {/* Voice settings */}
      <Card className="p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-charcoal mb-3"><Settings2 className="w-4 h-4 text-slate-400" /> Voice settings</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">Speech recognition language</span>
            <Select value={sttLang} onChange={(e) => { setSttLang(e.target.value); changePref({ sttLanguage: e.target.value }); }} disabled={isListening || isBusy} aria-label="Speech recognition language">
              {STT_LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </Select>
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">Recognition engine</span>
            <Select value={enginePref} onChange={(e) => changePref({ sttEngine: e.target.value })} disabled={isListening || isBusy} aria-label="Recognition engine">
              <option value="auto">Auto (server STT first)</option>
              <option value="server">Server STT (Whisper / compatible)</option>
              <option value="browser">Browser speech recognition</option>
            </Select>
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">Silence stop time</span>
            <Select value={String(prefs?.silenceMs || 1800)} onChange={(e) => changePref({ silenceMs: Number(e.target.value) })} disabled={isListening || isBusy} aria-label="Silence stop time">
              <option value="1000">1.0 second</option>
              <option value="1800">1.8 seconds</option>
              <option value="2500">2.5 seconds</option>
              <option value="4000">4.0 seconds</option>
            </Select>
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">Spoken replies (TTS)</span>
            <Select value={prefs?.ttsEnabled ? 'on' : 'off'} onChange={(e) => changePref({ ttsEnabled: e.target.value === 'on' })} aria-label="Spoken replies">
              <option value="on">On — read the answer aloud</option>
              <option value="off">Off — text only</option>
            </Select>
          </label>
        </div>
        <div className="mt-3 flex items-start gap-2 text-[11px] text-slate-500">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>
            Voice accuracy depends on your microphone, background noise, accents and the selected model. Tanglish mixed with English technical words usually works best with the server STT (Whisper-type) model or English/Tamil auto-detect. Always check the transcription before sending. Raw audio is sent only to your configured provider and is not stored by PROMPTIQ.
          </span>
        </div>
      </Card>

      {/* AI response */}
      {result && (
        <ResultPanel
          output={result.output}
          meta={result.meta}
          promptId={result.promptId}
          isSaved={result.isSaved}
          busy={transformBusy}
          moduleLabel="Voice Assistant"
          onBusyAction={transformResult}
          onOutputChange={(text) => setResult((r) => (r ? { ...r, output: text } : r))}
          onSavedChange={(saved) => setResult((r) => (r ? { ...r, isSaved: saved } : r))}
        />
      )}
    </div>
  );
}
