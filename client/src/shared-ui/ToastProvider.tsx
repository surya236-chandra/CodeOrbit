import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactElement,
  type ReactNode
} from 'react';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  pushToast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }): ReactElement {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-4), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const toneStyles: Record<ToastTone, string> = {
    info: 'border-cyan-400/60 bg-[#0b0d10] text-cyan-100 border-l-4 border-l-cyan-400',
    success:
      'border-[var(--co-accent)] bg-[#0b0d10] text-[var(--co-text-primary)] border-l-4 border-l-[var(--co-accent)]',
    warning: 'border-amber-400/70 bg-[#0b0d10] text-amber-100 border-l-4 border-l-amber-400',
    error: 'border-rose-500/80 bg-[#14070b] text-rose-100 border-l-4 border-l-rose-500'
  };

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-full sm:max-w-sm"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto border px-4 py-3.5 font-mono text-sm shadow-2xl ${toneStyles[toast.tone]}`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
