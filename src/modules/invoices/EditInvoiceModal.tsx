import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  CalendarClock,
  CreditCard,
  IndianRupee,
  Layers,
  QrCode,
  Save,
  Search,
  Split,
  Trash2,
  User,
  X
} from 'lucide-react';
import { EmiPaymentFields, validateAndBuildEmiDetails } from '../../components/EmiPaymentFields';
import { Modal } from '../../components/Modal';
import { UnitPickerModal } from '../billing/UnitPickerModal';
import { getErrorMessage } from '../../lib/errors';
import { calculateBillSummary } from '../../lib/gst';
import { INDIAN_STATES } from '../../lib/indianStates';
import { formatInr, paiseToRupees, rupeesToPaise } from '../../lib/money';
import type { DownpaymentMode } from '../../stores/billingStore';
import { useToastStore } from '../../stores/toastStore';
import type {
  InventorySearchItem,
  InvoiceDetail,
  ProductItem,
  StockItem
} from '../../types/api';

const GST_RATE_OPTIONS = [0, 5, 12, 18, 28];

interface EditInvoiceModalProps {
  open: boolean;
  detail: InvoiceDetail | null;
  onClose: () => void;
  onSaved: (updated: InvoiceDetail) => void;
}

interface EditableLine {
  id?: number;
  productId: number;
  stockItemId: number | null;
  trackMode: 'unit' | 'quantity';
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

  // Editable lines
  const [lines, setLines] = useState<EditableLine[]>([]);

  // Product Search state for adding new items
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<InventorySearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [unitPicker, setUnitPicker] = useState<{ product: ProductItem; units: StockItem[] } | null>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Payment state
  const [paymentMode, setPaymentMode] = useState<'cash' | 'upi' | 'card' | 'mixed' | 'emi'>('cash');
  const [upiRrn, setUpiRrn] = useState('');
  const [cardTxnId, setCardTxnId] = useState('');
  const [mixedCashText, setMixedCashText] = useState('');
  const [mixedUpiText, setMixedUpiText] = useState('');
  const [mixedCardText, setMixedCardText] = useState('');
  const [mixedUpiRrn, setMixedUpiRrn] = useState('');
  const [mixedCardTxnId, setMixedCardTxnId] = useState('');
  const [emiProvider, setEmiProvider] = useState('');
  const [emiLoanRef, setEmiLoanRef] = useState('');
  const [emiDownpaymentText, setEmiDownpaymentText] = useState('');
  const [emiDownpaymentMode, setEmiDownpaymentMode] = useState<DownpaymentMode>('cash');
  const [emiTenureText, setEmiTenureText] = useState('');
  const [emiMonthlyText, setEmiMonthlyText] = useState('');

  // Notes
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Initialize on open
  useEffect(() => {
    if (!open || !detail) return;
    setErrorMsg(null);
    setSearchQuery('');
    setSearchResults([]);
    setSearchOpen(false);

    // Customer
    setCustomerName((detail.invoice.customer_name ?? '').toUpperCase());
    setCustomerPhone(detail.invoice.customer_phone ?? '');
    setCustomerState(detail.invoice.customer_state ?? detail.shop.shop_state ?? 'Bihar');
    setCustomerPincode('');
    setCustomerVillage('');
    setCustomerDistrict('');

    // Try parsing address parts if present
    if (detail.invoice.customer_address) {
      const pinMatch = /PIN Code\s*(\d{6})/i.exec(detail.invoice.customer_address);
      if (pinMatch) setCustomerPincode(pinMatch[1]);

      const rawLines = detail.invoice.customer_address
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      if (rawLines.length > 1) {
        // Last line is typically District, State (...), PIN Code ..., India
        const lastLine = rawLines[rawLines.length - 1];
        const vLines = rawLines.slice(0, rawLines.length - 1);
        setCustomerVillage(vLines.join('\n'));
        const commaParts = lastLine.split(',').map((p) => p.trim());
        if (commaParts.length >= 1) setCustomerDistrict(commaParts[0]);
      } else if (rawLines.length === 1) {
        // Legacy single-line comma-separated
        const parts = rawLines[0].split(',').map((p) => p.trim());
        if (parts.length >= 1) setCustomerVillage(parts[0]);
        if (parts.length >= 2) setCustomerDistrict(parts[1]);
      }
    }

    // Lines
    setLines(
      detail.items.map((it) => ({
        id: it.id,
        productId: it.product_id,
        stockItemId: it.stock_item_id,
        trackMode: it.stock_item_id !== null ? 'unit' : 'quantity',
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
    setEmiProvider('');
    setEmiLoanRef('');
    setEmiDownpaymentText('');
    setEmiDownpaymentMode('cash');
    setEmiTenureText('');
    setEmiMonthlyText('');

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
        if (mode === 'emi') {
          if (pd.provider) setEmiProvider(String(pd.provider));
          if (pd.loanRef) setEmiLoanRef(String(pd.loanRef));
          if (typeof pd.downpaymentPaise === 'number') {
            setEmiDownpaymentText(String(paiseToRupees(pd.downpaymentPaise)));
          }
          if (pd.downpaymentMode === 'cash' || pd.downpaymentMode === 'upi' || pd.downpaymentMode === 'card') {
            setEmiDownpaymentMode(pd.downpaymentMode);
          }
          if (typeof pd.tenureMonths === 'number') setEmiTenureText(String(pd.tenureMonths));
          if (typeof pd.emiAmountPaise === 'number') setEmiMonthlyText(String(paiseToRupees(pd.emiAmountPaise)));
        }
      } catch {
        // Ignored
      }
    }

    setNotes(detail.invoice.notes ?? '');
  }, [open, detail]);

  // Debounced product search
  useEffect(() => {
    if (!open) return;
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await window.api.products.search(q);
        setSearchResults(res);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [searchQuery, open]);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, []);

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

  // Adding selected product
  const handleSelectSearchItem = async (item: InventorySearchItem) => {
    if (item.stock_count <= 0) {
      showToast('This product is out of stock.', 'error');
      return;
    }

    setSearchOpen(false);
    setSearchQuery('');

    if (item.track_mode === 'unit') {
      if (item.matched_stock_item_id && item.matched_stock_status === 'in_stock') {
        // Direct IMEI match
        if (lines.some((l) => l.stockItemId === item.matched_stock_item_id)) {
          showToast('This unit is already added to the bill.', 'info');
          return;
        }
        const desc = [item.brand_name, item.name, item.colour, [item.ram, item.storage].filter(Boolean).join('/')]
          .filter(Boolean)
          .join(' ');
        const imeiOrSerial = item.matched_imei1 ?? item.matched_serial_no ?? null;

        setLines((prev) => [
          ...prev,
          {
            productId: item.id,
            stockItemId: item.matched_stock_item_id,
            trackMode: 'unit',
            description: desc,
            imeiOrSerial,
            quantity: 1,
            taxPercent: item.tax_percent,
            unitPricePaise: item.price,
            priceText: String(paiseToRupees(item.price))
          }
        ]);
        return;
      }

      // Pick unit
      try {
        const units = await window.api.stock.listByProduct(item.id);
        const available = units.filter(
          (u) => u.status === 'in_stock' && !lines.some((l) => l.stockItemId === u.id)
        );
        if (available.length === 0) {
          showToast('No in-stock units available for this item.', 'error');
          return;
        }
        if (available.length === 1) {
          const u = available[0];
          const desc = [item.brand_name, item.name, item.colour, [item.ram, item.storage].filter(Boolean).join('/')]
            .filter(Boolean)
            .join(' ');
          const imeiOrSerial = u.imei1 ? (u.imei2 ? `${u.imei1} / ${u.imei2}` : u.imei1) : u.serial_no;

          setLines((prev) => [
            ...prev,
            {
              productId: item.id,
              stockItemId: u.id,
              trackMode: 'unit',
              description: desc,
              imeiOrSerial,
              quantity: 1,
              taxPercent: item.tax_percent,
              unitPricePaise: item.price,
              priceText: String(paiseToRupees(item.price))
            }
          ]);
        } else {
          setUnitPicker({ product: item, units: available });
        }
      } catch (err) {
        showToast(getErrorMessage(err), 'error');
      }
    } else {
      // Quantity-tracked product
      const existingIdx = lines.findIndex((l) => l.productId === item.id && l.trackMode === 'quantity');
      if (existingIdx >= 0) {
        if (lines[existingIdx].quantity >= item.stock_count) {
          showToast(`Only ${item.stock_count} unit(s) available in stock.`, 'error');
          return;
        }
        setLines((prev) =>
          prev.map((l, i) => (i === existingIdx ? { ...l, quantity: l.quantity + 1 } : l))
        );
      } else {
        const desc = [item.brand_name, item.name, item.colour].filter(Boolean).join(' ');
        setLines((prev) => [
          ...prev,
          {
            productId: item.id,
            stockItemId: null,
            trackMode: 'quantity',
            description: desc,
            imeiOrSerial: null,
            quantity: 1,
            taxPercent: item.tax_percent,
            unitPricePaise: item.price,
            priceText: String(paiseToRupees(item.price))
          }
        ]);
      }
    }
  };

  const handlePriceChange = (index: number, raw: string) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== index) return l;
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

  const handleQuantityChange = (index: number, rawQty: number) => {
    const qty = Math.max(1, rawQty);
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, quantity: qty } : l)));
  };

  const handleTaxChange = (index: number, taxPercent: number) => {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, taxPercent } : l)));
  };

  const handleRemoveLine = (index: number) => {
    if (lines.length <= 1) {
      showToast('An invoice must have at least one item.', 'error');
      return;
    }
    const removed = lines[index];
    setLines((prev) => prev.filter((_, i) => i !== index));
    showToast(`Removed "${removed.description}" from bill`, 'info');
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

    if (lines.length === 0) {
      setErrorMsg('An invoice must have at least one item.');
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
    } else if (paymentMode === 'emi') {
      const emiCheck = validateAndBuildEmiDetails(
        {
          provider: emiProvider,
          loanRef: emiLoanRef,
          downpaymentText: emiDownpaymentText,
          downpaymentMode: emiDownpaymentMode,
          tenureText: emiTenureText,
          monthlyText: emiMonthlyText
        },
        grandTotalPaise
      );
      if (!emiCheck.ok) {
        setErrorMsg(emiCheck.error);
        return;
      }
      paymentDetailsJson = emiCheck.json;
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
          productId: l.productId,
          stockItemId: l.stockItemId,
          description: l.description,
          imeiOrSerial: l.imeiOrSerial,
          quantity: l.quantity,
          unitPricePaise: l.unitPricePaise,
          taxPercent: l.taxPercent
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
    <>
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
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700">Village / Locality</label>
                  <span className="text-[11px] text-slate-400">Shift+Enter or Enter for new line</span>
                </div>
                <textarea
                  rows={2}
                  value={customerVillage}
                  onChange={(e) => setCustomerVillage(e.target.value)}
                  placeholder="e.g. KUNDAL MADHIYA&#10;HARLAKHI"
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

          {/* Section 2: Bill Items (Add, Edit, Remove) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Layers className="h-4 w-4 text-teal-600" />
                <span>Bill Items &amp; Products</span>
              </div>
              <span className="text-xs text-slate-400">
                Add, remove, or modify items &mdash; inventory updates automatically
              </span>
            </div>

            {/* Product Search Bar to Add New Items */}
            <div ref={searchContainerRef} className="relative mb-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Search and add product, IMEI or S/N to this bill..."
                  className="w-full rounded-xl border border-slate-300 py-2 pr-9 pl-9 text-xs text-slate-900 focus:border-teal-500 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchResults([]);
                    }}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {searchOpen && (
                <div className="absolute right-0 left-0 z-30 mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
                  {searching ? (
                    <div className="p-3 text-center text-xs text-slate-500">Searching inventory...</div>
                  ) : searchResults.length === 0 ? (
                    <div className="p-3 text-center text-xs text-slate-400">
                      {searchQuery.trim() ? 'No products or IMEIs matched.' : 'Type to search products'}
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {searchResults.map((item, idx) => {
                        const outOfStock = item.stock_count <= 0;
                        const specs = [item.colour, item.ram, item.storage].filter(Boolean).join(' • ');
                        return (
                          <li key={`${item.id}-${item.matched_stock_item_id ?? idx}`}>
                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={() => void handleSelectSearchItem(item)}
                              className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                                outOfStock
                                  ? 'cursor-not-allowed bg-slate-50 text-slate-400'
                                  : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className={`truncate text-xs font-semibold ${outOfStock ? 'text-slate-400' : 'text-slate-900'}`}>
                                  {[item.brand_name, item.name].filter(Boolean).join(' ')}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {specs || item.category_name}
                                  {item.matched_imei1 ? ` • IMEI: ${item.matched_imei1}` : ''}
                                  {item.matched_serial_no ? ` • S/N: ${item.matched_serial_no}` : ''}
                                </p>
                              </div>
                              <div className="shrink-0 text-right">
                                <p className={`text-xs font-semibold ${outOfStock ? 'text-slate-400' : 'text-slate-900'}`}>
                                  {formatInr(item.price)}
                                </p>
                                <p className={`text-[11px] font-medium ${outOfStock ? 'text-rose-500' : 'text-emerald-700'}`}>
                                  {outOfStock ? 'Out of stock' : `${item.stock_count} in stock`}
                                </p>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Items Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Item Description / IMEI</th>
                    <th className="w-20 px-2 py-2 text-center">Qty</th>
                    <th className="w-24 px-2 py-2 text-center">GST %</th>
                    <th className="w-32 px-2 py-2 text-right">Selling Price (₹)</th>
                    <th className="w-28 px-3 py-2 text-right">Total</th>
                    <th className="w-10 px-2 py-2 text-center" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((line, idx) => {
                    const summaryLine = billSummary?.lines[idx];
                    return (
                      <tr key={`${line.productId}-${line.stockItemId ?? idx}`} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2.5">
                          <p className="font-medium text-slate-900">{line.description}</p>
                          {line.imeiOrSerial && (
                            <p className="font-mono text-xs text-slate-500">{line.imeiOrSerial}</p>
                          )}
                        </td>

                        <td className="px-2 py-2.5 text-center">
                          {line.trackMode === 'unit' ? (
                            <span className="inline-block rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                              1
                            </span>
                          ) : (
                            <input
                              type="number"
                              min={1}
                              value={line.quantity}
                              onChange={(e) => handleQuantityChange(idx, Number.parseInt(e.target.value, 10) || 1)}
                              className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center text-xs focus:border-teal-500 focus:outline-none"
                            />
                          )}
                        </td>

                        <td className="px-2 py-2.5 text-center">
                          <select
                            value={line.taxPercent}
                            onChange={(e) => handleTaxChange(idx, Number.parseFloat(e.target.value))}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium focus:border-teal-500 focus:outline-none"
                          >
                            {GST_RATE_OPTIONS.map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="px-2 py-2.5 text-right">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={line.priceText}
                            onChange={(e) => handlePriceChange(idx, e.target.value)}
                            className="w-28 rounded-lg border border-slate-300 px-2.5 py-1 text-right font-mono text-xs focus:border-teal-500 focus:outline-none"
                          />
                        </td>

                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                          {summaryLine
                            ? formatInr(summaryLine.lineTotalPaise)
                            : formatInr(line.unitPricePaise * line.quantity)}
                        </td>

                        <td className="px-2 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveLine(idx)}
                            title="Remove item from bill"
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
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
                <div className="flex flex-wrap items-center gap-4">
                  <span>
                    Taxable: <strong>{formatInr(billSummary.subtotalTaxablePaise)}</strong>
                  </span>
                  {billSummary.isInterState ? (
                    <span>
                      IGST: <strong>{formatInr(billSummary.totalIgstPaise)}</strong>
                    </span>
                  ) : (
                    <span>
                      CGST &amp; SGST (Equal):{' '}
                      <strong>{formatInr(billSummary.totalCgstPaise)} each</strong>
                    </span>
                  )}
                  <span>
                    Round Off:{' '}
                    <strong>
                      {billSummary.roundOffPaise > 0
                        ? `+${formatInr(billSummary.roundOffPaise)}`
                        : formatInr(billSummary.roundOffPaise)}
                    </strong>
                  </span>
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

            <div className="grid grid-cols-5 gap-2">
              {[
                { id: 'cash' as const, label: 'Cash', icon: Banknote },
                { id: 'upi' as const, label: 'UPI', icon: QrCode },
                { id: 'card' as const, label: 'Card', icon: CreditCard },
                { id: 'mixed' as const, label: 'Mixed', icon: Split },
                { id: 'emi' as const, label: 'EMI', icon: CalendarClock }
              ].map((m) => {
                const Icon = m.icon;
                const isSelected = paymentMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMode(m.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold uppercase transition-all shadow-2xs ${
                      isSelected
                        ? 'border-teal-600 bg-teal-600 text-white shadow-sm ring-2 ring-teal-600/20'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${isSelected ? 'text-white' : 'text-slate-500'}`} />
                    <span>{m.label}</span>
                  </button>
                );
              })}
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

              {paymentMode === 'emi' && (
                <EmiPaymentFields
                  grandTotalPaise={grandTotalPaise}
                  provider={emiProvider}
                  loanRef={emiLoanRef}
                  downpaymentText={emiDownpaymentText}
                  downpaymentMode={emiDownpaymentMode}
                  tenureText={emiTenureText}
                  monthlyText={emiMonthlyText}
                  onProviderChange={setEmiProvider}
                  onLoanRefChange={setEmiLoanRef}
                  onDownpaymentTextChange={setEmiDownpaymentText}
                  onDownpaymentModeChange={setEmiDownpaymentMode}
                  onTenureTextChange={setEmiTenureText}
                  onMonthlyTextChange={setEmiMonthlyText}
                  onReset={() => {
                    setEmiProvider('');
                    setEmiLoanRef('');
                    setEmiDownpaymentText('');
                    setEmiDownpaymentMode('cash');
                    setEmiTenureText('');
                    setEmiMonthlyText('');
                  }}
                />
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

      <UnitPickerModal
        open={Boolean(unitPicker)}
        product={unitPicker?.product ?? null}
        units={unitPicker?.units ?? []}
        onClose={() => setUnitPicker(null)}
        onSelectUnit={(unit) => {
          if (!unitPicker) return;
          const p = unitPicker.product;
          const desc = [p.brand_name, p.name, p.colour, [p.ram, p.storage].filter(Boolean).join('/')]
            .filter(Boolean)
            .join(' ');
          const imeiOrSerial = unit.imei1
            ? unit.imei2
              ? `${unit.imei1} / ${unit.imei2}`
              : unit.imei1
            : unit.serial_no;

          setLines((prev) => [
            ...prev,
            {
              productId: p.id,
              stockItemId: unit.id,
              trackMode: 'unit',
              description: desc,
              imeiOrSerial,
              quantity: 1,
              taxPercent: p.tax_percent,
              unitPricePaise: p.price,
              priceText: String(paiseToRupees(p.price))
            }
          ]);
          setUnitPicker(null);
        }}
      />
    </>
  );
}
