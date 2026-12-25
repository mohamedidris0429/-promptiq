import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Loader2 } from 'lucide-react';

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ');
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';

export function Button({
  variant = 'secondary', size = 'md', loading = false, className = '', children, disabled, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'lg'; loading?: boolean }) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-200 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#85866a]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100 select-none';
  const sizes = { sm: 'px-2.5 py-1.5 text-xs', md: 'px-3.5 py-2 text-sm', lg: 'px-5 py-2.5 text-sm' };
  const variants: Record<BtnVariant, string> = {
    primary: 'bg-softblack hover:bg-[#2d2d2d] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_8px_20px_-10px_rgba(23,23,23,0.6)]',
    accent: 'bg-olive hover:bg-[#77785f] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_8px_20px_-10px_rgba(133,134,106,0.7)]',
    secondary: 'bg-white hover:bg-[#fbfaf7] text-charcoal border border-ink-600 shadow-[0_1px_2px_rgba(23,23,23,0.05)] hover:shadow-[0_6px_16px_-10px_rgba(23,23,23,0.25)]',
    ghost: 'text-slate-300 hover:bg-ink-800 hover:text-charcoal',
    danger: 'bg-rose-600 hover:bg-[#743222] text-white shadow-[0_6px_16px_-10px_rgba(133,58,38,0.6)]',
  };
  return (
    <button className={cx(base, sizes[size], variants[variant], className)} disabled={disabled || loading} {...rest}>
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ children, className = '', ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('bg-white border border-line rounded-2xl shadow-[0_1px_2px_rgba(23,23,23,0.04),0_12px_32px_-20px_rgba(23,23,23,0.22)]', className)} {...rest}>
      {children}
    </div>
  );
}

export function Badge({ children, className = '', ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full border border-line bg-ink-950 px-2 py-0.5 text-[11px] font-medium text-slate-400', className)} {...rest}>
      {children}
    </span>
  );
}

export function Spinner({ className = 'w-4 h-4' }: { className?: string }) {
  return <Loader2 className={cx('animate-spin', className)} />;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-300 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-500 mt-1 leading-relaxed">{hint}</span>}
    </label>
  );
}

export const inputClass = 'w-full rounded-xl bg-white border border-ink-600 px-3 py-2 text-sm text-charcoal placeholder:text-slate-500 shadow-[inset_0_1px_2px_rgba(23,23,23,0.03)] transition-all focus:outline-none focus:ring-2 focus:ring-[#85866a]/45 focus:border-[#85866a]';

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { className = '', ...rest } = props;
  return <textarea className={cx(inputClass, 'resize-y leading-relaxed', className)} {...rest} />;
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(inputClass, 'appearance-none pr-8 bg-no-repeat', className)}
      style={{ backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%2377756f' stroke-width='2'><path d='m6 9 6 6 6-6'/></svg>\")", backgroundPosition: 'right 0.6rem center' }}
      {...rest}>
      {children}
    </select>
  );
}

export function PageHeader({ title, subtitle, icon }: { title: string; subtitle?: string; icon?: ReactNode }) {
  return (
    <header className="mb-8 flex items-start gap-4">
      {icon && (
        <div className="mt-0.5 w-11 h-11 shrink-0 rounded-2xl bg-white border border-line text-charcoal shadow-[0_1px_2px_rgba(23,23,23,0.04),0_8px_20px_-14px_rgba(23,23,23,0.3)] flex items-center justify-center">
          {icon}
        </div>
      )}
      <div className="min-w-0">
        <h1 className="font-display text-[1.7rem] sm:text-[2.05rem] leading-[1.15] font-semibold text-softblack tracking-tight">{title}</h1>
        {subtitle && <p className="text-[13.5px] sm:text-sm text-slate-400 mt-1.5 leading-relaxed max-w-2xl">{subtitle}</p>}
      </div>
    </header>
  );
}

export interface ConfirmDialogProps {
  title: string;
  message?: string;
  confirmLabel?: string;
  danger?: boolean;
  /** When set, the dialog shows a text input and passes its value to onConfirm. */
  inputLabel?: string;
  placeholder?: string;
  initialValue?: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

/** In-app confirm/input dialog. Replaces browser confirm() and prompt() boxes. */
export function ConfirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, inputLabel, placeholder, initialValue = '', onConfirm, onCancel }: ConfirmDialogProps) {
  const [value, setValue] = useState(initialValue);
  const hasInput = !!inputLabel;

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onCancel(); }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  function submit() {
    if (hasInput && !value.trim()) return;
    onConfirm(value.trim());
  }

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-[#171717]/35 backdrop-blur-[2px] px-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}
    >
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-sm rounded-2xl border border-line bg-white p-5 shadow-[0_30px_80px_-30px_rgba(23,23,23,0.55)]">
        <h3 className="text-sm font-semibold text-charcoal">{title}</h3>
        {message && <p className="text-xs text-slate-400 mt-1.5 leading-relaxed break-words">{message}</p>}
        {hasInput && (
          <label className="block mt-4">
            <span className="block text-xs font-medium text-slate-300 mb-1.5">{inputLabel}</span>
            <input
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); submit(); }
              }}
              maxLength={60}
              placeholder={placeholder}
              className="w-full rounded-xl bg-white border border-ink-600 px-3 py-2 text-sm text-charcoal placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#85866a]/45"
              aria-label={inputLabel}
            />
          </label>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onCancel} autoFocus={!hasInput}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} size="sm" onClick={submit} disabled={hasInput && !value.trim()}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}

export function Alert({ kind = 'error', children, onClose }: { kind?: 'error' | 'info' | 'warning' | 'success'; children: ReactNode; onClose?: () => void }) {
  const styles = {
    error: 'bg-rose-500/10 border-rose-500/25 text-rose-200',
    info: 'bg-ink-800 border-line text-slate-300',
    warning: 'bg-amber-500/10 border-amber-500/25 text-amber-200',
    success: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200',
  };
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={cx('rounded-xl border px-4 py-3 text-sm flex items-start justify-between gap-3', styles[kind])}>
      <div className="min-w-0 break-words leading-relaxed">{children}</div>
      {onClose && <button onClick={onClose} className="text-current opacity-60 hover:opacity-100 text-xs shrink-0" aria-label="Dismiss">✕</button>}
    </div>
  );
}
