import { useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Edit3, FileDown, PlusCircle, Printer, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Modal } from '../../components/Modal';
import { getErrorMessage } from '../../lib/errors';
import { buildInvoiceHtml, getInvoiceLayoutMode, type InvoicePageSize } from '../../lib/invoiceTemplate';
import { useToastStore } from '../../stores/toastStore';
import type { InvoiceDetail } from '../../types/api';
import { EditInvoiceModal } from '../invoices/EditInvoiceModal';

interface InvoicePreviewModalProps {
  open: boolean;
  detail: InvoiceDetail | null;
  autoPrintOnOpen?: boolean;
  showNewBillButton?: boolean;
  allowCancel?: boolean;
  allowDelete?: boolean;
  onClose: () => void;
  onNewBill?: () => void;
  onInvoiceUpdated?: (detail: InvoiceDetail) => void;
  onInvoiceDeleted?: (invoiceId: number) => void;
}

export function InvoicePreviewModal({
  open,
  detail,
  autoPrintOnOpen = false,
  showNewBillButton = true,
  allowCancel = false,
  allowDelete = false,
  onClose,
  onNewBill,
  onInvoiceUpdated,
  onInvoiceDeleted
}: InvoicePreviewModalProps) {
  const showToast = useToastStore((s) => s.showToast);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<InvoicePageSize>('half-a4');
  const [printing, setPrinting] = useState(false);
  const [savingPdf, setSavingPdf] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const autoPrintedInvoiceIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      autoPrintedInvoiceIdRef.current = null;
      setShowCancelConfirm(false);
      setShowDeleteConfirm(false);
      setShowEditModal(false);
      setCancelReason('');
      return;
    }

    let cancelled = false;
    window.api.settings
      .getLogoDataUrl()
      .then((url) => {
        if (!cancelled) setLogoDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setLogoDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const handlePrint = async () => {
    if (!detail || printing) return;
    setPrinting(true);
    try {
      const res = await window.api.invoices.print(detail.invoice.id, pageSize);
      const sizeTag = pageSize === 'half-a4' ? 'Half-A4' : pageSize.toUpperCase();
      if (res.printed) {
        showToast(`Sent ${detail.invoice.invoice_no} to printer (${sizeTag}).`, 'success');
      } else {
        showToast(res.failureReason || 'Print was cancelled.', 'info');
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setPrinting(false);
    }
  };

  useEffect(() => {
    if (!open || !detail || !autoPrintOnOpen) return;
    if (autoPrintedInvoiceIdRef.current === detail.invoice.id) return;
    autoPrintedInvoiceIdRef.current = detail.invoice.id;

    const timer = window.setTimeout(() => {
      void handlePrint();
    }, 150);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, detail?.invoice.id, autoPrintOnOpen]);

  const handleSavePdf = async () => {
    if (!detail || savingPdf) return;
    setSavingPdf(true);
    try {
      const res = await window.api.invoices.savePdf(detail.invoice.id, pageSize);
      const sizeTag = pageSize === 'half-a4' ? 'Half-A4' : pageSize.toUpperCase();
      if (!res.canceled && res.filePath) {
        showToast(`Saved PDF (${sizeTag}): ${res.filePath}`, 'success');
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSavingPdf(false);
    }
  };

  const html = useMemo(() => {
    if (!detail) return '';
    return buildInvoiceHtml(detail, logoDataUrl, { previewMode: true, pageSize });
  }, [detail, logoDataUrl, pageSize]);

  const layoutLabel = useMemo(() => {
    if (!detail) return '';
    const mode = getInvoiceLayoutMode(detail.items.length);
    if (mode === 'half-a4') return 'Half-Page A4 (210 × 148.5 mm top half)';
    if (mode === 'full-a4') return 'Full-Page A4 (9–25 items)';
    return 'Multi-Page A4 (>25 items)';
  }, [detail]);

  const handleConfirmCancel = async () => {
    if (!detail || cancelling) return;
    const trimmed = cancelReason.trim();
    if (trimmed.length < 3) {
      showToast('Please enter a cancellation reason (at least 3 characters).', 'error');
      return;
    }

    setCancelling(true);
    try {
      const updated = await window.api.invoices.cancel({
        invoiceId: detail.invoice.id,
        reason: trimmed
      });
      setShowCancelConfirm(false);
      setCancelReason('');
      onInvoiceUpdated?.(updated);
      showToast(`Invoice ${updated.invoice.invoice_no} cancelled and stock restored.`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setCancelling(false);
    }
  };

  if (!detail) return null;

  const isCancelled = detail.invoice.status === 'cancelled';

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={`Invoice ${detail.invoice.invoice_no} — ${isCancelled ? 'CANCELLED' : 'Print Preview'}`}
        maxWidthClass="max-w-5xl"
      >
        <div className="space-y-4">
          {isCancelled && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
              <strong className="font-semibold">CANCELLED:</strong>{' '}
              {detail.invoice.cancelled_reason || 'No reason recorded.'}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <span className="font-semibold text-slate-800">{layoutLabel}</span>
                <span className="ml-2 text-slate-500">
                  &bull; {detail.items.length} line{detail.items.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 border-l border-slate-300 pl-3">
                <label htmlFor="preview-page-size" className="font-medium text-slate-600">
                  Page Size:
                </label>
                <select
                  id="preview-page-size"
                  value={pageSize}
                  onChange={(e) => setPageSize(e.target.value as InvoicePageSize)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-xs hover:border-slate-400 focus:border-teal-500 focus:outline-none"
                >
                  <option value="half-a4">Half A4 (Default)</option>
                  <option value="a5">A5 (Compact)</option>
                  <option value="a4">Full A4</option>
                  <option value="letter">Letter</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {allowDelete && (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete Bill</span>
                </button>
              )}

              {!isCancelled && (
                <button
                  type="button"
                  onClick={() => setShowEditModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-4 w-4" />
                  <span>Edit Bill</span>
                </button>
              )}

              {allowCancel && !isCancelled && (
                <button
                  type="button"
                  onClick={() => setShowCancelConfirm(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Ban className="h-4 w-4" />
                  <span>Cancel Bill</span>
                </button>
              )}

              <button
                type="button"
                disabled={savingPdf}
                onClick={() => void handleSavePdf()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                <FileDown className="h-4 w-4" />
                <span>{savingPdf ? 'Saving PDF...' : 'Save as PDF'}</span>
              </button>

              <button
                type="button"
                disabled={printing}
                onClick={() => void handlePrint()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-teal-700 disabled:opacity-60"
              >
                <Printer className="h-4 w-4" />
                <span>{printing ? 'Printing...' : allowCancel ? 'Reprint' : 'Print'}</span>
              </button>

              {showNewBillButton && onNewBill && (
                <button
                  type="button"
                  onClick={onNewBill}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700"
                >
                  <PlusCircle className="h-4 w-4" />
                  <span>New Bill</span>
                </button>
              )}
            </div>
          </div>

          <iframe
            title={`Invoice ${detail.invoice.invoice_no}`}
            srcDoc={html}
            sandbox="allow-same-origin"
            className="h-[68vh] w-full rounded-xl border border-slate-300 bg-slate-200"
          />
        </div>
      </Modal>

      <Modal
        open={showCancelConfirm}
        onClose={() => !cancelling && setShowCancelConfirm(false)}
        title={`Cancel ${detail.invoice.invoice_no}?`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Cancelling this bill will mark it as <strong>CANCELLED</strong>, restore sold IMEIs/units and
            quantities back to inventory, and exclude it from sales totals. The invoice number will{' '}
            <strong>not</strong> be reused.
          </p>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Cancellation Reason *
            </label>
            <textarea
              rows={3}
              autoFocus
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Wrong IMEI selected or customer changed model"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={cancelling}
              onClick={() => setShowCancelConfirm(false)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Keep Bill
            </button>
            <button
              type="button"
              disabled={cancelling}
              onClick={() => void handleConfirmCancel()}
              className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-rose-700 disabled:opacity-60"
            >
              {cancelling ? 'Cancelling...' : 'Confirm Cancel Bill'}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={showDeleteConfirm}
        title={`Delete ${detail.invoice.invoice_no}?`}
        message="This will permanently delete the bill, restock sold items back to inventory, delete the customer record if this was their only bill, and free the bill number if it was the latest invoice."
        confirmLabel="Delete Bill"
        busy={deleting}
        onCancel={() => setShowDeleteConfirm(false)}
        onConfirm={async () => {
          try {
            setDeleting(true);
            const res = await window.api.invoices.delete(detail.invoice.id);
            showToast(
              `Deleted ${res.deletedInvoiceNo}${res.rolledBackCounter ? ' (bill number freed)' : ''}`,
              'success'
            );
            setShowDeleteConfirm(false);
            onInvoiceDeleted?.(detail.invoice.id);
            onClose();
          } catch (err) {
            showToast(getErrorMessage(err), 'error');
          } finally {
            setDeleting(false);
          }
        }}
      />

      <EditInvoiceModal
        open={showEditModal}
        detail={detail}
        onClose={() => setShowEditModal(false)}
        onSaved={(updated) => {
          onInvoiceUpdated?.(updated);
        }}
      />
    </>
  );
}

