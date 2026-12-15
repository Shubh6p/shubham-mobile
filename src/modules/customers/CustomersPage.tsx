import { useCallback, useEffect, useState } from 'react';
import { Award, ChevronLeft, ChevronRight, Edit2, MapPin, Phone, Search, Trash2, Users, X } from 'lucide-react';
import { CustomerModal } from '../billing/CustomerModal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { getErrorMessage } from '../../lib/errors';
import { formatInr } from '../../lib/money';
import { useToastStore } from '../../stores/toastStore';
import type { CustomerItem, CustomerWithStats, CustomersQueryResult } from '../../types/api';

const PAGE_SIZE = 50;

export function CustomersPage() {
  const showToast = useToastStore((s) => s.showToast);

  const [result, setResult] = useState<CustomersQueryResult | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [defaultState, setDefaultState] = useState('Bihar');
  const [editingCustomer, setEditingCustomer] = useState<CustomerWithStats | null>(null);
  const [confirmDeleteCustomer, setConfirmDeleteCustomer] = useState<CustomerWithStats | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState(false);

  const loadCustomers = useCallback(async (queryText: string, pageNum: number) => {
    try {
      setLoading(true);
      const [pageData, settings] = await Promise.all([
        window.api.customers.listPaginated({
          query: queryText.trim() || undefined,
          page: pageNum,
          pageSize: PAGE_SIZE
        }),
        window.api.settings.getAll()
      ]);
      setResult(pageData);
      if (settings.shop_state) {
        setDefaultState(settings.shop_state);
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCustomers(search, page);
    }, 150);
    return () => clearTimeout(timer);
  }, [search, page, loadCustomers]);

  const filteredCustomers = result?.rows ?? [];
  const topCustomers = result?.topCustomers ?? [];
  const totalCustomersAll = result?.totalCustomersAll ?? 0;
  const repeatBuyerCount = result?.repeatBuyerCount ?? 0;
  const totalCount = result?.totalCount ?? 0;
  const totalPages = result?.totalPages ?? 1;
  const currentPage = result?.page ?? 1;
  const startIndex = totalCount === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const endIndex = Math.min(currentPage * PAGE_SIZE, totalCount);

  const handleCustomerSaved = async (saved: CustomerItem) => {
    const prev = editingCustomer;
    setEditingCustomer(null);
    await loadCustomers(search, page);
    if (prev) {
      showToast(`Updated customer "${saved.name}"`, 'success', {
        durationMs: 5000,
        actionLabel: 'Undo',
        onAction: async () => {
          await window.api.customers.upsert({
            name: prev.name,
            phone: prev.phone,
            village: prev.village ?? undefined,
            district: prev.district ?? undefined,
            state: prev.state ?? undefined,
            pincode: prev.pincode ?? undefined
          });
          await loadCustomers(search, page);
          showToast(`Reverted changes for "${prev.name}"`, 'info');
        }
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Customers</h1>
          <p className="mt-1 text-sm text-slate-500">
            View all customer details, top buyers, and search by name, number, address, city, or state.
          </p>
        </div>

        <div className="flex items-center gap-3 text-sm">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 shadow-xs">
            <span className="text-slate-500">Total: </span>
            <span className="font-semibold text-slate-900">{totalCustomersAll}</span>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 shadow-xs">
            <span className="text-slate-500">Repeat Buyers: </span>
            <span className="font-semibold text-teal-700">{repeatBuyerCount}</span>
          </div>
        </div>
      </div>

      {/* Top Customers (Most Bought) */}
      {topCustomers.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-amber-500" />
            <h2 className="text-base font-semibold text-slate-900">Top Customers (Most Bought)</h2>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {topCustomers.map((cust, idx) => (
              <div
                key={cust.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                      #{idx + 1} Top Buyer
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {cust.invoice_count} {cust.invoice_count === 1 ? 'bill' : 'bills'}
                    </span>
                  </div>
                  <p className="mt-2 truncate text-sm font-semibold text-slate-900">{cust.name}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                    <Phone className="h-3 w-3" />
                    <span>{cust.phone}</span>
                  </p>
                  {(cust.district || cust.state) && (
                    <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        {[cust.district, cust.state].filter(Boolean).join(', ')}
                      </span>
                    </p>
                  )}
                </div>

                <div className="mt-3 border-t border-slate-100 pt-2.5">
                  <p className="text-[11px] uppercase tracking-wide text-slate-400">Total Purchased</p>
                  <p className="text-base font-bold text-emerald-700">{formatInr(cust.total_spent)}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by customer name, phone number, address/village, city/district, state, or PIN..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-10 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPage(1);
              }}
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
              aria-label="Clear customer search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Customers Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading customers...</div>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-700">
              {search.trim() ? `No customers match "${search.trim()}"` : 'No customers saved yet'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Customers are saved automatically whenever you create a bill in Billing.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">Customer Name</th>
                  <th className="px-4 py-3.5">Phone Number</th>
                  <th className="px-4 py-3.5">Address / Village</th>
                  <th className="px-4 py-3.5">City / District</th>
                  <th className="px-4 py-3.5">State</th>
                  <th className="px-4 py-3.5 text-right">Bills</th>
                  <th className="px-4 py-3.5 text-right">Total Spent</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCustomers.map((cust) => (
                  <tr key={cust.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-medium text-slate-900">{cust.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{cust.phone}</td>
                    <td className="px-4 py-3 text-slate-600">{cust.village || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{cust.district || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {cust.state || '—'}
                      {cust.pincode ? ` (${cust.pincode})` : ''}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-700">
                      {cust.invoice_count}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">
                      {formatInr(cust.total_spent)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingCustomer(cust)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCustomer(cust)}
                          title={`Delete ${cust.name}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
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

        {totalCount > PAGE_SIZE && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span>
              Showing {startIndex}–{endIndex} of {totalCount} customers
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Prev</span>
              </button>
              <span className="font-medium text-slate-800">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      <CustomerModal
        open={Boolean(editingCustomer)}
        initialCustomer={editingCustomer}
        defaultState={defaultState}
        onClose={() => setEditingCustomer(null)}
        onConfirm={(saved) => void handleCustomerSaved(saved)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteCustomer)}
        title={`Delete customer "${confirmDeleteCustomer?.name}"?`}
        message={
          confirmDeleteCustomer && confirmDeleteCustomer.invoice_count > 0
            ? `Cannot delete this customer because they have ${confirmDeleteCustomer.invoice_count} existing bill(s). You must delete or cancel their bills first.`
            : 'Are you sure you want to permanently delete this customer record?'
        }
        confirmLabel="Delete Customer"
        busy={deletingCustomer}
        onCancel={() => setConfirmDeleteCustomer(null)}
        onConfirm={async () => {
          if (!confirmDeleteCustomer) return;
          if (confirmDeleteCustomer.invoice_count > 0) {
            showToast(
              `Cannot delete customer with ${confirmDeleteCustomer.invoice_count} existing bill(s).`,
              'error'
            );
            setConfirmDeleteCustomer(null);
            return;
          }
          const customerToDelete = confirmDeleteCustomer;
          try {
            setDeletingCustomer(true);
            await window.api.customers.delete(customerToDelete.id);
            setConfirmDeleteCustomer(null);
            await loadCustomers(search, page);
            showToast(`Deleted customer "${customerToDelete.name}"`, 'success', {
              durationMs: 5000,
              actionLabel: 'Undo',
              onAction: async () => {
                await window.api.customers.upsert({
                  name: customerToDelete.name,
                  phone: customerToDelete.phone,
                  village: customerToDelete.village ?? undefined,
                  district: customerToDelete.district ?? undefined,
                  state: customerToDelete.state ?? undefined,
                  pincode: customerToDelete.pincode ?? undefined
                });
                await loadCustomers(search, page);
                showToast(`Restored customer "${customerToDelete.name}"`, 'info');
              }
            });
          } catch (err) {
            showToast(getErrorMessage(err), 'error');
          } finally {
            setDeletingCustomer(false);
          }
        }}
      />
    </div>
  );
}
