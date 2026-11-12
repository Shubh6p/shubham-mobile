import { FileText } from 'lucide-react';

export function SalesPage() {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
          <FileText className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Sales</h1>
          <p className="text-sm text-slate-500">
            Invoice history, filters, summary cards, and cancellations will be implemented in Phase 6.
          </p>
        </div>
      </div>
    </div>
  );
}

