import { useCallback, useState } from 'react';
import { api, type GenerateResponse, type ModuleName, type PromptItem, type ResultMeta } from '../lib/api';
import type { TransformAction } from '../components/ResultPanel';
import { useApp } from '../context/AppContext';
import { demoCreate, demoGenerate, demoUpdate } from '../lib/demo';

function moduleFromEndpoint(endpoint: string, payload: Record<string, unknown>): ModuleName {
  if (endpoint.includes('/architect/')) return 'architect';
  if (endpoint.includes('/planner/')) return payload.appDevLevel !== undefined ? 'app' : 'planner';
  if (endpoint.includes('/research')) return 'research';
  if (endpoint.includes('/image/')) return 'image';
  return 'generator';
}

export interface WorkflowResult {
  output: string;
  meta: ResultMeta | null;
  promptId: number | null;
  isSaved: boolean;
}

interface Params {
  endpoint: string;
  buildPayload: (base: Record<string, unknown>) => Record<string, unknown>;
}

/** Shared generate / transform workflow for text-based modules. */
export function useWorkflow({ endpoint, buildPayload }: Params) {
  const { staticPreview, browserAI } = useApp();
  const [loading, setLoading] = useState(false);
  const [activeAction, setActiveAction] = useState<'new' | TransformAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [clarification, setClarification] = useState<string[] | null>(null);
  const [result, setResult] = useState<WorkflowResult | null>(null);

  const run = useCallback(async (action: 'new' | TransformAction, base: Record<string, unknown>, keepId?: number | null) => {
    setError(null);
    setErrorCode(null);
    setLoading(true);
    setActiveAction(action);
    try {
      const payload = buildPayload({
        ...base,
        action,
        previousOutput: action === 'new' ? '' : result?.output || '',
      });

      // Static preview without a provider: build the result from local templates.
      if (staticPreview && !browserAI) {
        const module = moduleFromEndpoint(endpoint, payload);
        const inputText = String(payload.input ?? '');
        const language = String(payload.language ?? 'auto');
        const mode = String(payload.mode ?? 'balanced');
        const demo = demoGenerate({
          module,
          input: inputText,
          language,
          mode,
          action,
          previousOutput: action === 'new' ? '' : result?.output || '',
        });
        setClarification(null);
        const draft = { module, title: demo.title, userInput: inputText, output: demo.output, language, mode, meta: demo.meta };
        if (action === 'new') {
          const item = demoCreate(draft);
          setResult({ output: demo.output, meta: demo.meta, promptId: item.id, isSaved: false });
        } else {
          let pid = result?.promptId ?? keepId ?? null;
          if (!pid) pid = demoCreate(draft).id;
          else demoUpdate(pid, { output: demo.output });
          setResult({ output: demo.output, meta: demo.meta, promptId: pid, isSaved: result?.isSaved || false });
        }
        return;
      }

      const res = await api.post<GenerateResponse>(endpoint, payload);
      if (res.needsClarification) {
        setClarification(res.questions || []);
        setResult(null);
        return;
      }
      setClarification(null);
      const output = res.output || '';
      if (action === 'new' || !res.promptId) {
        const pid = res.promptId ?? keepId ?? result?.promptId ?? null;
        // A transformed result is stored as a new version of the same record.
        if (action !== 'new' && pid) {
          await api.put(`/prompts/${pid}`, { output });
        }
        setResult({
          output,
          meta: res.meta || null,
          promptId: pid,
          isSaved: action === 'new' ? false : result?.isSaved || false,
        });
      } else {
        setResult({ output, meta: res.meta || null, promptId: res.promptId, isSaved: false });
      }
    } catch (err: any) {
      setError(err?.message || 'The request failed.');
      setErrorCode(err?.code || null);
    } finally {
      setLoading(false);
      setActiveAction(null);
    }
  }, [endpoint, buildPayload, result, staticPreview, browserAI]);

  const updateOutput = useCallback((text: string) => {
    setResult((r) => (r ? { ...r, output: text } : r));
  }, []);

  const updateSaved = useCallback((saved: boolean) => {
    setResult((r) => (r ? { ...r, isSaved: saved } : r));
  }, []);

  const clearClarification = useCallback(() => setClarification(null), []);
  const clearError = useCallback(() => { setError(null); setErrorCode(null); }, []);

  return {
    loading, activeAction, error, errorCode, clarification, result,
    run, updateOutput, updateSaved, clearClarification, clearError,
    setResult,
  };
}

export function isSavedItem(item: PromptItem) {
  return !!item.isSaved;
}
