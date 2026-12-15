import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  CalendarClock,
  CreditCard,
  Edit3,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Save,
  ScanLine,
  Split,
  Trash2,
  UserPlus,
  X
} from 'lucide-react';
import { EmiPaymentFields, validateAndBuildEmiDetails } from '../../components/EmiPaymentFields';
import { ProductForm } from '../../components/ProductForm';
import { getErrorMessage } from '../../lib/errors';
import { calculateBillSummary } from '../../lib/gst';
import { formatInr, rupeesToPaise } from '../../lib/money';
import { useBillingStore } from '../../stores/billingStore';
import { useToastStore } from '../../stores/toastStore';
import type {
  CategoryItem,
  InventorySearchItem,
  InvoiceDetail,
  ProductItem,
  SaveProductResult,
  StockItem
} from '../../types/api';
import { CustomerModal } from './CustomerModal';
import { InvoicePreviewModal } from './InvoicePreviewModal';
import { UnitPickerModal } from './UnitPickerModal';

const GST_RATE_OPTIONS = [0, 5, 12, 18, 28];

export function BillingPage() {
  const showToast = useToastStore((s) => s.showToast);

  const {
    customer,
    customerPromptDone,
    lines,
    paymentMode,
    upiRrn,
    cardTxnId,
    mixedCashText,
    mixedUpiText,
    mixedCardText,
    mixedUpiRrn,
    mixedCardTxnId,
    emiProvider,
    emiLoanRef,
    emiDownpaymentText,
    emiDownpaymentMode,
    emiTenureText,
    emiMonthlyText,
    notes,
    setCustomer,
    setCustomerPromptDone,
    addUnitLine,
    addQuantityLine,
    updateLinePriceText,
    updateLineTaxPercent,
    updateLineQuantity,
    removeLine,
    setPaymentMode,
    setUpiRrn,
    setCardTxnId,
    setMixedCashText,
    setMixedUpiText,
    setMixedCardText,
    setMixedUpiRrn,
    setMixedCardTxnId,
    setEmiProvider,
    setEmiLoanRef,
    setEmiDownpaymentText,
    setEmiDownpaymentMode,
    setEmiTenureText,
    setEmiMonthlyText,
    resetEmiFields,
    setNotes,
    clearBill
  } = useBillingStore();

  const [shopState, setShopState] = useState('Bihar');
  const [defaultTaxPercent, setDefaultTaxPercent] = useState(18);
  const [categories, setCategories] = useState<CategoryItem[]>([]);

  // Modals
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [unitPicker, setUnitPicker] = useState<{ product: ProductItem; units: StockItem[] } | null>(null);
  const [issuedInvoice, setIssuedInvoice] = useState<{ detail: InvoiceDetail; autoPrint: boolean } | null>(null);
  const [issuing, setIssuing] = useState(false);

  // Product Search Combobox
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<InventorySearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const comboboxRef = useRef<HTMLDivElement>(null);

  // Load shop settings & categories
  useEffect(() => {
    void Promise.all([window.api.settings.getAll(), window.api.categories.list()]).then(
      ([settings, cats]) => {
        if (settings.shop_state) setShopState(settings.shop_state);
        const tax = Number.parseFloat(settings.default_tax_percent ?? '18');
        if (Number.isFinite(tax)) setDefaultTaxPercent(tax);
        if (
          settings.default_payment_mode === 'cash' ||
          settings.default_payment_mode === 'upi' ||
          settings.default_payment_mode === 'card' ||
          settings.default_payment_mode === 'mixed' ||
          settings.default_payment_mode === 'emi'
        ) {
          setPaymentMode(settings.default_payment_mode);
        }
        setCategories(cats);
      }
    );
  }, [setPaymentMode]);

  // Open customer popup first when entering Billing without a customer
  useEffect(() => {
    if (!customer && !customerPromptDone) {
      setShowCustomerModal(true);
    }
  }, [customer, customerPromptDone]);

  // F2 focuses product search on the bill screen (Section 12)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        setSearchOpen(true);
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  // Close product dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Live debounced inventory search (150ms)
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = window.setTimeout(() => {
      window.api.products
        .search(trimmed)
        .then((rows) => setSearchResults(rows))
        .catch((err) => showToast(getErrorMessage(err), 'error'))
        .finally(() => setSearching(false));
    }, 150);

    return () => window.clearTimeout(timer);
  }, [searchQuery, showToast]);

  const billSummary = useMemo(
    () =>
      calculateBillSummary({
        lines: lines.map((l) => ({
          unitPricePaise: l.unitPricePaise,
          quantity: l.quantity,
          taxPercent: l.taxPercent
        })),
        shopState,
        customerState: customer?.state
      }),
    [lines, shopState, customer?.state]
  );

  const handleSelectSearchItem = async (item: InventorySearchItem) => {
    if (item.stock_count <= 0) {
      showToast('This product is out of stock.', 'error');
      return;
    }

    setSearchOpen(false);
    setSearchQuery('');

    if (item.track_mode === 'quantity') {
      const existingLine = lines.find((l) => l.productId === item.id && l.trackMode === 'quantity');
      if (existingLine && existingLine.quantity >= item.stock_count) {
        showToast(`Only ${item.stock_count} unit(s) available in stock.`, 'error');
        return;
      }
      addQuantityLine(item);
      return;
    }

    // Unit-tracked item (phone or serial-tracked accessory)
    const allUnits = await window.api.stock.listByProduct(item.id);
    const usedIds = new Set(lines.map((l) => l.stockItemId).filter((id): id is number => id !== null));
    const availableUnits = allUnits.filter((u) => u.status === 'in_stock' && !usedIds.has(u.id));

    if (availableUnits.length === 0) {
      showToast('All in-stock units for this product are already on the bill.', 'error');
      return;
    }

    // If user typed/scanned a specific available IMEI or S/N, jump straight to that unit
    if (item.matched_stock_item_id && item.matched_stock_status === 'in_stock') {
      const matched = availableUnits.find((u) => u.id === item.matched_stock_item_id);
      if (matched) {
        addUnitLine(item, matched);
        return;
      }
    }

    if (availableUnits.length === 1) {
      addUnitLine(item, availableUnits[0]);
      return;
    }

    setUnitPicker({ product: item, units: availableUnits });
  };

  const handleProductCreatedFromBill = (result: SaveProductResult) => {
    if (result.product.track_mode === 'unit' && result.stockItem) {
      addUnitLine(result.product, result.stockItem);
    } else if (result.product.track_mode === 'quantity' && result.product.stock_count > 0) {
      addQuantityLine(result.product);
    }
  };

  const handlePriceInputChange = (lineId: string, raw: string) => {
    if (raw === '') {
      updateLinePriceText(lineId, raw, 0);
      return;
    }
    if (!/^\d*(\.\d{0,2})?$/.test(raw)) {
      return;
    }
    const parsed = Number.parseFloat(raw);
    updateLinePriceText(lineId, raw, Number.isFinite(parsed) ? rupeesToPaise(parsed) : null);
  };

  const handleIssueBill = async (withPrint: boolean) => {
    if (issuing) return;
    if (!customer) {
      showToast('Please select or add customer details first.', 'error');
      setShowCustomerModal(true);
      return;
    }
    if (lines.length === 0) {
      showToast('Add at least one item to the bill.', 'error');
      searchInputRef.current?.focus();
      return;
    }
    if (lines.some((l) => l.unitPricePaise <= 0)) {
      showToast('Every item selling price must be greater than ₹0.', 'error');
      return;
    }

    let paymentDetailsJson: string | null = null;
    if (paymentMode === 'upi') {
      const cleanRrn = upiRrn.trim();
      if (!cleanRrn) {
        showToast('UPI RRN / UTR number is required for UPI payment.', 'error');
        return;
      }
      paymentDetailsJson = JSON.stringify({ upiRrn: cleanRrn });
    } else if (paymentMode === 'card') {
      const cleanTxn = cardTxnId.trim();
      if (!cleanTxn) {
        showToast('Card Txn ID or RRN number is required for Card payment.', 'error');
        return;
      }
      paymentDetailsJson = JSON.stringify({ cardTxnId: cleanTxn });
    } else if (paymentMode === 'mixed') {
      const mixedCashPaise = mixedCashText.trim() ? rupeesToPaise(Number.parseFloat(mixedCashText) || 0) : 0;
      const mixedUpiPaise = mixedUpiText.trim() ? rupeesToPaise(Number.parseFloat(mixedUpiText) || 0) : 0;
      const mixedCardPaise = mixedCardText.trim() ? rupeesToPaise(Number.parseFloat(mixedCardText) || 0) : 0;
      const mixedTotalPaise = mixedCashPaise + mixedUpiPaise + mixedCardPaise;

      if (mixedTotalPaise !== billSummary.grandTotalPaise) {
        showToast(
          `Mixed payment total (₹${(mixedTotalPaise / 100).toFixed(2)}) must equal invoice grand total (₹${(billSummary.grandTotalPaise / 100).toFixed(2)}).`,
          'error'
        );
        return;
      }
      if (mixedUpiPaise > 0 && !mixedUpiRrn.trim()) {
        showToast('UPI RRN / UTR number is required for the UPI portion.', 'error');
        return;
      }
      if (mixedCardPaise > 0 && !mixedCardTxnId.trim()) {
        showToast('Card Txn ID or RRN is required for the Card portion.', 'error');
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
        billSummary.grandTotalPaise
      );
      if (!emiCheck.ok) {
        showToast(emiCheck.error, 'error');
        return;
      }
      paymentDetailsJson = emiCheck.json;
    }

    setIssuing(true);
    try {
      const detail = await window.api.invoices.issue({
        customer: {
          name: customer.name,
          phone: customer.phone,
          village: customer.village ?? '',
          district: customer.district ?? '',
          state: customer.state ?? '',
          pincode: customer.pincode ?? ''
        },
        lines: lines.map((l) => ({
          productId: l.productId,
          stockItemId: l.stockItemId,
          unitPricePaise: l.unitPricePaise,
          taxPercent: l.taxPercent,
          quantity: l.quantity
        })),
        paymentMode,
        paymentDetails: paymentDetailsJson,
        notes: notes.trim()
      });

      clearBill();
      setCustomerPromptDone(true);
      setSearchQuery('');
      setSearchResults([]);
      setIssuedInvoice({ detail, autoPrint: withPrint });
      showToast(`Invoice ${detail.invoice.invoice_no} saved successfully.`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    } finally {
      setIssuing(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-900/20">
            <Receipt className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Generate Invoice</h1>
              <span className="rounded-full bg-teal-100/90 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-teal-800 ring-1 ring-teal-600/20">
                POS Billing
              </span>
            </div>
            <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
              <span>Fast Mobile Store Billing</span>
              <span>&bull;</span>
              <span>
                Press <kbd className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 shadow-2xs">F2</kbd> to search products
              </span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold shadow-xs ${
              billSummary.isInterState
                ? 'border border-amber-200 bg-amber-50 text-amber-800'
                : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${billSummary.isInterState ? 'bg-amber-500' : 'bg-emerald-500'}`} />
            {billSummary.isInterState
              ? `Inter-State (IGST) • ${customer?.state || 'Other'}`
              : `Intra-State (CGST & SGST Equal) • ${shopState}`}
          </span>
        </div>
      </div>

      {/* Main 2-panel workspace */}
      <div className="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT PANEL: Customer + Product Search + Bill Lines */}
        <div className="flex flex-col gap-5 lg:col-span-8">
          {/* Customer Card */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm transition-all hover:border-slate-300">
            {customer ? (
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-sm font-bold text-white shadow-sm ring-2 ring-teal-500/10">
                  {customer.name.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-bold tracking-tight text-slate-900">{customer.name}</p>
                    <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                      {customer.phone}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {[customer.village, customer.district, customer.state, customer.pincode]
                      .filter(Boolean)
                      .join(', ') || 'No address entered'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-600">
                  <UserPlus className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-800">No customer selected yet</p>
                  <p className="text-xs text-slate-500">Customer phone number &amp; address required before finalizing bill.</p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowCustomerModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 shadow-2xs transition-colors hover:bg-teal-100/90 active:scale-95"
            >
              {customer ? <Edit3 className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
              <span>{customer ? 'Change Customer' : '+ Add Customer Details'}</span>
            </button>
          </div>

          {/* Product Search Combobox with Pinned "+ Add new product" */}
          <div ref={comboboxRef} className="relative">
            <div className="relative">
              <div className="pointer-events-none absolute top-1/2 left-3.5 flex -translate-y-1/2 items-center text-teal-600">
                <ScanLine className="h-4 w-4" />
              </div>
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Scan IMEI / Barcode or search phone & accessories (F2)..."
                className="w-full rounded-2xl border border-slate-300 bg-white py-3 pr-10 pl-10 text-sm font-medium text-slate-900 shadow-sm transition-all focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                  }}
                  className="absolute top-1/2 right-3 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {searchOpen && (
              <div className="absolute right-0 left-0 z-30 mt-2 max-h-80 overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
                {/* Always pinned first row */}
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setShowAddProductModal(true);
                  }}
                  className="flex w-full items-center gap-2.5 border-b border-slate-200 bg-teal-50/70 px-4 py-3 text-left text-sm font-semibold text-teal-700 hover:bg-teal-100"
                >
                  <Plus className="h-4 w-4" />
                  <span>+ Add new product</span>
                </button>

                {searchQuery.trim().length === 0 ? (
                  <p className="px-4 py-3 text-xs text-slate-500">
                    Type a product name, brand, IMEI, or serial number to search inventory.
                  </p>
                ) : searching ? (
                  <p className="px-4 py-3 text-xs text-slate-500">Searching inventory...</p>
                ) : searchResults.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-slate-500">No matching products found.</p>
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
                            className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left ${outOfStock
                                ? 'cursor-not-allowed bg-slate-50 text-slate-400'
                                : 'hover:bg-slate-50'
                              }`}
                          >
                            <div className="min-w-0">
                              <p className={`truncate text-sm font-medium ${outOfStock ? 'text-slate-400' : 'text-slate-900'}`}>
                                {[item.brand_name, item.name].filter(Boolean).join(' ')}
                              </p>
                              <p className="text-xs text-slate-500">
                                {specs || item.category_name}
                                {item.matched_imei1 ? ` • IMEI: ${item.matched_imei1}` : ''}
                                {item.matched_serial_no ? ` • S/N: ${item.matched_serial_no}` : ''}
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className={`text-sm font-semibold ${outOfStock ? 'text-slate-400' : 'text-slate-900'}`}>
                                {formatInr(item.price)}
                              </p>
                              <p className={`text-xs font-medium ${outOfStock ? 'text-rose-500' : 'text-emerald-700'}`}>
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

          {/* Bill Line Items */}
          <div className="flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            {lines.length === 0 ? (
              <div className="flex h-full min-h-56 flex-col items-center justify-center p-8 text-center">
                <p className="text-sm font-semibold text-slate-800">No items added to this bill yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Search a phone or accessory above, scan an IMEI/barcode, or click <strong>+ Add new product</strong>.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Item / IMEI</th>
                      <th className="w-20 px-3 py-3 text-center">Qty</th>
                      <th className="w-32 px-3 py-3 text-right">Price (incl.)</th>
                      <th className="w-24 px-3 py-3 text-center">GST %</th>
                      <th className="px-3 py-3 text-right">Taxable &amp; GST</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="w-10 px-2 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lines.map((line, index) => {
                      const tax = billSummary.lines[index];
                      return (
                        <tr key={line.lineId} className="align-top hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{line.description}</p>
                            {line.imeiOrSerial && (
                              <p className="mt-0.5 font-mono text-xs text-slate-500">
                                {line.imeiOrSerial}
                              </p>
                            )}
                          </td>

                          <td className="px-3 py-3 text-center">
                            {line.trackMode === 'unit' ? (
                              <span className="inline-block rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                                1
                              </span>
                            ) : (
                              <input
                                type="number"
                                min={1}
                                max={line.maxStock}
                                value={line.quantity}
                                onChange={(e) => {
                                  const qty = Number.parseInt(e.target.value, 10);
                                  if (Number.isFinite(qty)) updateLineQuantity(line.lineId, qty);
                                }}
                                className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center text-sm focus:border-teal-500 focus:outline-none"
                              />
                            )}
                          </td>

                          <td className="px-3 py-3 text-right">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={line.priceText}
                              onChange={(e) => handlePriceInputChange(line.lineId, e.target.value)}
                              className="w-28 rounded-lg border border-slate-300 px-2.5 py-1 text-right font-mono text-sm focus:border-teal-500 focus:outline-none"
                            />
                          </td>

                          <td className="px-3 py-3 text-center">
                            <select
                              value={line.taxPercent}
                              onChange={(e) =>
                                updateLineTaxPercent(line.lineId, Number.parseFloat(e.target.value))
                              }
                              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium focus:border-teal-500 focus:outline-none"
                            >
                              {GST_RATE_OPTIONS.map((r) => (
                                <option key={r} value={r}>
                                  {r}%
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="px-3 py-3 text-right text-xs text-slate-600">
                            <p>Taxable: {formatInr(tax.taxableValuePaise)}</p>
                            {billSummary.isInterState ? (
                              <p className="text-slate-500">IGST: {formatInr(tax.igstPaise)}</p>
                            ) : (
                              <p className="text-slate-500">
                                CGST {formatInr(tax.cgstPaise)} + SGST {formatInr(tax.sgstPaise)}
                              </p>
                            )}
                          </td>

                          <td className="px-4 py-3 text-right font-semibold text-slate-900">
                            {formatInr(tax.lineTotalPaise)}
                          </td>

                          <td className="px-2 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => removeLine(line.lineId)}
                              title="Remove line"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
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
            )}
          </div>
        </div>

        {/* RIGHT PANEL: Live Bill Summary */}
        <div className="flex flex-col gap-4 lg:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Live Bill Summary
            </h2>

            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-600">
                <dt>Taxable Subtotal</dt>
                <dd className="font-mono font-medium text-slate-900">
                  {formatInr(billSummary.subtotalTaxablePaise)}
                </dd>
              </div>

              {billSummary.isInterState ? (
                <div className="flex justify-between text-slate-600">
                  <dt>IGST (Inter-State)</dt>
                  <dd className="font-mono font-medium text-slate-900">
                    {formatInr(billSummary.totalIgstPaise)}
                  </dd>
                </div>
              ) : (
                <>
                  <div className="flex justify-between text-slate-600">
                    <dt className="flex items-center gap-1.5">
                      <span>CGST</span>
                      <span className="text-[10px] font-semibold text-teal-600">(Equal Split)</span>
                    </dt>
                    <dd className="font-mono font-medium text-slate-900">
                      {formatInr(billSummary.totalCgstPaise)}
                    </dd>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <dt className="flex items-center gap-1.5">
                      <span>SGST</span>
                      <span className="text-[10px] font-semibold text-teal-600">(Equal Split)</span>
                    </dt>
                    <dd className="font-mono font-medium text-slate-900">
                      {formatInr(billSummary.totalSgstPaise)}
                    </dd>
                  </div>
                </>
              )}

              <div className="flex justify-between text-slate-600">
                <dt>Round Off</dt>
                <dd className="font-mono font-medium text-slate-900">
                  {billSummary.roundOffPaise > 0
                    ? `+${formatInr(billSummary.roundOffPaise)}`
                    : formatInr(billSummary.roundOffPaise)}
                </dd>
              </div>
            </dl>

            {/* Elevated Grand Total Card */}
            <div className="mt-4 overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-zinc-900 p-4 text-white shadow-lg ring-1 ring-white/10">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-400">
                  Total Amount Payable
                </span>
                <span className="rounded-full bg-teal-500/20 px-2 py-0.5 text-[10px] font-bold text-teal-300 ring-1 ring-teal-500/30">
                  {billSummary.isInterState ? 'IGST Included' : 'CGST & SGST Equal'}
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-mono text-3xl font-extrabold tracking-tight text-white">
                  {formatInr(billSummary.grandTotalPaise)}
                </span>
              </div>
              <p className="mt-2.5 truncate border-t border-white/10 pt-2 text-[11px] font-medium text-slate-300">
                {billSummary.amountInWords}
              </p>
            </div>

            {/* GST Summary by Rate */}
            {billSummary.rateBreakdown.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  GST Summary by Rate
                </p>
                <table className="w-full text-right text-xs">
                  <thead className="text-slate-400">
                    <tr>
                      <th className="py-1 text-left">Rate</th>
                      <th className="py-1">Taxable</th>
                      {billSummary.isInterState ? (
                        <th className="py-1">IGST</th>
                      ) : (
                        <>
                          <th className="py-1">CGST</th>
                          <th className="py-1">SGST</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono text-slate-700">
                    {billSummary.rateBreakdown.map((b) => (
                      <tr key={b.taxPercent}>
                        <td className="py-1.5 text-left font-sans font-medium">{b.taxPercent}%</td>
                        <td className="py-1.5">{formatInr(b.taxableValuePaise)}</td>
                        {billSummary.isInterState ? (
                          <td className="py-1.5">{formatInr(b.igstPaise)}</td>
                        ) : (
                          <>
                            <td className="py-1.5">{formatInr(b.cgstPaise)}</td>
                            <td className="py-1.5">{formatInr(b.sgstPaise)}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Payment Mode & Notes */}
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">Payment Mode</label>
                <div className="grid grid-cols-5 gap-1.5">
                  {[
                    { id: 'cash' as const, label: 'Cash', icon: Banknote },
                    { id: 'upi' as const, label: 'UPI', icon: QrCode },
                    { id: 'card' as const, label: 'Card', icon: CreditCard },
                    { id: 'mixed' as const, label: 'Mixed', icon: Split },
                    { id: 'emi' as const, label: 'EMI', icon: CalendarClock }
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const isSelected = paymentMode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPaymentMode(tab.id)}
                        className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 px-1 text-xs font-semibold uppercase transition-all shadow-2xs ${
                          isSelected
                            ? 'border-teal-600 bg-teal-600 text-white shadow-sm ring-2 ring-teal-600/20'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className={`h-4 w-4 ${isSelected ? 'text-white' : 'text-slate-500'}`} />
                        <span className="text-[11px]">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Payment Mode Details */}
                <div className="mt-2.5">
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

                  {paymentMode === 'mixed' && (() => {
                    const mixedCashPaise = mixedCashText.trim() ? rupeesToPaise(Number.parseFloat(mixedCashText) || 0) : 0;
                    const mixedUpiPaise = mixedUpiText.trim() ? rupeesToPaise(Number.parseFloat(mixedUpiText) || 0) : 0;
                    const mixedCardPaise = mixedCardText.trim() ? rupeesToPaise(Number.parseFloat(mixedCardText) || 0) : 0;
                    const mixedTotalPaise = mixedCashPaise + mixedUpiPaise + mixedCardPaise;
                    const remainingPaise = billSummary.grandTotalPaise - mixedTotalPaise;

                    return (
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
                              ? '✓ Matches total'
                              : remainingPaise > 0
                                ? `Remaining: ₹${(remainingPaise / 100).toFixed(2)}`
                                : `Over: ₹${(Math.abs(remainingPaise) / 100).toFixed(2)}`}
                          </span>
                        </div>

                        <div className="space-y-2">
                          <div>
                            <div className="mb-0.5 flex items-center justify-between">
                              <label className="text-[11px] font-medium text-slate-700">Cash Amount (₹)</label>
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
                            <div className="mb-0.5 flex items-center justify-between">
                              <label className="text-[11px] font-medium text-slate-700">UPI Amount (₹)</label>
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
                              <div className="mt-1">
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
                            <div className="mb-0.5 flex items-center justify-between">
                              <label className="text-[11px] font-medium text-slate-700">Card Amount (₹)</label>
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
                              <div className="mt-1">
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
                    );
                  })()}

                  {paymentMode === 'emi' && (
                    <EmiPaymentFields
                      grandTotalPaise={billSummary.grandTotalPaise}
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
                      onReset={resetEmiFields}
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Bill Notes (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional reference or remarks"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-5 py-3.5 shadow-sm">
        <button
          type="button"
          onClick={() => {
            clearBill();
            showToast('Bill cleared', 'info');
          }}
          className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50/50 hover:text-rose-700 active:scale-95"
        >
          Clear Current Bill
        </button>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={issuing}
            onClick={() => void handleIssueBill(false)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 shadow-2xs transition-all hover:bg-slate-50 active:scale-95 disabled:opacity-50"
          >
            <Save className="h-4 w-4 text-slate-500" />
            <span>{issuing ? 'Saving...' : 'Save Bill'}</span>
            <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">F8</kbd>
          </button>

          <button
            type="button"
            disabled={issuing}
            onClick={() => void handleIssueBill(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 via-teal-500 to-emerald-600 px-6 py-2.5 text-xs font-bold text-white shadow-md shadow-teal-700/20 transition-all hover:brightness-105 active:scale-95 disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            <span>{issuing ? 'Processing...' : 'Save & Print Invoice'}</span>
          </button>
        </div>
      </div>

      {/* Modals */}
      <CustomerModal
        open={showCustomerModal}
        initialCustomer={customer}
        defaultState={shopState}
        onClose={() => {
          setCustomerPromptDone(true);
          setShowCustomerModal(false);
        }}
        onConfirm={(savedCustomer) => setCustomer(savedCustomer)}
      />

      {categories.length > 0 && (
        <ProductForm
          open={showAddProductModal}
          onClose={() => setShowAddProductModal(false)}
          onSaved={handleProductCreatedFromBill}
          categories={categories}
          onCategoryCreated={(newCat) => {
            setCategories((prev) => (prev.some((c) => c.id === newCat.id) ? prev : [...prev, newCat]));
          }}
          lockCategoryAndBrand={false}
          defaultTaxPercent={defaultTaxPercent}
        />
      )}

      <UnitPickerModal
        open={Boolean(unitPicker)}
        product={unitPicker?.product ?? null}
        units={unitPicker?.units ?? []}
        onClose={() => setUnitPicker(null)}
        onSelectUnit={(unit) => {
          if (unitPicker) {
            addUnitLine(unitPicker.product, unit);
          }
        }}
      />

      <InvoicePreviewModal
        open={Boolean(issuedInvoice)}
        detail={issuedInvoice?.detail ?? null}
        autoPrintOnOpen={issuedInvoice?.autoPrint ?? false}
        onClose={() => setIssuedInvoice(null)}
        onNewBill={() => {
          setIssuedInvoice(null);
          clearBill();
        }}
      />
    </div>
  );
}
