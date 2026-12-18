import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type Kind = 'info' | 'success' | 'error' | 'warn';
interface Toast {
  id: number;
  kind: Kind;
  title: string;
  body?: string;
}

const Ctx = createContext<(t: Omit<Toast, 'id'>, ms?: number) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));
  const push = useCallback((t: Omit<Toast, 'id'>, ms = 5000) => {
    const id = Date.now() + Math.random();
    setToasts((all) => [...all.slice(-3), { ...t, id }]);
    if (ms > 0) setTimeout(() => dismiss(id), ms);
  }, []);
  const icon = { info: Info, success: CheckCircle2, error: AlertTriangle, warn: AlertTriangle };
  const tone = { info: 'text-accent', success: 'text-good', error: 'text-bad', warn: 'text-warn' };
  return (
    <Ctx.Provider value={push}>
      {children}
      <div
        className="no-print pointer-events-none fixed inset-x-0 top-[max(3.5rem,calc(env(safe-area-inset-top)+3rem))] z-[60] flex flex-col items-center gap-2 p-3 sm:top-16 sm:items-end sm:p-4"
        aria-live="polite"
        role="status"
      >
        <AnimatePresence>
          {toasts.map((t) => {
            const Icon = icon[t.kind];
            return (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-line-strong bg-elev p-3.5 shadow-card"
              >
                <Icon className={`mt-0.5 size-5 shrink-0 ${tone[t.kind]}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{t.title}</p>
                  {t.body && <p className="mt-0.5 text-sm text-muted">{t.body}</p>}
                </div>
                <button onClick={() => dismiss(t.id)} className="rounded-md p-1 text-faint hover:text-fg" aria-label="Dismiss">
                  <X className="size-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
