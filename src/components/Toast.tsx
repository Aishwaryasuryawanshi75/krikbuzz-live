import { Bell, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  title: string;
  body?: string;
  variant: 'wicket' | 'info' | 'success';
}

export function ToastStack({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: string) => void }) {
  if (items.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
      aria-live="polite"
    >
      {items.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto animate-pop flex items-start gap-2.5 rounded-xl border p-3 shadow-2xl backdrop-blur-xl ${
            t.variant === 'wicket'
              ? 'border-rose-500/50 bg-rose-950/90 text-rose-100'
              : t.variant === 'success'
                ? 'border-emerald-500/50 bg-emerald-950/90 text-emerald-100'
                : 'border-slate-700 bg-slate-900/95 text-slate-100'
          }`}
        >
          {t.variant === 'wicket' ? (
            <Bell className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          ) : t.variant === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold">{t.title}</p>
            {t.body && <p className="mt-0.5 text-[11px] opacity-85">{t.body}</p>}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
