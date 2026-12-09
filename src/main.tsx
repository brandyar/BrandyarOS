import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Recover automatically if Vite dev server invalidates an optimized dependency chunk
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  try {
    const key = 'brandyar_vite_preload_reloaded';
    const last = Number(window.sessionStorage.getItem(key) ?? '0');
    if (Date.now() - last > 10_000) {
      window.sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  } catch {
    window.location.reload();
  }
});

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Unexpected render error.',
    };
  }

  componentDidCatch(error: unknown) {
    console.error('Brandyar render boundary caught error:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isFa = document.documentElement.lang !== 'en';
    return (
      <div
        dir={isFa ? 'rtl' : 'ltr'}
        className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-white rounded-[22px] border border-[#e5e5ea] p-7 text-center space-y-4 shadow-sm">
          <h1 className="text-[17px] font-semibold">
            {isFa
              ? 'خطای موقت در بارگذاری صفحه'
              : 'Temporary page load error'}
          </h1>
          <p className="text-[13px] text-[#6e6e73] leading-relaxed">
            {isFa
              ? 'یکی از ماژول‌ها به‌طور موقت بارگذاری نشد. با بارگذاری مجدد مشکل برطرف می‌شود.'
              : 'A module failed to load temporarily. Reloading the page usually resolves this.'}
          </p>
          {this.state.message && (
            <p
              dir="ltr"
              className="text-[11px] font-mono text-[#86868b] bg-[#f5f5f7] rounded-[12px] px-3 py-2 break-words"
            >
              {this.state.message}
            </p>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-10 px-6 rounded-full bg-[#0071e3] text-white text-[13px] font-medium hover:bg-[#0077ed] transition-colors"
          >
            {isFa ? 'بارگذاری مجدد' : 'Reload Page'}
          </button>
        </div>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
