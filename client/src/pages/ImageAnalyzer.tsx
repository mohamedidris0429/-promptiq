import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { ImageIcon, UploadCloud, X, ScanEye, Info } from 'lucide-react';
import { api, ApiError, type GenerateResponse, type Language } from '../lib/api';
import { formatBytes } from '../lib/format';
import { LANGUAGE_OPTIONS } from '../lib/options';
import { useApp } from '../context/AppContext';
import { ResultPanel, SetupNeeded } from '../components/ResultPanel';
import { Alert, Button, Card, PageHeader, Select, TextArea } from '../components/ui';

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

export default function ImageAnalyzer() {
  const { status, toast } = useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [purpose, setPurpose] = useState<'auto' | 'generate' | 'edit'>('auto');
  const [language, setLanguage] = useState<Language>('auto');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<{ output: string; meta: any; promptId: number | null; isSaved: boolean } | null>(null);

  const configured = !!status?.route.configured;

  function acceptFile(f: File | null | undefined) {
    setError(null);
    if (!f) return;
    if (!ALLOWED.includes(f.type)) {
      setError(`Unsupported file type${f.type ? ` (${f.type})` : ''}. Use JPG, JPEG, PNG or WEBP.`);
      return;
    }
    if (f.size > MAX_BYTES) {
      setError(`Image is ${formatBytes(f.size)}. The maximum size is 10 MB.`);
      return;
    }
    if (f.size < 100) {
      setError('This file looks empty or corrupted.');
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setResult(null);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    acceptFile(e.dataTransfer.files?.[0]);
  }

  function clearFile() {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  async function analyze() {
    if (!file || loading) return;
    setError(null);
    setLoading(true);
    try {
      const form = new FormData();
      form.append('image', file);
      form.append('note', note.trim());
      form.append('purpose', purpose);
      form.append('language', language);
      const res = await api.postForm<GenerateResponse>('/ai/image/analyze', form);
      setResult({ output: res.output || '', meta: res.meta || null, promptId: res.promptId ?? null, isSaved: false });
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Image analysis failed.');
    } finally {
      setLoading(false);
    }
  }

  function resetAll() {
    clearFile();
    setNote('');
    setResult(null);
    setError(null);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Image Analyzer"
        subtitle="Upload an image. PROMPTIQ describes only what is visible and writes a professional generation or editing prompt."
        icon={<ImageIcon className="w-5 h-5" />}
      />

      {!configured && <SetupNeeded message="No AI provider is configured. Add a vision-capable model to analyze images." />}

      <Card className="p-4 sm:p-5 space-y-4">
        {!file ? (
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`rounded-xl border-2 border-dashed p-8 text-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${dragging ? 'border-brand-400 bg-brand-500/10' : 'border-ink-600 hover:border-brand-500/50 hover:bg-ink-900/60'}`}
          >
            <div className="mx-auto w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center justify-center mb-3">
              <UploadCloud className="w-6 h-6" />
            </div>
            <div className="text-sm font-medium text-slate-200">Drop an image here, or click to choose a file</div>
            <div className="text-xs text-slate-500 mt-1">JPG, JPEG, PNG or WEBP · up to 10 MB</div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative rounded-xl overflow-hidden border border-ink-600 bg-ink-900 sm:w-56 shrink-0">
              <img src={preview!} alt="Selected image preview" className="w-full h-44 sm:h-40 object-contain" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-slate-100 truncate">{file.name}</div>
              <div className="text-xs text-slate-500 mt-0.5">{file.type} · {formatBytes(file.size)}</div>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => inputRef.current?.click()} disabled={loading}>Change image</Button>
                <Button size="sm" variant="ghost" onClick={clearFile} disabled={loading}><X className="w-3.5 h-3.5" /> Remove</Button>
              </div>
            </div>
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          className="hidden"
          onChange={(e: ChangeEvent<HTMLInputElement>) => { acceptFile(e.target.files?.[0]); e.target.value = ''; }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">What do you want? (optional)</span>
            <Select value={purpose} onChange={(e) => setPurpose(e.target.value as any)} disabled={loading} aria-label="Purpose">
              <option value="auto">Auto — decide from my note</option>
              <option value="generate">Generate a similar new image</option>
              <option value="edit">Edit this image</option>
            </Select>
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">Reply language</span>
            <Select value={language} onChange={(e) => setLanguage(e.target.value as Language)} disabled={loading} aria-label="Reply language">
              {LANGUAGE_OPTIONS.filter((o) => o.value !== 'tanglish').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </label>
        </div>

        <label className="block">
          <span className="block text-xs font-medium text-slate-300 mb-1.5">Add a note (optional)</span>
          <TextArea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={2000}
            disabled={loading}
            placeholder="Example: Create an editing prompt to remove the background and make the lighting warmer."
            aria-label="Note for the analyzer"
          />
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="lg" onClick={analyze} loading={loading} disabled={!file || loading}>
            <ScanEye className="w-4 h-4" /> {loading ? 'Analyzing image…' : 'Analyze Image'}
          </Button>
          {result && <Button variant="secondary" onClick={resetAll} disabled={loading}>New analysis</Button>}
          <span className="text-[11px] text-slate-500 flex items-center gap-1"><Info className="w-3.5 h-3.5" /> The image is sent only to your configured AI provider.</span>
        </div>

        {error && <Alert kind="error" onClose={() => setError(null)}>{error}</Alert>}
      </Card>

      {result && (
        <ResultPanel
          output={result.output}
          meta={result.meta}
          promptId={result.promptId}
          isSaved={result.isSaved}
          moduleLabel="Image Analyzer"
          onOutputChange={(text) => setResult((r) => (r ? { ...r, output: text } : r))}
          onSavedChange={(saved) => setResult((r) => (r ? { ...r, isSaved: saved } : r))}
        />
      )}
    </div>
  );
}
