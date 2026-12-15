import { create } from 'zustand';
import { paiseToRupees } from '../lib/money';
import type { CustomerItem, ProductItem, StockItem } from '../types/api';

export interface BillLineItem {
  lineId: string;
  productId: number;
  stockItemId: number | null;
  trackMode: 'unit' | 'quantity';
  description: string;
  imeiOrSerial: string | null;
  unitPricePaise: number;
  priceText: string; // Controlled input string for smooth typing
  taxPercent: number;
  quantity: number;
  maxStock: number;
}

export type PaymentMode = 'cash' | 'upi' | 'card' | 'mixed' | 'emi';
export type DownpaymentMode = 'cash' | 'upi' | 'card';

interface BillingState {
  customer: CustomerItem | null;
  customerPromptDone: boolean;
  lines: BillLineItem[];
  paymentMode: PaymentMode;
  upiRrn: string;
  cardTxnId: string;
  mixedCashText: string;
  mixedUpiText: string;
  mixedCardText: string;
  mixedUpiRrn: string;
  mixedCardTxnId: string;
  emiProvider: string;
  emiLoanRef: string;
  emiDownpaymentText: string;
  emiDownpaymentMode: DownpaymentMode;
  emiTenureText: string;
  emiMonthlyText: string;
  notes: string;
  setCustomer: (customer: CustomerItem | null) => void;
  setCustomerPromptDone: (done: boolean) => void;
  addUnitLine: (product: ProductItem, stockItem: StockItem) => void;
  addQuantityLine: (product: ProductItem) => void;
  updateLinePriceText: (lineId: string, text: string, unitPricePaise: number | null) => void;
  updateLineTaxPercent: (lineId: string, taxPercent: number) => void;
  updateLineQuantity: (lineId: string, quantity: number) => void;
  removeLine: (lineId: string) => void;
  setPaymentMode: (mode: PaymentMode) => void;
  setUpiRrn: (upiRrn: string) => void;
  setCardTxnId: (cardTxnId: string) => void;
  setMixedCashText: (text: string) => void;
  setMixedUpiText: (text: string) => void;
  setMixedCardText: (text: string) => void;
  setMixedUpiRrn: (rrn: string) => void;
  setMixedCardTxnId: (txn: string) => void;
  setEmiProvider: (provider: string) => void;
  setEmiLoanRef: (loanRef: string) => void;
  setEmiDownpaymentText: (text: string) => void;
  setEmiDownpaymentMode: (mode: DownpaymentMode) => void;
  setEmiTenureText: (text: string) => void;
  setEmiMonthlyText: (text: string) => void;
  resetEmiFields: () => void;
  setNotes: (notes: string) => void;
  clearBill: () => void;
}

let lineSeq = 1;

export function buildProductDescription(product: ProductItem): string {
  const specs = [product.ram, product.storage].filter(Boolean).join('/');
  return [product.brand_name, product.name, product.colour, specs].filter(Boolean).join(' ');
}

export const useBillingStore = create<BillingState>((set) => ({
  customer: null,
  customerPromptDone: false,
  lines: [],
  paymentMode: 'cash',
  upiRrn: '',
  cardTxnId: '',
  mixedCashText: '',
  mixedUpiText: '',
  mixedCardText: '',
  mixedUpiRrn: '',
  mixedCardTxnId: '',
  emiProvider: '',
  emiLoanRef: '',
  emiDownpaymentText: '',
  emiDownpaymentMode: 'cash',
  emiTenureText: '',
  emiMonthlyText: '',
  notes: '',

  setCustomer: (customer) => set({ customer, customerPromptDone: true }),
  setCustomerPromptDone: (done) => set({ customerPromptDone: done }),

  addUnitLine: (product, stockItem) =>
    set((state) => {
      if (state.lines.some((l) => l.stockItemId === stockItem.id)) {
        return state;
      }
      const line: BillLineItem = {
        lineId: `line-${lineSeq++}`,
        productId: product.id,
        stockItemId: stockItem.id,
        trackMode: 'unit',
        description: buildProductDescription(product),
        imeiOrSerial: stockItem.imei1 ?? stockItem.serial_no ?? null,
        unitPricePaise: product.price,
        priceText: String(paiseToRupees(product.price)),
        taxPercent: product.tax_percent,
        quantity: 1,
        maxStock: 1
      };
      return { lines: [...state.lines, line] };
    }),

  addQuantityLine: (product) =>
    set((state) => {
      const existing = state.lines.find((l) => l.productId === product.id && l.trackMode === 'quantity');
      if (existing) {
        const nextQty = Math.min(existing.quantity + 1, product.stock_count);
        return {
          lines: state.lines.map((l) =>
            l.lineId === existing.lineId ? { ...l, quantity: nextQty, maxStock: product.stock_count } : l
          )
        };
      }

      const line: BillLineItem = {
        lineId: `line-${lineSeq++}`,
        productId: product.id,
        stockItemId: null,
        trackMode: 'quantity',
        description: buildProductDescription(product),
        imeiOrSerial: null,
        unitPricePaise: product.price,
        priceText: String(paiseToRupees(product.price)),
        taxPercent: product.tax_percent,
        quantity: 1,
        maxStock: product.stock_count
      };
      return { lines: [...state.lines, line] };
    }),

  updateLinePriceText: (lineId, text, unitPricePaise) =>
    set((state) => ({
      lines: state.lines.map((l) =>
        l.lineId === lineId
          ? {
              ...l,
              priceText: text,
              unitPricePaise: unitPricePaise !== null ? unitPricePaise : l.unitPricePaise
            }
          : l
      )
    })),

  updateLineTaxPercent: (lineId, taxPercent) =>
    set((state) => ({
      lines: state.lines.map((l) => (l.lineId === lineId ? { ...l, taxPercent } : l))
    })),

  updateLineQuantity: (lineId, quantity) =>
    set((state) => ({
      lines: state.lines.map((l) => {
        if (l.lineId !== lineId || l.trackMode !== 'quantity') return l;
        const clamped = Math.max(1, Math.min(quantity, l.maxStock));
        return { ...l, quantity: clamped };
      })
    })),

  removeLine: (lineId) =>
    set((state) => ({
      lines: state.lines.filter((l) => l.lineId !== lineId)
    })),

  setPaymentMode: (paymentMode) => set({ paymentMode }),
  setUpiRrn: (upiRrn) => set({ upiRrn }),
  setCardTxnId: (cardTxnId) => set({ cardTxnId }),
  setMixedCashText: (mixedCashText) => set({ mixedCashText }),
  setMixedUpiText: (mixedUpiText) => set({ mixedUpiText }),
  setMixedCardText: (mixedCardText) => set({ mixedCardText }),
  setMixedUpiRrn: (mixedUpiRrn) => set({ mixedUpiRrn }),
  setMixedCardTxnId: (mixedCardTxnId) => set({ mixedCardTxnId }),
  setEmiProvider: (emiProvider) => set({ emiProvider }),
  setEmiLoanRef: (emiLoanRef) => set({ emiLoanRef }),
  setEmiDownpaymentText: (emiDownpaymentText) => set({ emiDownpaymentText }),
  setEmiDownpaymentMode: (emiDownpaymentMode) => set({ emiDownpaymentMode }),
  setEmiTenureText: (emiTenureText) => set({ emiTenureText }),
  setEmiMonthlyText: (emiMonthlyText) => set({ emiMonthlyText }),
  resetEmiFields: () =>
    set({
      emiProvider: '',
      emiLoanRef: '',
      emiDownpaymentText: '',
      emiDownpaymentMode: 'cash',
      emiTenureText: '',
      emiMonthlyText: ''
    }),
  setNotes: (notes) => set({ notes }),

  clearBill: () =>
    set({
      customer: null,
      customerPromptDone: false,
      lines: [],
      upiRrn: '',
      cardTxnId: '',
      mixedCashText: '',
      mixedUpiText: '',
      mixedCardText: '',
      mixedUpiRrn: '',
      mixedCardTxnId: '',
      emiProvider: '',
      emiLoanRef: '',
      emiDownpaymentText: '',
      emiDownpaymentMode: 'cash',
      emiTenureText: '',
      emiMonthlyText: '',
      notes: ''
    })
}));

