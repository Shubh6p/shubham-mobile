import { getDb } from '../connection';
import { customerUpsertSchema } from '../../lib/validators';

export interface CustomerRecord {
  id: number;
  name: string;
  phone: string;
  village: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface CustomerUpsertInput {
  name: string;
  phone: string;
  village?: string;
  district?: string;
  state?: string;
  pincode?: string;
}

export interface CustomerWithStats extends CustomerRecord {
  invoice_count: number;
  total_spent: number;
  last_purchase_date: string | null;
}

export interface CustomersQueryResult {
  rows: CustomerWithStats[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  totalCustomersAll: number;
  repeatBuyerCount: number;
  topCustomers: CustomerWithStats[];
}

function buildCustomerSearchWhere(trimmed: string): string {
  if (!trimmed) return '';
  return `WHERE (
    LOWER(c.name) LIKE LOWER(@q)
    OR LOWER(c.phone) LIKE LOWER(@q)
    OR LOWER(COALESCE(c.village, '')) LIKE LOWER(@q)
    OR LOWER(COALESCE(c.district, '')) LIKE LOWER(@q)
    OR LOWER(COALESCE(c.state, '')) LIKE LOWER(@q)
    OR LOWER(COALESCE(c.pincode, '')) LIKE LOWER(@q)
  )`;
}

export function listCustomersWithStats(query?: string): CustomerWithStats[] {
  const db = getDb();
  const trimmed = (query ?? '').trim();
  const whereClause = buildCustomerSearchWhere(trimmed);

  return db
    .prepare(
      `
      SELECT
        c.*,
        COUNT(i.id) AS invoice_count,
        COALESCE(SUM(i.grand_total), 0) AS total_spent,
        MAX(i.invoice_date) AS last_purchase_date
      FROM customers c
      LEFT JOIN invoices i ON i.customer_id = c.id AND i.status = 'active'
      ${whereClause}
      GROUP BY c.id
      ORDER BY total_spent DESC, invoice_count DESC, c.id DESC
      `
    )
    .all(trimmed ? { q: `%${trimmed}%` } : {}) as CustomerWithStats[];
}

export function queryCustomersPaginated(params?: {
  query?: string;
  page?: number;
  pageSize?: number;
}): CustomersQueryResult {
  const db = getDb();
  const trimmed = (params?.query ?? '').trim();
  const pageSize = Math.max(1, Math.min(200, Math.floor(params?.pageSize ?? 50)));
  const requestedPage = Math.max(1, Math.floor(params?.page ?? 1));
  const whereClause = buildCustomerSearchWhere(trimmed);
  const queryParams = trimmed ? { q: `%${trimmed}%` } : {};

  const totalCustomersAllRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM customers')
    .get() as { cnt: number };

  const repeatRow = db
    .prepare(
      `
      SELECT COUNT(*) AS cnt FROM (
        SELECT customer_id
        FROM invoices
        WHERE status = 'active'
        GROUP BY customer_id
        HAVING COUNT(*) > 1
      )
      `
    )
    .get() as { cnt: number };

  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM customers c ${whereClause}`)
    .get(queryParams) as { cnt: number };

  const totalCount = countRow.cnt;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(requestedPage, totalPages);
  const offset = (safePage - 1) * pageSize;

  const rows = db
    .prepare(
      `
      SELECT
        c.*,
        COUNT(i.id) AS invoice_count,
        COALESCE(SUM(i.grand_total), 0) AS total_spent,
        MAX(i.invoice_date) AS last_purchase_date
      FROM customers c
      LEFT JOIN invoices i ON i.customer_id = c.id AND i.status = 'active'
      ${whereClause}
      GROUP BY c.id
      ORDER BY total_spent DESC, invoice_count DESC, c.id DESC
      LIMIT @limit OFFSET @offset
      `
    )
    .all({ ...queryParams, limit: pageSize, offset }) as CustomerWithStats[];

  const topCustomers = db
    .prepare(
      `
      SELECT
        c.*,
        COUNT(i.id) AS invoice_count,
        COALESCE(SUM(i.grand_total), 0) AS total_spent,
        MAX(i.invoice_date) AS last_purchase_date
      FROM customers c
      JOIN invoices i ON i.customer_id = c.id AND i.status = 'active'
      GROUP BY c.id
      HAVING invoice_count > 0
      ORDER BY total_spent DESC, invoice_count DESC, c.id DESC
      LIMIT 5
      `
    )
    .all() as CustomerWithStats[];

  return {
    rows,
    totalCount,
    page: safePage,
    pageSize,
    totalPages,
    totalCustomersAll: totalCustomersAllRow.cnt,
    repeatBuyerCount: repeatRow.cnt,
    topCustomers
  };
}

export function findCustomerByPhone(phone: string): CustomerRecord | undefined {
  const trimmed = phone.trim();
  if (!trimmed) return undefined;
  const db = getDb();
  return db
    .prepare('SELECT * FROM customers WHERE phone = ? ORDER BY id DESC LIMIT 1')
    .get(trimmed) as CustomerRecord | undefined;
}

export function upsertCustomer(rawInput: CustomerUpsertInput): CustomerRecord {
  const parsed = customerUpsertSchema.parse(rawInput);
  const db = getDb();
  const now = new Date().toISOString();

  const existing = findCustomerByPhone(parsed.phone);
  if (existing) {
    db.prepare(
      `
      UPDATE customers
      SET name = ?, village = ?, district = ?, state = ?, pincode = ?, updated_at = ?
      WHERE id = ?
      `
    ).run(
      parsed.name,
      parsed.village || null,
      parsed.district || null,
      parsed.state || null,
      parsed.pincode || null,
      now,
      existing.id
    );
    return db.prepare('SELECT * FROM customers WHERE id = ?').get(existing.id) as CustomerRecord;
  }

  const info = db
    .prepare(
      `
      INSERT INTO customers (name, phone, village, district, state, pincode, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `
    )
    .run(
      parsed.name,
      parsed.phone,
      parsed.village || null,
      parsed.district || null,
      parsed.state || null,
      parsed.pincode || null,
      now,
      now
    );

  return db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(info.lastInsertRowid)) as CustomerRecord;
}

export function deleteCustomer(customerId: number): { id: number; deleted: boolean } {
  if (!Number.isInteger(customerId) || customerId <= 0) {
    throw new Error('Invalid customer ID.');
  }
  const db = getDb();
  const existing = db
    .prepare('SELECT id, name FROM customers WHERE id = ?')
    .get(customerId) as { id: number; name: string } | undefined;

  if (!existing) {
    throw new Error('Customer not found.');
  }

  const invoiceCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM invoices WHERE customer_id = ?')
    .get(customerId) as { cnt: number };

  if (invoiceCount.cnt > 0) {
    throw new Error(
      `Cannot delete customer "${existing.name}" because they have ${invoiceCount.cnt} associated bill(s). Delete or cancel those bills first.`
    );
  }

  const res = db.prepare('DELETE FROM customers WHERE id = ?').run(customerId);
  return { id: customerId, deleted: res.changes > 0 };
}
