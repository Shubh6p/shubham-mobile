import { useEffect, useMemo, useState } from 'react';
import { IndianRupee, Layers, Save, User } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { getErrorMessage } from '../../lib/errors';
import { calculateBillSummary } from '../../lib/gst';
import { INDIAN_STATES } from '../../lib/indianStates';
import { formatInr, paiseToRupees, rupeesToPaise } from '../../lib/money';
import { useToastStore } from '../../stores/toastStore';
import type { InvoiceDetail } from '../../types/api';

interface EditInvoiceModalProps {
  open: boolean;
  detail: InvoiceDetail | null;
  onClose: () => void;
  onSaved: (updated: InvoiceDetail) => void;
}

interface EditableLine {
  id: number;
  description: string;
  imeiOrSerial: string | null;
  quantity: number;
  taxPercent: number;
  unitPricePaise: number;
  priceText: string;
}

export function EditInvoiceModal({ open, detail, onClose, onSaved }: EditInvoiceModalProps) {
  const showToast = useToastStore((s) => s.showToast);

  // Customer state
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerVillage, setCustomerVillage] = useState('');
  const [customerDistrict, setCustomerDistrict] = useState('');
  const [customerState, setCustomerState] = useState('');
  const [customerPincode, setCustomerPincode] = useState('');

  // Editable lines (price)
  const [lines, setLines] = useState<EditableLine[]>([]);

  // Payment state
  const [paymentMode, setPaymentMode] = useState<'cash' | 'upi' | 'card' | 'mixed'>('cash');
  const [upiRrn, setUpiRrn] = useState('');
  const [cardTxnId, setCardTxnId] = useState('');
  const [mixedCashText, setMixedCashText] = useState('');
  const [mixedUpiText, setMixedUpiText] = useState('');
  const [mixedCardText, setMixedCardText] = useState('');
  const [mixedUpiRrn, setMixedUpiRrn] = useState('');
  const [mixedCardTxnId, setMixedCardTxnId] = useState('');

  // Notes
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Initialize on open
  useEffect(() => {
    if (!open || !detail) return;
    setErrorMsg(null);

    // Customer
    setCustomerName((detail.invoice.customer_name ?? '').toUpperCase());
    setCustomerPhone(detail.invoice.customer_phone ?? '');
    setCustomerState(detail.invoice.customer_state ?? detail.shop.shop_state ?? 'Bihar');
    setCustomerPincode('');
    setCustomerVillage('');
    setCustomerDistrict('');

    // Try parsing address parts if present
    if (detail.invoice.customer_address) {
      const parts = detail.invoice.customer_address.split(',').map((p) => p.trim());
      if (parts.length >= 1) setCustomerVillage(parts[0]);
      if (parts.length >= 2) setCustomerDistrict(parts[1]);
      const pinMatch = /PIN Code\s*(\d{6})/i.exec(detail.invoice.customer_address);
      if (pinMatch) setCustomerPincode(pinMatch[1]);
    }

    // Lines
    setLines(
      detail.items.map((it) => ({
        id: it.id,
        description: it.description,
        imeiOrSerial: it.imei_or_serial,
        quantity: it.quantity,
        taxPercent: it.tax_percent,
        unitPricePaise: it.unit_price,
        priceText: String(paiseToRupees(it.unit_price))
      }))
    );

    // Payment Mode & Details
    const mode = detail.invoice.payment_mode;
    setPaymentMode(mode);
    setUpiRrn('');
    setCardTxnId('');
    setMixedCashText('');
    setMixedUpiText('');
    setMixedCardText('');
    setMixedUpiRrn('');
    setMixedCardTxnId('');

    if (detail.invoice.payment_details) {
      try {
        const pd = JSON.parse(detail.invoice.payment_details);
        if (mode === 'upi' && pd.upiRrn) setUpiRrn(pd.upiRrn);
        if (mode === 'card' && pd.cardTxnId) setCardTxnId(pd.cardTxnId);
        if (mode === 'mixed') {
          if (typeof pd.cashPaise === 'number') setMixedCashText(String(paiseToRupees(pd.cashPaise)));
          if (typeof pd.upiPaise === 'number') setMixedUpiText(String(paiseToRupees(pd.upiPaise)));
          if (typeof pd.cardPaise === 'number') setMixedCardText(String(paiseToRupees(pd.cardPaise)));
          if (pd.upiRrn) setMixedUpiRrn(pd.upiRrn);
          if (pd.cardTxnId) setMixedCardTxnId(pd.cardTxnId);
        }
      } catch {
        // Ignored
      }
    }

    setNotes(detail.invoice.notes ?? '');
  }, [open, detail]);

  // Recalculate bill summary live
  const billSummary = useMemo(() => {
    if (!detail) return null;
    const shopState = detail.shop.shop_state || 'Bihar';
    const cState = customerState || shopState;
    return calculateBillSummary({
      lines: lines.map((l) => ({
        unitPricePaise: l.unitPricePaise,
        quantity: l.quantity,
        taxPercent: l.taxPercent
      })),
      shopState,
      customerState: cState
    });
  }, [detail, customerState, lines]);

  // Mixed payment calculations
  const mixedCashPaise = mixedCashText.trim() ? rupeesToPaise(Number.parseFloat(mixedCashText) || 0) : 0;
  const mixedUpiPaise = mixedUpiText.trim() ? rupeesToPaise(Number.parseFloat(mixedUpiText) || 0) : 0;
  const mixedCardPaise = mixedCardText.trim() ? rupeesToPaise(Number.parseFloat(mixedCardText) || 0) : 0;
  const mixedTotalPaise = mixedCashPaise + mixedUpiPaise + mixedCardPaise;
  const grandTotalPaise = billSummary?.grandTotalPaise ?? detail?.invoice.grand_total ?? 0;
  const remainingPaise = grandTotalPaise - mixedTotalPaise;

  const handlePriceChange = (lineId: number, raw: string) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== lineId) return l;
        if (raw === '') {
          return { ...l, priceText: '', unitPricePaise: 0 };
        }
        if (!/^\d*(\.\d{0,2})?$/.test(raw)) {
          return l;
        }
        const parsed = Number.parseFloat(raw);
        return {
          ...l,
          priceText: raw,
          unitPricePaise: Number.isFinite(parsed) ? rupeesToPaise(parsed) : 0
        };
      })
    );
  };

  const handleSave = async () => {
    if (!detail || saving) return;
    setErrorMsg(null);

    const cleanName = customerName.trim().toUpperCase();
    if (!cleanName) {
      setErrorMsg('Customer name is required.');
      return;
    }

    const cleanPhone = customerPhone.trim();
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setErrorMsg('Customer mobile number must be 10 digits starting with 6-9.');
      return;
    }

    if (customerPincode.trim() && !/^[1-9]\d{5}$/.test(customerPincode.trim())) {
      setErrorMsg('Pincode must be 6 digits and cannot start with 0.');
      return;
    }

    if (lines.some((l) => l.unitPricePaise <= 0)) {
      setErrorMsg('Every item selling price must be greater than ₹0.');
      return;
    }

    // Payment validation
    let paymentDetailsJson: string | null = null;
    if (paymentMode === 'upi') {
      const cleanRrn = upiRrn.trim();
      if (!cleanRrn) {
        setErrorMsg('UPI RRN / UTR number is required for UPI payment.');
        return;
      }
      paymentDetailsJson = JSON.stringify({ upiRrn: cleanRrn });
    } else if (paymentMode === 'card') {
      const cleanTxn = cardTxnId.trim();
      if (!cleanTxn) {
        setErrorMsg('Card Txn ID or RRN number is required for Card payment.');
        return;
      }
      paymentDetailsJson = JSON.stringify({ cardTxnId: cleanTxn });
    } else if (paymentMode === 'mixed') {
      if (mixedTotalPaise !== grandTotalPaise) {
        setErrorMsg(
          `Mixed payment total (₹${(mixedTotalPaise / 100).toFixed(2)}) must equal invoice grand total (₹${(grandTotalPaise / 100).toFixed(2)}).`
        );
        return;
      }
      if (mixedUpiPaise > 0 && !mixedUpiRrn.trim()) {
        setErrorMsg('UPI RRN / UTR number is required for the UPI portion.');
        return;
      }
      if (mixedCardPaise > 0 && !mixedCardTxnId.trim()) {
        setErrorMsg('Card Txn ID or RRN is required for the Card portion.');
        return;
      }
      paymentDetailsJson = JSON.stringify({
        cashPaise: mixedCashPaise,
        upiPaise: mixedUpiPaise,
        cardPaise: mixedCardPaise,
        upiRrn: mixedUpiRrn.trim() || undefined,
        cardTxnId: mixedCardTxnId.trim() || undefined
      });
    }

    setSaving(true);
    try {
      const updated = await window.api.invoices.update({
        invoiceId: detail.invoice.id,
        customer: {
          name: cleanName,
          phone: cleanPhone,
          village: customerVillage.trim() || undefined,
          district: customerDistrict.trim() || undefined,
          state: customerState.trim() || undefined,
          pincode: customerPincode.trim() || undefined
        },
        lines: lines.map((l) => ({
          id: l.id,
          unitPricePaise: l.unitPricePaise
        })),
        paymentMode,
        paymentDetails: paymentDetailsJson,
        notes: notes.trim()
      });

      showToast(`Invoice ${updated.invoice.invoice_no} updated successfully.`, 'success');
      onSaved(updated);
      onClose();
    } catch (err) {
      setErrorMsg(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (!detail) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Edit Invoice ${detail.invoice.invoice_no}`}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-5">
        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* Section 1: Customer Info */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <User className="h-4 w-4 text-teal-600" />
            <span>Customer Details</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Customer Name *</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value.toUpperCase())}
                placeholder="e.g. AMIT KUMAR"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Mobile Number (10 digits) *</label>
              <input
                type="text"
                maxLength={10}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, ''))}
                placeholder="e.g. 9876543210"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Village / Locality</label>
              <input
                type="text"
                value={customerVillage}
                onChange={(e) => setCustomerVillage(e.target.value)}
                placeholder="e.g. Basopatti"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">District</label>
              <input
                type="text"
                value={customerDistrict}
                onChange={(e) => setCustomerDistrict(e.target.value)}
                placeholder="e.g. Madhubani"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">State</label>
              <select
                value={customerState}
                onChange={(e) => setCustomerState(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Pincode (6 digits)</label>
              <input
                type="text"
                maxLength={6}
                value={customerPincode}
                onChange={(e) => setCustomerPincode(e.target.value.replace(/\D/g, ''))}
                placeholder="e.g. 847225"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Line Items & Prices */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Layers className="h-4 w-4 text-teal-600" />
              <span>Bill Items &amp; Selling Prices</span>
            </div>
            <span className="text-xs text-slate-400">Stock units remain locked to preserve inventory</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Item Description</th>
                  <th className="w-16 px-2 py-2 text-center">Qty</th>
                  <th className="w-20 px-2 py-2 text-center">GST %</th>
                  <th className="w-36 px-2 py-2 text-right">Selling Price (₹)</th>
                  <th className="w-32 px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lines.map((line, idx) => {
                  const summaryLine = billSummary?.lines[idx];
                  return (
                    <tr key={line.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-slate-900">{line.description}</p>
                        {line.imeiOrSerial && (
                          <p className="font-mono text-xs text-slate-500">{line.imeiOrSerial}</p>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-center font-medium text-slate-700">{line.quantity}</td>
                      <td className="px-2 py-2.5 text-center text-xs text-slate-600">{line.taxPercent}%</td>
                      <td className="px-2 py-2.5 text-right">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={line.priceText}
                          onChange={(e) => handlePriceChange(line.id, e.target.value)}
                          className="w-32 rounded-lg border border-slate-300 px-2.5 py-1 text-right font-mono text-sm focus:border-teal-500 focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {summaryLine ? formatInr(summaryLine.lineTotalPaise) : formatInr(line.unitPricePaise * line.quantity)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Live Summary Totals */}
          {billSummary && (
            <div className="mt-4 flex flex-wrap items-baseline justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
              <div className="space-x-4">
                <span>Taxable: <strong>{formatInr(billSummary.subtotalTaxablePaise)}</strong></span>
                {billSummary.isInterState ? (
                  <span>IGST: <strong>{formatInr(billSummary.totalIgstPaise)}</strong></span>
                ) : (
                  <span>CGST+SGST: <strong>{formatInr(billSummary.totalCgstPaise + billSummary.totalSgstPaise)}</strong></span>
                )}
                <span>Round Off: <strong>{formatInr(billSummary.roundOffPaise)}</strong></span>
              </div>
              <div className="text-base font-bold text-teal-700">
                Grand Total: <span className="font-mono">{formatInr(billSummary.grandTotalPaise)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Section 3: Payment Mode & Details */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <IndianRupee className="h-4 w-4 text-teal-600" />
            <span>Payment Method &amp; Reference</span>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {(['cash', 'upi', 'card', 'mixed'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMode(m)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold uppercase transition-colors ${
                  paymentMode === m
                    ? 'border-teal-600 bg-teal-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="mt-3">
            {paymentMode === 'cash' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Cash payment &mdash; no reference number required.
              </div>
            )}

            {paymentMode === 'upi' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  UPI RRN / UTR Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={upiRrn}
                  onChange={(e) => setUpiRrn(e.target.value)}
                  placeholder="e.g. 431289123456 (12-digit UTR/RRN)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-500 focus:outline-none"
                />
              </div>
            )}

            {paymentMode === 'card' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Card Txn ID / RRN <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={cardTxnId}
                  onChange={(e) => setCardTxnId(e.target.value)}
                  placeholder="e.g. TXN987654321 / RRN"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-500 focus:outline-none"
                />
              </div>
            )}

            {paymentMode === 'mixed' && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">Mixed Payment Split</span>
                  <span
                    className={
                      remainingPaise === 0
                        ? 'font-semibold text-emerald-700'
                        : 'font-semibold text-amber-700'
                    }
                  >
                    {remainingPaise === 0
                      ? '✓ Split matches bill total'
                      : remainingPaise > 0
                        ? `Remaining: ₹${(remainingPaise / 100).toFixed(2)}`
                        : `Over by: ₹${(Math.abs(remainingPaise) / 100).toFixed(2)}`}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-xs font-medium text-slate-700">Cash Amount (₹)</label>
                      {remainingPaise > 0 && (
                        <button
                          type="button"
                          onClick={() => setMixedCashText(String((mixedCashPaise + remainingPaise) / 100))}
                          className="text-[10px] text-teal-700 hover:underline"
                        >
                          + Auto Fill
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={mixedCashText}
                      onChange={(e) => setMixedCashText(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm focus:border-teal-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-xs font-medium text-slate-700">UPI Amount (₹)</label>
                      {remainingPaise > 0 && (
                        <button
                          type="button"
                          onClick={() => setMixedUpiText(String((mixedUpiPaise + remainingPaise) / 100))}
                          className="text-[10px] text-teal-700 hover:underline"
                        >
                          + Auto Fill
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={mixedUpiText}
                      onChange={(e) => setMixedUpiText(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm focus:border-teal-500 focus:outline-none"
                    />
                    {mixedUpiPaise > 0 && (
                      <div className="mt-1.5">
                        <input
                          type="text"
                          value={mixedUpiRrn}
                          onChange={(e) => setMixedUpiRrn(e.target.value)}
                          placeholder="UPI RRN / UTR No. *"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs focus:border-teal-500 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-xs font-medium text-slate-700">Card Amount (₹)</label>
                      {remainingPaise > 0 && (
                        <button
                          type="button"
                          onClick={() => setMixedCardText(String((mixedCardPaise + remainingPaise) / 100))}
                          className="text-[10px] text-teal-700 hover:underline"
                        >
                          + Auto Fill
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={mixedCardText}
                      onChange={(e) => setMixedCardText(e.target.value)}
                      placeholder="0.00"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm focus:border-teal-500 focus:outline-none"
                    />
                    {mixedCardPaise > 0 && (
                      <div className="mt-1.5">
                        <input
                          type="text"
                          value={mixedCardTxnId}
                          onChange={(e) => setMixedCardTxnId(e.target.value)}
                          placeholder="Card Txn ID / RRN *"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs focus:border-teal-500 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-3">
            <label className="mb-1 block text-xs font-medium text-slate-700">Bill Notes / Remarks</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Remarks or reference"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-teal-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
