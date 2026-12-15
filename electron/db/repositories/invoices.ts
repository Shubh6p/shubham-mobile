import { getDb } from '../connection';
import { calculateBillSummary, type BillSummaryResult } from '../../lib/gst';
import { salesFilterSchema } from '../../lib/validators';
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
  payment_mode: 'cash' | 'upi' | 'card' | 'mixed' | 'emi';
  payment_details: string | null;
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
  product_name?: string | null;
  product_colour?: string | null;
  brand_name?: string | null;
  category_type?: string | null;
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
    .prepare(`
      SELECT
        ii.*,
        p.name AS product_name,
        p.colour AS product_colour,
        b.name AS brand_name,
        c.type AS category_type
      FROM invoice_items ii
      LEFT JOIN products p ON p.id = ii.product_id
      LEFT JOIN brands b ON b.id = p.brand_id
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE ii.invoice_id = ?
      ORDER BY ii.id ASC
    `)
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

export interface SalesFilterInput {
  fromDate?: string;
  toDate?: string;
  paymentMode?: 'all' | 'cash' | 'upi' | 'card' | 'mixed' | 'emi';
  status?: 'all' | 'active' | 'cancelled';
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface SalesRow {
  id: number;
  invoice_no: string;
  invoice_date: string;
  customer_name: string | null;
  customer_phone: string | null;
  items_count: number;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  round_off: number;
  grand_total: number;
  payment_mode: 'cash' | 'upi' | 'card' | 'mixed' | 'emi';
  status: 'active' | 'cancelled';
  cancelled_reason: string | null;
}

export interface SalesDailyPoint {
  date: string; // YYYY-MM-DD
  label: string; // dd/MM
  totalSalesPaise: number;
  billCount: number;
}

export interface SalesSummaryStats {
  totalSalesPaise: number;
  totalTaxPaise: number;
  billCount: number;
  phonesSold: number;
  bestSellingBrand: { name: string; unitsSold: number; revenuePaise: number } | null;
  dailySeries: SalesDailyPoint[];
}

export interface SalesQueryResult {
  rows: SalesRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: SalesSummaryStats;
}

function buildWhereClause(
  parsed: ReturnType<typeof salesFilterSchema.parse>,
  options: { forceActiveOnly?: boolean } = {}
): { whereSql: string; params: Record<string, string | number> } {
  const clauses: string[] = ['1=1'];
  const params: Record<string, string | number> = {};

  if (parsed.fromDate) {
    const start = new Date(`${parsed.fromDate}T00:00:00.000`);
    if (!Number.isNaN(start.getTime())) {
      clauses.push('i.invoice_date >= @fromIso');
      params.fromIso = start.toISOString();
    }
  }

  if (parsed.toDate) {
    const end = new Date(`${parsed.toDate}T23:59:59.999`);
    if (!Number.isNaN(end.getTime())) {
      clauses.push('i.invoice_date <= @toIso');
      params.toIso = end.toISOString();
    }
  }

  if (parsed.paymentMode !== 'all') {
    clauses.push('i.payment_mode = @paymentMode');
    params.paymentMode = parsed.paymentMode;
  }

  if (options.forceActiveOnly) {
    clauses.push("i.status = 'active'");
  } else if (parsed.status !== 'all') {
    clauses.push('i.status = @status');
    params.status = parsed.status;
  }

  if (parsed.search) {
    params.q = `%${parsed.search}%`;
    clauses.push(`(
      i.invoice_no LIKE @q
      OR COALESCE(i.customer_name, '') LIKE @q
      OR COALESCE(i.customer_phone, '') LIKE @q
      OR EXISTS (
        SELECT 1 FROM invoice_items ii
        WHERE ii.invoice_id = i.id
          AND COALESCE(ii.imei_or_serial, '') LIKE @q
      )
    )`);
  }

  return {
    whereSql: clauses.join(' AND '),
    params
  };
}

function toLocalDateKey(iso: string): { key: string; label: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { key: iso.slice(0, 10), label: iso.slice(5, 10) };
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return {
    key: `${yyyy}-${mm}-${dd}`,
    label: `${dd}/${mm}`
  };
}

export function querySales(rawFilter: SalesFilterInput = {}): SalesQueryResult {
  const parsed = salesFilterSchema.parse(rawFilter);
  const db = getDb();

  const { whereSql, params } = buildWhereClause(parsed);

  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM invoices i WHERE ${whereSql}`)
    .get(params) as { cnt: number };

  const totalCount = countRow.cnt;
  const totalPages = Math.max(1, Math.ceil(totalCount / parsed.pageSize));
  const safePage = Math.min(parsed.page, totalPages);
  const offset = (safePage - 1) * parsed.pageSize;

  const rows = db
    .prepare(
      `
      SELECT
        i.id,
        i.invoice_no,
        i.invoice_date,
        i.customer_name,
        i.customer_phone,
        COALESCE((SELECT SUM(ii.quantity) FROM invoice_items ii WHERE ii.invoice_id = i.id), 0) AS items_count,
        i.subtotal,
        i.cgst,
        i.sgst,
        i.igst,
        i.round_off,
        i.grand_total,
        i.payment_mode,
        i.status,
        i.cancelled_reason
      FROM invoices i
      WHERE ${whereSql}
      ORDER BY i.id DESC
      LIMIT @limit OFFSET @offset
      `
    )
    .all({ ...params, limit: parsed.pageSize, offset }) as SalesRow[];

  // Summary metrics always exclude cancelled bills per Section 8.2/8.3
  const { whereSql: activeWhereSql, params: activeParams } = buildWhereClause(parsed, {
    forceActiveOnly: true
  });

  const totalsRow = db
    .prepare(
      `
      SELECT
        COALESCE(SUM(i.grand_total), 0) AS totalSalesPaise,
        COALESCE(SUM(i.cgst + i.sgst + i.igst), 0) AS totalTaxPaise,
        COUNT(*) AS billCount
      FROM invoices i
      WHERE ${activeWhereSql}
      `
    )
    .get(activeParams) as {
    totalSalesPaise: number;
    totalTaxPaise: number;
    billCount: number;
  };

  const phonesRow = db
    .prepare(
      `
      SELECT COALESCE(SUM(ii.quantity), 0) AS phonesSold
      FROM invoice_items ii
      JOIN invoices i ON i.id = ii.invoice_id
      JOIN products p ON p.id = ii.product_id
      JOIN categories c ON c.id = p.category_id
      WHERE ${activeWhereSql}
        AND c.type = 'phone'
      `
    )
    .get(activeParams) as { phonesSold: number };

  const bestBrandRow = db
    .prepare(
      `
      SELECT
        b.name AS name,
        COALESCE(SUM(ii.quantity), 0) AS unitsSold,
        COALESCE(SUM(ii.line_total), 0) AS revenuePaise
      FROM invoice_items ii
      JOIN invoices i ON i.id = ii.invoice_id
      JOIN products p ON p.id = ii.product_id
      JOIN brands b ON b.id = p.brand_id
      WHERE ${activeWhereSql}
      GROUP BY b.id, b.name
      ORDER BY unitsSold DESC, revenuePaise DESC
      LIMIT 1
      `
    )
    .get(activeParams) as { name: string; unitsSold: number; revenuePaise: number } | undefined;

  const activeDates = db
    .prepare(
      `
      SELECT i.invoice_date, i.grand_total
      FROM invoices i
      WHERE ${activeWhereSql}
      ORDER BY i.invoice_date ASC
      `
    )
    .all(activeParams) as Array<{ invoice_date: string; grand_total: number }>;

  const dailyMap = new Map<string, SalesDailyPoint>();
  for (const row of activeDates) {
    const { key, label } = toLocalDateKey(row.invoice_date);
    const existing = dailyMap.get(key) ?? {
      date: key,
      label,
      totalSalesPaise: 0,
      billCount: 0
    };
    existing.totalSalesPaise += row.grand_total;
    existing.billCount += 1;
    dailyMap.set(key, existing);
  }

  const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  return {
    rows,
    totalCount,
    page: safePage,
    pageSize: parsed.pageSize,
    totalPages,
    summary: {
      totalSalesPaise: totalsRow.totalSalesPaise,
      totalTaxPaise: totalsRow.totalTaxPaise,
      billCount: totalsRow.billCount,
      phonesSold: phonesRow.phonesSold,
      bestSellingBrand: bestBrandRow ?? null,
      dailySeries
    }
  };
}

export function listAllFilteredSalesForExport(rawFilter: SalesFilterInput = {}): SalesRow[] {
  const parsed = salesFilterSchema.parse({ ...rawFilter, page: 1, pageSize: 50 });
  const db = getDb();
  const { whereSql, params } = buildWhereClause(parsed);

  return db
    .prepare(
      `
      SELECT
        i.id,
        i.invoice_no,
        i.invoice_date,
        i.customer_name,
        i.customer_phone,
        COALESCE((SELECT SUM(ii.quantity) FROM invoice_items ii WHERE ii.invoice_id = i.id), 0) AS items_count,
        i.subtotal,
        i.cgst,
        i.sgst,
        i.igst,
        i.round_off,
        i.grand_total,
        i.payment_mode,
        i.status,
        i.cancelled_reason
      FROM invoices i
      WHERE ${whereSql}
      ORDER BY i.id DESC
      `
    )
    .all(params) as SalesRow[];
}

