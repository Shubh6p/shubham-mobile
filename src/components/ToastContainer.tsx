import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToastStore } from '../stores/toastStore';

export function ToastContainer() {
  const { toasts, dismissToast } = useToastStore();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed right-5 bottom-5 z-50 flex w-96 max-w-[calc(100vw-2.5rem)] flex-col gap-2">
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';
        const Icon = isSuccess ? CheckCircle2 : isError ? XCircle : Info;
        const styleClass = isSuccess
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
          : isError
            ? 'border-rose-200 bg-rose-50 text-rose-900'
            : 'border-slate-200 bg-white text-slate-900';
        const iconClass = isSuccess ? 'text-emerald-600' : isError ? 'text-rose-600' : 'text-indigo-600';

        return (
          <div
            key={toast.id}
            className={`flex items-start gap-3 rounded-xl border p-3.5 shadow-lg ${styleClass}`}
          >
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconClass}`} />
            <p className="flex-1 text-sm font-medium">{toast.message}</p>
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

