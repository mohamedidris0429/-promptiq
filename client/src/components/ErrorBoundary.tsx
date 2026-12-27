import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

/**
 * Friendly fallback when a page crashes, so users see a clear message
 * with a way out instead of a blank screen.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, message: String((error as Error)?.message || '').slice(0, 200) };
  }

  componentDidCatch(error: unknown) {
    console.error('PROMPTIQ page error:', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-line bg-white p-6 text-center shadow-[0_10px_30px_-18px_rgba(23,23,23,0.35)]">
          <h1 className="font-display text-lg font-semibold text-softblack">Something went wrong on this page</h1>
          <p className="mt-2 text-sm text-slate-500 leading-relaxed">
            Your saved prompts and settings are safe. Reload the app to continue.
          </p>
          {this.state.message && (
            <p className="mt-2 text-[11px] text-slate-400 break-words">{this.state.message}</p>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              onClick={() => window.location.reload()}
              className="rounded-xl bg-softblack px-4 py-2 text-sm font-medium text-white hover:opacity-90"
            >
              Reload app
            </button>
            <button
              onClick={() => { window.location.href = '/'; }}
              className="rounded-xl border border-line bg-white px-4 py-2 text-sm font-medium text-charcoal hover:bg-[#fbfaf7]"
            >
              Go to Home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
