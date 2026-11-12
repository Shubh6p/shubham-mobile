import { useCallback, useEffect, useMemo, useState } from 'react';
import { endOfWeek, format, startOfMonth, startOfWeek, subDays } from 'date-fns';
import {
  Award,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  IndianRupee,
  Receipt,
  Search,
  Smartphone,
  X
} from 'lucide-react';
import { getErrorMessage } from '../../lib/errors';
import { formatIndianDateTime } from '../../lib/invoiceTemplate';
import { formatInr } from '../../lib/money';
import { useToastStore } from '../../stores/toastStore';
import type { InvoiceDetail, SalesFilterInput, SalesQueryResult } from '../../types/api';
import { InvoicePreviewModal } from '../billing/InvoicePreviewModal';

type DatePreset = 'today' | 'yesterday' | 'this_week' | 'this_month' | 'all_time' | 'custom';

interface SalesPageProps {
  initialInvoiceId?: number | null;
  onInitialInvoiceHandled?: () => void;
}

function getPresetDates(preset: DatePreset): { fromDate: string; toDate: string } {
  const now = new Date();
  if (preset === 'today') {
    const today = format(now, 'yyyy-MM-dd');
    return { fromDate: today, toDate: today };
  }
  if (preset === 'yesterday') {
    const yest = format(subDays(now, 1), 'yyyy-MM-dd');
    return { fromDate: yest, toDate: yest };
  }
  if (preset === 'this_week') {
    const start = format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const end = format(endOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');
    return { fromDate: start, toDate: end };
  }
  if (preset === 'this_month') {
    const start = format(startOfMonth(now), 'yyyy-MM-dd');
    const today = format(now, 'yyyy-MM-dd');
    return { fromDate: start, toDate: today };
  }
  return { fromDate: '', toDate: '' };
}

export function SalesPage({ initialInvoiceId = null, onInitialInvoiceHandled }: SalesPageProps) {
  const showToast = useToastStore((s) => s.showToast);

  const [datePreset, setDatePreset] = useState<DatePreset>('this_month');
  const [customFromDate, setCustomFromDate] = useState(() => format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [customToDate, setCustomToDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [paymentMode, setPaymentMode] = useState<'all' | 'cash' | 'upi' | 'card' | 'mixed'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'cancelled'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [salesData, setSalesData] = useState<SalesQueryResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [selectedDetail, setSelectedDetail] = useState<InvoiceDetail | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const activeFilter: SalesFilterInput = useMemo(() => {
    const range =
      datePreset === 'custom'
        ? { fromDate: customFromDate, toDate: customToDate }
        : getPresetDates(datePreset);

    return {
      fromDate: range.fromDate,
      toDate: range.toDate,
      paymentMode,
      status: statusFilter,
      search: debouncedSearch,
      page,
      pageSize: 50
    };
  }, [datePreset, customFromDate, customToDate, paymentMode, statusFilter, debouncedSearch, page]);

  const loadSales = useCallback(async () => {
    setLoading(true);
    try {
      const result = await window.api.invoices.listSales(activeFilter);
      setSalesData(result);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [activeFilter, showToast]);

  useEffect(() => {
    void loadSales();
  }, [loadSales]);

  const openInvoiceDetail = useCallback(
    async (invoiceId: number) => {
      setLoadingDetailId(invoiceId);
      try {
        const detail = await window.api.invoices.getById(invoiceId);
        if (!detail) {
          showToast('Invoice not found.', 'error');
          return;
        }
        setSelectedDetail(detail);
      } catch (err) {
        showToast(getErrorMessage(err), 'error');
      } finally {
        setLoadingDetailId(null);
      }
    },
    [showToast]
  );

  // Support deep link from Inventory sold-unit invoice number
  useEffect(() => {
    if (initialInvoiceId) {
      void openInvoiceDetail(initialInvoiceId);
      onInitialInvoiceHandled?.();
    }
  }, [initialInvoiceId, openInvoiceDetail, onInitialInvoiceHandled]);

  const handleExportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const res = await window.api.invoices.exportCsv(activeFilter);
      if (!res.canceled && res.filePath) {
        showToast(`Exported ${res.rowCount} invoice(s) to ${res.filePath}`, 'success');
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setExporting(false);
    }
  };

  const summary = salesData?.summary ?? {
    totalSalesPaise: 0,
    totalTaxPaise: 0,
    billCount: 0,
    phonesSold: 0,
    bestSellingBrand: null,
    dailySeries: []
  };

  const maxDailySales = useMemo(() => {
    if (summary.dailySeries.length === 0) return 1;
    return Math.max(1, ...summary.dailySeries.map((d) => d.totalSalesPaise));
  }, [summary.dailySeries]);

  const rows = salesData?.rows ?? [];
  const totalCount = salesData?.totalCount ?? 0;
  const totalPages = salesData?.totalPages ?? 1;
  const currentPage = salesData?.page ?? page;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Sales</h1>
            <p className="text-xs text-slate-500">
              Invoice history, GST totals, reprints, cancellations, and Excel CSV export
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExportCsv()}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-60"
        >
          <Download className="h-4 w-4" />
          <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: 'this_week', label: 'This Week' },
              { id: 'this_month', label: 'This Month' },
              { id: 'all_time', label: 'All Time' },
              { id: 'custom', label: 'Custom' }
            ] as Array<{ id: DatePreset; label: string }>
          ).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setDatePreset(preset.id);
                setPage(1);
              }}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                datePreset === preset.id
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {preset.label}
            </button>
          ))}

          {datePreset === 'custom' && (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <label className="text-xs font-medium text-slate-500">From</label>
              <input
                type="date"
                value={customFromDate}
                onChange={(e) => {
                  setCustomFromDate(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <label className="text-xs font-medium text-slate-500">To</label>
              <input
                type="date"
                value={customToDate}
                onChange={(e) => {
                  setCustomToDate(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search customer name, phone, invoice no, or IMEI / S/N..."
              className="w-full rounded-xl border border-slate-300 py-2 pr-8 pl-9 text-sm focus:border-indigo-500 focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="md:col-span-3">
            <select
              value={paymentMode}
              onChange={(e) => {
                setPaymentMode(e.target.value as typeof paymentMode);
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Payment Modes</option>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
              <option value="mixed">Mixed</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as typeof statusFilter);
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="cancelled">Cancelled Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* 5 Summary Cards (Active bills only) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Sales</span>
            <IndianRupee className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900">{formatInr(summary.totalSalesPaise)}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Active bills in range</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Tax Collected</span>
            <Receipt className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900">{formatInr(summary.totalTaxPaise)}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">CGST + SGST + IGST</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Number of Bills</span>
            <FileText className="h-4 w-4 text-slate-500" />
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900">{summary.billCount}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Cancelled excluded</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Phones Sold</span>
            <Smartphone className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900">{summary.phonesSold}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Mobile Phone units</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Best-Selling Brand</span>
            <Award className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 truncate text-xl font-bold text-slate-900">
            {summary.bestSellingBrand ? summary.bestSellingBrand.name : '—'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {summary.bestSellingBrand
              ? `${summary.bestSellingBrand.unitsSold} unit(s) • ${formatInr(summary.bestSellingBrand.revenuePaise)}`
              : 'No phone sales in range'}
          </p>
        </div>
      </div>

      {/* Daily Sales Bar Chart */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-800">Daily Sales</h2>
          </div>
          <span className="text-xs text-slate-500">
            {summary.dailySeries.length > 0
              ? `${summary.dailySeries.length} active day(s)`
              : 'No active sales'}
          </span>
        </div>

        {summary.dailySeries.length === 0 ? (
          <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
            No active sales recorded in the selected date range.
          </div>
        ) : (
          <div className="flex h-40 items-end gap-2 overflow-x-auto pb-1">
            {summary.dailySeries.map((point) => {
              const heightPct = Math.max(8, Math.round((point.totalSalesPaise / maxDailySales) * 100));
              return (
                <div
                  key={point.date}
                  title={`${point.label}: ${formatInr(point.totalSalesPaise)} (${point.billCount} bill${point.billCount === 1 ? '' : 's'})`}
                  className="flex min-w-12 flex-1 flex-col items-center gap-1.5"
                >
                  <span className="text-[10px] font-medium text-slate-500">
                    {formatInr(point.totalSalesPaise).replace('.00', '')}
                  </span>
                  <div className="flex h-24 w-full max-w-12 items-end justify-center rounded-t-lg bg-slate-100">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className="w-full rounded-t-lg bg-indigo-500 transition-all hover:bg-indigo-600"
                    />
                  </div>
                  <span className="text-[11px] font-medium text-slate-600">{point.label}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Invoices Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading sales history...</div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-800">No invoices match the selected filters</p>
            <p className="mt-1 text-xs text-slate-500">
              Try changing the date range, status filter, or search query.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Invoice No</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-3 py-3 text-center">Items</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-3 py-3 text-center">Payment</th>
                    <th className="px-3 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => {
                    const { date, time } = formatIndianDateTime(row.invoice_date);
                    const cancelled = row.status === 'cancelled';
                    return (
                      <tr
                        key={row.id}
                        onClick={() => void openInvoiceDetail(row.id)}
                        className={`cursor-pointer transition-colors ${
                          cancelled ? 'bg-rose-50/40 hover:bg-rose-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-4 py-3 font-mono font-semibold text-indigo-700">
                          {row.invoice_no}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          <span className="font-medium text-slate-800">{date}</span>
                          {time && <span className="ml-1.5 text-slate-400">{time}</span>}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {row.customer_name || '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {row.customer_phone || '—'}
                        </td>
                        <td className="px-3 py-3 text-center font-medium text-slate-700">
                          {row.items_count}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-semibold ${
                            cancelled ? 'text-slate-400 line-through' : 'text-slate-900'
                          }`}
                        >
                          {formatInr(row.grand_total)}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span className="inline-flex rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-semibold uppercase text-slate-700">
                            {row.payment_mode}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-center">
                          {cancelled ? (
                            <span className="inline-flex rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                              CANCELLED
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                              ACTIVE
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={loadingDetailId === row.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              void openInvoiceDetail(row.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>{loadingDetailId === row.id ? 'Opening...' : 'View'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination (50 rows per page) */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              <span>
                Showing {(currentPage - 1) * 50 + 1}–{Math.min(currentPage * 50, totalCount)} of{' '}
                {totalCount} invoice(s)
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Prev</span>
                </button>
                <span className="font-medium text-slate-700">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <InvoicePreviewModal
        open={Boolean(selectedDetail)}
        detail={selectedDetail}
        showNewBillButton={false}
        allowCancel={true}
        onClose={() => setSelectedDetail(null)}
        onInvoiceUpdated={(updated) => {
          setSelectedDetail(updated);
          void loadSales();
        }}
      />
    </div>
  );
}
