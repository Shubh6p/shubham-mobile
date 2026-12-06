import { useState } from 'react';
import { CheckCircle2, Info, RotateCcw, X, XCircle } from 'lucide-react';
import { useToastStore } from '../stores/toastStore';

export function ToastContainer() {
  const { toasts, dismissToast } = useToastStore();
  const [busyId, setBusyId] = useState<number | null>(null);
  if (toasts.length === 0) return null;

  return (
    <div className="fixed right-5 bottom-5 z-[9999] pointer-events-none flex w-96 max-w-[calc(100vw-2.5rem)] flex-col gap-2">
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';
        const Icon = isSuccess ? CheckCircle2 : isError ? XCircle : Info;
        const styleClass = isSuccess
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
          : isError
            ? 'border-rose-200 bg-rose-50 text-rose-900'
            : 'border-slate-200 bg-white text-slate-900';
        const iconClass = isSuccess ? 'text-emerald-600' : isError ? 'text-rose-600' : 'text-teal-600';

        const handleAction = async () => {
          if (!toast.onAction || busyId === toast.id) return;
          try {
            setBusyId(toast.id);
            await toast.onAction();
            dismissToast(toast.id);
          } finally {
            setBusyId(null);
          }
        };

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto animate-toast-enter flex items-center gap-3 rounded-2xl border p-3.5 shadow-2xl backdrop-blur-md ${styleClass}`}
          >
            <Icon className={`h-5 w-5 shrink-0 ${iconClass}`} />
            <p className="flex-1 text-sm font-medium">{toast.message}</p>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                disabled={busyId === toast.id}
                onClick={handleAction}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" />
                {busyId === toast.id ? 'Undoing...' : toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded p-0.5 opacity-60 hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

