import { useEffect, useMemo, useRef, useState } from 'react';
import { FileDown, PlusCircle, Printer } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { getErrorMessage } from '../../lib/errors';
import { buildInvoiceHtml, getInvoiceLayoutMode } from '../../lib/invoiceTemplate';
import { useToastStore } from '../../stores/toastStore';
import type { InvoiceDetail } from '../../types/api';

interface InvoicePreviewModalProps {
  open: boolean;
  detail: InvoiceDetail | null;
  autoPrintOnOpen?: boolean;
  onClose: () => void;
  onNewBill: () => void;
}

export function InvoicePreviewModal({
  open,
  detail,
  autoPrintOnOpen = false,
  onClose,
  onNewBill
}: InvoicePreviewModalProps) {
  const showToast = useToastStore((s) => s.showToast);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [savingPdf, setSavingPdf] = useState(false);
  const autoPrintedInvoiceIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      autoPrintedInvoiceIdRef.current = null;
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
      const res = await window.api.invoices.print(detail.invoice.id);
      if (res.printed) {
        showToast(`Sent ${detail.invoice.invoice_no} to printer.`, 'success');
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
      const res = await window.api.invoices.savePdf(detail.invoice.id);
      if (!res.canceled && res.filePath) {
        showToast(`Saved PDF: ${res.filePath}`, 'success');
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setSavingPdf(false);
    }
  };

  const html = useMemo(() => {
    if (!detail) return '';
    return buildInvoiceHtml(detail, logoDataUrl, { previewMode: true });
  }, [detail, logoDataUrl]);

  const layoutLabel = useMemo(() => {
    if (!detail) return '';
    const mode = getInvoiceLayoutMode(detail.items.length);
    if (mode === 'half-a4') return 'Half-Page A4 (210 × 148.5 mm top half)';
    if (mode === 'full-a4') return 'Full-Page A4 (9–25 items)';
    return 'Multi-Page A4 (>25 items)';
  }, [detail]);

  if (!detail) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Invoice ${detail.invoice.invoice_no} — Print Preview`}
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          <div>
            <span className="font-semibold text-slate-800">{layoutLabel}</span>
            <span className="ml-2 text-slate-500">
              &bull; {detail.items.length} line{detail.items.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
            >
              <Printer className="h-4 w-4" />
              <span>{printing ? 'Printing...' : 'Print'}</span>
            </button>

            <button
              type="button"
              onClick={onNewBill}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700"
            >
              <PlusCircle className="h-4 w-4" />
              <span>New Bill</span>
            </button>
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
  );
}
