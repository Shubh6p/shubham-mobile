import { getDb } from '../connection';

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

