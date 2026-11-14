import { useCallback, useEffect, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Edit2, FileText, Search, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { InvoicePreviewModal } from '../billing/InvoicePreviewModal';
import { EditInvoiceModal } from './EditInvoiceModal';
import { getErrorMessage } from '../../lib/errors';
import { formatIndianDateTime } from '../../lib/invoiceTemplate';
import { formatInr } from '../../lib/money';
import { useToastStore } from '../../stores/toastStore';
import type { InvoiceDetail, SalesQueryResult } from '../../types/api';

const PAGE_SIZE = 20;

interface InvoicesPageProps {
  externalInvoiceId?: number | null;
  onClearExternalInvoice?: () => void;
}

export function InvoicesPage({ externalInvoiceId, onClearExternalInvoice }: InvoicesPageProps) {
  const showToast = useToastStore((s) => s.showToast);

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'cancelled'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [result, setResult] = useState<SalesQueryResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewDetail, setPreviewDetail] = useState<InvoiceDetail | null>(null);
  const [editDetail, setEditDetail] = useState<InvoiceDetail | null>(null);
  const [confirmDeleteRow, setConfirmDeleteRow] = useState<{ id: number; invoice_no: string } | null>(null);
  const [deletingRow, setDeletingRow] = useState(false);

  const loadInvoices = useCallback(async () => {
    try {
      setLoading(true);
      const data = await window.api.invoices.listSales({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        status,
        search: search.trim() || undefined,
        page,
        pageSize: PAGE_SIZE
      });
      setResult(data);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, status, search, page, showToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadInvoices();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadInvoices]);

  const openInvoiceDetail = useCallback(
    async (invoiceId: number) => {
      try {
        const detail = await window.api.invoices.getById(invoiceId);
        if (!detail) {
          showToast('Invoice not found.', 'error');
          return;
        }
        setPreviewDetail(detail);
      } catch (err) {
        showToast(getErrorMessage(err), 'error');
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (externalInvoiceId) {
      void openInvoiceDetail(externalInvoiceId);
      onClearExternalInvoice?.();
    }
  }, [externalInvoiceId, onClearExternalInvoice, openInvoiceDetail]);

  const rows = result?.rows ?? [];
  const totalCount = result?.totalCount ?? 0;
  const totalPages = result?.totalPages ?? 1;
  const currentPage = result?.page ?? 1;
  const startIndex = totalCount === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const endIndex = Math.min(currentPage * PAGE_SIZE, totalCount);
  const hasDateFilter = Boolean(fromDate || toDate);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">All Invoices</h1>
          <p className="mt-1 text-sm text-slate-500">
            Browse all bills (20 per page), filter by calendar date range, or open any invoice to print/save PDF.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm shadow-xs">
          <span className="text-slate-500">Total Invoices: </span>
          <span className="font-semibold text-slate-900">{totalCount}</span>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-12">
        <div className="relative md:col-span-5">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search invoice #, customer name, phone, or IMEI..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPage(1);
              }}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 md:col-span-5">
          <Calendar className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            aria-label="From date"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            aria-label="To date"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
          />
          {hasDateFilter && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
                setPage(1);
              }}
              className="shrink-0 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              Show All
            </button>
          )}
        </div>

        <div className="md:col-span-2">
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as 'all' | 'active' | 'cancelled');
              setPage(1);
            }}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading invoices...</div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center">
            <FileText className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-700">No invoices found</p>
            <p className="mt-1 text-xs text-slate-400">
              {hasDateFilter || search
                ? 'Try clearing the date filter or search query.'
                : 'Invoices created in Sleek Bill will appear here.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">Invoice #</th>
                  <th className="px-4 py-3.5">Date &amp; Time</th>
                  <th className="px-4 py-3.5">Customer</th>
                  <th className="px-4 py-3.5 text-center">Items</th>
                  <th className="px-4 py-3.5 text-right">Total</th>
                  <th className="px-4 py-3.5">Mode</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => void openInvoiceDetail(row.id)}
                    className="cursor-pointer transition-colors hover:bg-teal-50/40"
                  >
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-teal-700">
                      {row.invoice_no}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {(() => {
                        const dt = formatIndianDateTime(row.invoice_date);
                        return `${dt.date} • ${dt.time}`;
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{row.customer_name || 'Walk-in'}</div>
                      {row.customer_phone && (
                        <div className="font-mono text-xs text-slate-500">{row.customer_phone}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center text-slate-700">{row.items_count}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">
                      {formatInr(row.grand_total)}
                    </td>
                    <td className="px-4 py-3 uppercase text-xs font-medium text-slate-600">
                      {row.payment_mode}
                    </td>
                    <td className="px-4 py-3">
                      {row.status === 'cancelled' ? (
                        <span className="inline-flex rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-medium text-rose-700">
                          Cancelled
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {row.status === 'active' && (
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              try {
                                const d = await window.api.invoices.getById(row.id);
                                if (d) setEditDetail(d);
                              } catch (err) {
                                showToast(getErrorMessage(err), 'error');
                              }
                            }}
                            title={`Edit ${row.invoice_no}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Edit2 className="h-3.5 w-3.5 text-teal-600" />
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteRow({ id: row.id, invoice_no: row.invoice_no });
                          }}
                          title={`Delete ${row.invoice_no}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {totalCount > 0 && (
          <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/60 px-4 py-3 text-sm sm:flex-row">
            <p className="text-xs text-slate-500">
              Showing <span className="font-semibold text-slate-800">{startIndex}</span>–
              <span className="font-semibold text-slate-800">{endIndex}</span> of{' '}
              <span className="font-semibold text-slate-800">{totalCount}</span> invoices
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Previous</span>
              </button>
              <span className="px-2 text-xs font-medium text-slate-700">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <InvoicePreviewModal
        open={Boolean(previewDetail)}
        detail={previewDetail}
        showNewBillButton={false}
        allowCancel
        allowDelete
        onClose={() => setPreviewDetail(null)}
        onInvoiceUpdated={(updated) => {
          setPreviewDetail(updated);
          void loadInvoices();
        }}
        onInvoiceDeleted={() => {
          setPreviewDetail(null);
          void loadInvoices();
        }}
      />

      <EditInvoiceModal
        open={Boolean(editDetail)}
        detail={editDetail}
        onClose={() => setEditDetail(null)}
        onSaved={() => {
          setEditDetail(null);
          void loadInvoices();
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteRow)}
        title={`Delete ${confirmDeleteRow?.invoice_no ?? 'Bill'}?`}
        message="This will permanently delete the bill, restock all sold items back to inventory, delete the customer record if this was their only bill, and free the bill number if it was the latest invoice."
        confirmLabel="Delete Bill"
        busy={deletingRow}
        onCancel={() => setConfirmDeleteRow(null)}
        onConfirm={async () => {
          if (!confirmDeleteRow) return;
          try {
            setDeletingRow(true);
            const res = await window.api.invoices.delete(confirmDeleteRow.id);
            showToast(
              `Deleted ${res.deletedInvoiceNo}${res.rolledBackCounter ? ' (bill number freed)' : ''}`,
              'success'
            );
            setConfirmDeleteRow(null);
            void loadInvoices();
          } catch (err) {
            showToast(getErrorMessage(err), 'error');
          } finally {
            setDeletingRow(false);
          }
        }}
      />
    </div>
  );
}
