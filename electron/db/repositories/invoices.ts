import { getDb } from '../connection';
import { calculateBillSummary, type BillSummaryResult } from '../../lib/gst';
import { getAllSettings } from './settings';

export interface InvoiceSummaryRecord {
  id: number;
  invoice_no: string;
  invoice_date: string;
  customer_name: string | null;
  customer_phone: string | null;
  grand_total: number;
  payment_mode: string;
  status: 'active' | 'cancelled';
}

export interface InvoiceRecord {
  id: number;
  invoice_no: string;
  customer_id: number;
  customer_name: string | null;
  customer_phone: string | null;
  customer_address: string | null;
  customer_state: string | null;
  shop_gstin: string | null;
  invoice_date: string;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  discount: number;
  round_off: number;
  grand_total: number;
  payment_mode: 'cash' | 'upi' | 'card' | 'mixed';
  notes: string | null;
  status: 'active' | 'cancelled';
  cancelled_reason: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface InvoiceItemRecord {
  id: number;
  invoice_id: number;
  product_id: number;
  stock_item_id: number | null;
  description: string;
  imei_or_serial: string | null;
  quantity: number;
  unit_price: number;
  tax_percent: number;
  taxable_value: number;
  tax_amount: number;
  line_total: number;
}

export interface InvoiceShopSnapshot {
  shop_name: string;
  shop_address: string;
  shop_phone: string;
  shop_state: string;
  gstin: string;
  terms_text: string;
  bill_footer_note: string;
}

export interface InvoiceDetail {
  invoice: InvoiceRecord;
  items: InvoiceItemRecord[];
  summary: BillSummaryResult;
  shop: InvoiceShopSnapshot;
}

export function listRecentInvoices(limit = 50): InvoiceSummaryRecord[] {
  const db = getDb();
  return db
    .prepare(
      `
      SELECT id, invoice_no, invoice_date, customer_name, customer_phone, grand_total, payment_mode, status
      FROM invoices
      ORDER BY id DESC
      LIMIT ?
      `
    )
    .all(limit) as InvoiceSummaryRecord[];
}

export function getInvoiceById(invoiceId: number): InvoiceDetail | null {
  const db = getDb();
  const invoice = db
    .prepare('SELECT * FROM invoices WHERE id = ?')
    .get(invoiceId) as InvoiceRecord | undefined;

  if (!invoice) {
    return null;
  }

  const items = db
    .prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC')
    .all(invoiceId) as InvoiceItemRecord[];

  const settings = getAllSettings();
  const shopState = settings.shop_state?.trim() || 'Bihar';

  // Preserve the exact intra/inter-state split active when the invoice was saved
  const forceInterState =
    invoice.igst > 0
      ? true
      : invoice.cgst > 0 || invoice.sgst > 0
        ? false
        : undefined;

  const summary = calculateBillSummary({
    lines: items.map((item) => ({
      unitPricePaise: item.unit_price,
      quantity: item.quantity,
      taxPercent: item.tax_percent
    })),
    shopState,
    customerState: invoice.customer_state,
    forceInterState
  });

  return {
    invoice,
    items,
    summary,
    shop: {
      shop_name: settings.shop_name?.trim() || 'SHUBHAM MOBILE',
      shop_address: settings.shop_address?.trim() || '',
      shop_phone: settings.shop_phone?.trim() || '',
      shop_state: shopState,
      gstin: invoice.shop_gstin?.trim() || settings.gstin?.trim() || '',
      terms_text: settings.terms_text?.trim() || '',
      bill_footer_note: settings.bill_footer_note?.trim() || ''
    }
  };
}
