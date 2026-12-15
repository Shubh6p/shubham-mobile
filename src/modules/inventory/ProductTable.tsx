import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight, Edit2, Plus, Trash2 } from 'lucide-react';
import { StockBadge } from '../../components/StockBadge';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { formatInr } from '../../lib/money';
import { getErrorMessage } from '../../lib/errors';
import { useToastStore } from '../../stores/toastStore';
import type { ProductItem, StockItem } from '../../types/api';

interface ProductTableProps {
  products: ProductItem[];
  isPhoneView: boolean;
  onAddStockToProduct: (product: ProductItem) => void;
  onEditProduct: (product: ProductItem) => void;
  onEditStockItem: (item: StockItem, isPhone: boolean) => void;
  onRefresh: () => void;
  onOpenInvoice?: (invoiceId: number) => void;
  highlightProductId?: number | null;
}

export function ProductTable({
  products,
  isPhoneView,
  onAddStockToProduct,
  onEditProduct,
  onEditStockItem,
  onRefresh,
  onOpenInvoice,
  highlightProductId = null
}: ProductTableProps) {
  const showToast = useToastStore((s) => s.showToast);
  const [expandedProductId, setExpandedProductId] = useState<number | null>(highlightProductId);
  const [unitsByProduct, setUnitsByProduct] = useState<Record<number, StockItem[]>>({});
  const [loadingUnitsFor, setLoadingUnitsFor] = useState<number | null>(null);
  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState<ProductItem | null>(null);
  const [confirmDeleteUnit, setConfirmDeleteUnit] = useState<StockItem | null>(null);
  const [busy, setBusy] = useState(false);

  const loadUnits = async (productId: number) => {
    setLoadingUnitsFor(productId);
    try {
      const units = await window.api.stock.listByProduct(productId);
      setUnitsByProduct((prev) => ({ ...prev, [productId]: units }));
    } finally {
      setLoadingUnitsFor(null);
    }
  };

  const toggleExpand = async (product: ProductItem) => {
    if (product.track_mode !== 'unit') return;
    if (expandedProductId === product.id) {
      setExpandedProductId(null);
      return;
    }
    setExpandedProductId(product.id);
    await loadUnits(product.id);
  };

  const handleConfirmDeleteProduct = async () => {
    if (!confirmDeleteProduct) return;
    const deletedProduct = confirmDeleteProduct;
    const hadStock = deletedProduct.stock_count > 0;
    try {
      setBusy(true);
      await window.api.products.archive(deletedProduct.id, hadStock);
      setConfirmDeleteProduct(null);
      onRefresh();
      if (hadStock) {
        showToast(`Cleared in-stock units and removed "${deletedProduct.name}"`, 'success');
      } else {
        showToast(`Removed "${deletedProduct.name}" from active inventory`, 'success', {
          durationMs: 5000,
          actionLabel: 'Undo',
          onAction: async () => {
            await window.api.products.restore(deletedProduct.id);
            onRefresh();
            showToast(`Restored "${deletedProduct.name}"`, 'info');
          }
        });
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
      setConfirmDeleteProduct(null);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteUnit = async () => {
    if (!confirmDeleteUnit) return;
    const deletedUnit = confirmDeleteUnit;
    try {
      setBusy(true);
      await window.api.stock.delete(deletedUnit.id);
      const pid = deletedUnit.product_id;
      setConfirmDeleteUnit(null);
      await loadUnits(pid);
      onRefresh();
      showToast('In-stock unit deleted', 'success', {
        durationMs: 5000,
        actionLabel: 'Undo',
        onAction: async () => {
          await window.api.stock.restore({
            productId: pid,
            imei1: deletedUnit.imei1,
            imei2: deletedUnit.imei2,
            serialNo: deletedUnit.serial_no
          });
          await loadUnits(pid);
          onRefresh();
          showToast('Deleted unit restored', 'info');
        }
      });
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
      setConfirmDeleteUnit(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-8 px-3 py-3.5" />
              <th className="px-4 py-3.5">Name</th>
              <th className="px-4 py-3.5">Colour</th>
              {isPhoneView && <th className="px-4 py-3.5">RAM / Storage</th>}
              <th className="px-4 py-3.5 text-right">Price (incl. GST)</th>
              <th className="px-4 py-3.5 text-right">Tax %</th>
              <th className="px-4 py-3.5">Stock</th>
              <th className="px-4 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {products.map((product) => {
              const isUnit = product.track_mode === 'unit';
              const isExpanded = expandedProductId === product.id;
              const units = unitsByProduct[product.id] ?? [];
              const specs = [product.ram, product.storage].filter(Boolean).join(' / ') || '—';

              return (
                <Fragment key={product.id}>
                  <tr
                    className={`transition-colors hover:bg-slate-50/80 ${
                      highlightProductId === product.id ? 'bg-teal-50/50' : ''
                    }`}
                  >
                    <td className="px-3 py-3.5">
                      {isUnit && (
                        <button
                          type="button"
                          onClick={() => void toggleExpand(product)}
                          title={isExpanded ? 'Collapse units' : 'Show IMEI / S/N units'}
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                        >
                          {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-900">
                      <button
                        type="button"
                        onClick={() => void toggleExpand(product)}
                        className={`text-left ${isUnit ? 'hover:text-teal-600' : 'cursor-default'}`}
                      >
                        {product.name}
                      </button>
                      {!isUnit && (
                        <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-normal text-slate-500">
                          Qty tracked
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">{product.colour || '—'}</td>
                    {isPhoneView && <td className="px-4 py-3.5 text-slate-600">{specs}</td>}
                    <td className="px-4 py-3.5 text-right font-medium text-slate-900">{formatInr(product.price)}</td>
                    <td className="px-4 py-3.5 text-right text-slate-600">{product.tax_percent}%</td>
                    <td className="px-4 py-3.5">
                      <StockBadge count={product.stock_count} lowStockLimit={product.low_stock_limit} />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onAddStockToProduct(product)}
                          title={isUnit ? 'Add unit (IMEI / S/N)' : 'Add quantity'}
                          className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-100"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>{isUnit ? 'Unit' : 'Stock'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditProduct(product)}
                          title="Edit product"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProduct(product)}
                          title={
                            product.stock_count > 0
                              ? 'Remove product and clear remaining in-stock units'
                              : 'Remove product'
                          }
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>

                  {isUnit && isExpanded && (
                    <tr className="bg-slate-50/70">
                      <td colSpan={isPhoneView ? 8 : 7} className="px-8 py-4">
                        {loadingUnitsFor === product.id ? (
                          <p className="text-xs text-slate-500">Loading units...</p>
                        ) : units.length === 0 ? (
                          <p className="text-xs text-slate-500">No units recorded yet.</p>
                        ) : (
                          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                            <table className="w-full text-left text-xs">
                              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-500">
                                <tr>
                                  <th className="px-4 py-2.5">
                                    {product.category_type === 'phone'
                                      ? 'IMEI 1 / IMEI 2'
                                      : 'Serial Number (S/N)'}
                                  </th>
                                  <th className="px-4 py-2.5">Status</th>
                                  <th className="px-4 py-2.5">Invoice</th>
                                  <th className="px-4 py-2.5 text-right">Unit Actions</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {units.map((unit) => {
                                  const isPhoneUnit = product.category_type === 'phone';
                                  return (
                                    <tr key={unit.id}>
                                      <td className="px-4 py-2.5 font-mono text-slate-800">
                                        {isPhoneUnit ? (
                                          <div>
                                            <span>{unit.imei1}</span>
                                            {unit.imei2 && (
                                              <span className="ml-2 text-slate-400">/ {unit.imei2}</span>
                                            )}
                                          </div>
                                        ) : (
                                          <span>{unit.serial_no}</span>
                                        )}
                                      </td>
                                      <td className="px-4 py-2.5">
                                        {unit.status === 'in_stock' ? (
                                          <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800">
                                            In stock
                                          </span>
                                        ) : (
                                          <span className="inline-flex rounded-full bg-slate-200 px-2 py-0.5 font-medium text-slate-700">
                                            Sold
                                          </span>
                                        )}
                                      </td>
                                      <td className="px-4 py-2.5 text-slate-600">
                                        {unit.sold_invoice_no ? (
                                          unit.sold_invoice_id && onOpenInvoice ? (
                                            <button
                                              type="button"
                                              onClick={() => onOpenInvoice(unit.sold_invoice_id!)}
                                              className="font-mono font-medium text-teal-600 hover:underline"
                                            >
                                              {unit.sold_invoice_no}
                                            </button>
                                          ) : (
                                            <span className="font-mono font-medium text-teal-600">
                                              {unit.sold_invoice_no}
                                            </span>
                                          )
                                        ) : (
                                          '—'
                                        )}
                                      </td>
                                      <td className="px-4 py-2.5 text-right">
                                        {unit.status === 'in_stock' ? (
                                          <div className="inline-flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => onEditStockItem(unit, isPhoneUnit)}
                                              className="rounded px-2 py-1 text-slate-600 hover:bg-slate-100"
                                            >
                                              Edit
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteUnit(unit)}
                                              className="rounded px-2 py-1 text-rose-600 hover:bg-rose-50"
                                            >
                                              Delete
                                            </button>
                                          </div>
                                        ) : (
                                          <span className="text-slate-400">Locked (Sold)</span>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(confirmDeleteProduct)}
        title="Remove Product"
        message={
          confirmDeleteProduct && confirmDeleteProduct.stock_count > 0
            ? `"${confirmDeleteProduct.name}" still has ${confirmDeleteProduct.stock_count} unit(s) in stock. Removing it will clear those remaining in-stock units and hide the product from Inventory. Existing sold bills remain intact.`
            : `Hide "${confirmDeleteProduct?.name ?? ''}" from active inventory? Historical bills referencing it remain intact.`
        }
        confirmLabel={
          confirmDeleteProduct && confirmDeleteProduct.stock_count > 0
            ? 'Clear Stock & Remove'
            : 'Remove'
        }
        busy={busy}
        onConfirm={() => void handleConfirmDeleteProduct()}
        onCancel={() => setConfirmDeleteProduct(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteUnit)}
        title="Delete In-Stock Unit"
        message={`Permanently delete in-stock unit "${confirmDeleteUnit?.imei1 ?? confirmDeleteUnit?.serial_no ?? ''}"?`}
        confirmLabel="Delete Unit"
        busy={busy}
        onConfirm={() => void handleConfirmDeleteUnit()}
        onCancel={() => setConfirmDeleteUnit(null)}
      />
    </>
  );
}

