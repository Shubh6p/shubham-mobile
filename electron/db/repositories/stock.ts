import { getDb } from '../connection';
import { updateStockItemInputSchema } from '../../lib/validators';
import { assertUniqueIdentifier } from './products';

export interface StockItemRecord {
  id: number;
  product_id: number;
  imei1: string | null;
  imei2: string | null;
  serial_no: string | null;
  status: 'in_stock' | 'sold';
  sold_invoice_id: number | null;
  sold_invoice_no: string | null;
  created_at: string | null;
}

export function listStockItemsByProduct(productId: number): StockItemRecord[] {
  const db = getDb();
  return db
    .prepare(
      `
      SELECT
        s.id,
        s.product_id,
        s.imei1,
        s.imei2,
        s.serial_no,
        s.status,
        s.sold_invoice_id,
        i.invoice_no AS sold_invoice_no,
        s.created_at
      FROM stock_items s
      LEFT JOIN invoices i ON i.id = s.sold_invoice_id
      WHERE s.product_id = ?
      ORDER BY CASE WHEN s.status = 'in_stock' THEN 0 ELSE 1 END, s.id DESC
      `
    )
    .all(productId) as StockItemRecord[];
}

export function updateStockItem(rawInput: {
  id: number;
  imei1?: string;
  imei2?: string;
  serialNo?: string;
}): StockItemRecord {
  const parsed = updateStockItemInputSchema.parse(rawInput);
  const db = getDb();

  const existing = db
    .prepare(
      `
      SELECT s.id, s.status, c.type AS category_type
      FROM stock_items s
      JOIN products p ON p.id = s.product_id
      JOIN categories c ON c.id = p.category_id
      WHERE s.id = ?
      `
    )
    .get(parsed.id) as { id: number; status: 'in_stock' | 'sold'; category_type: string } | undefined;

  if (!existing) {
    throw new Error('Stock item not found.');
  }
  if (existing.status !== 'in_stock') {
    throw new Error('Cannot edit a unit that has already been sold.');
  }

  if (existing.category_type === 'phone' && !parsed.imei1) {
    throw new Error('IMEI 1 is required.');
  }
  if (existing.category_type !== 'phone' && (!parsed.serialNo || parsed.serialNo.trim().length === 0)) {
    throw new Error('Serial number (S/N) is required.');
  }

  if (parsed.imei1) {
    assertUniqueIdentifier(parsed.imei1, 'IMEI', parsed.id);
  }
  if (parsed.imei2) {
    assertUniqueIdentifier(parsed.imei2, 'IMEI', parsed.id);
  }
  if (parsed.serialNo && parsed.serialNo.trim().length > 0) {
    assertUniqueIdentifier(parsed.serialNo.trim(), 'S/N', parsed.id);
  }

  db.prepare(
    `
    UPDATE stock_items
    SET imei1 = ?, imei2 = ?, serial_no = ?, updated_at = ?
    WHERE id = ?
    `
  ).run(
    parsed.imei1 ?? null,
    parsed.imei2 ?? null,
    parsed.serialNo?.trim() || null,
    new Date().toISOString(),
    parsed.id
  );

  return db
    .prepare(
      `
      SELECT s.*, NULL AS sold_invoice_no
      FROM stock_items s
      WHERE s.id = ?
      `
    )
    .get(parsed.id) as StockItemRecord;
}

export function deleteStockItem(stockItemId: number): void {
  const db = getDb();
  const existing = db
    .prepare('SELECT id, status FROM stock_items WHERE id = ?')
    .get(stockItemId) as { id: number; status: 'in_stock' | 'sold' } | undefined;

  if (!existing) {
    throw new Error('Stock item not found.');
  }
  if (existing.status !== 'in_stock') {
    throw new Error('Cannot delete a unit that has already been sold.');
  }

  const activeInvoice = db
    .prepare(
      `
      SELECT i.invoice_no
      FROM invoice_items ii
      JOIN invoices i ON i.id = ii.invoice_id
      WHERE ii.stock_item_id = ? AND i.status = 'active'
      LIMIT 1
      `
    )
    .get(stockItemId) as { invoice_no: string } | undefined;

  if (activeInvoice) {
    throw new Error(`Cannot delete unit linked to active invoice ${activeInvoice.invoice_no}.`);
  }

  const tx = db.transaction(() => {
    // Preserve cancelled invoice line snapshots (description, imei_or_serial) while detaching FK
    db.prepare('UPDATE invoice_items SET stock_item_id = NULL WHERE stock_item_id = ?').run(stockItemId);
    db.prepare('DELETE FROM stock_items WHERE id = ?').run(stockItemId);
  });
  tx();
}

export function restoreStockItem(input: {
  productId: number;
  imei1?: string | null;
  imei2?: string | null;
  serialNo?: string | null;
}): StockItemRecord {
  const db = getDb();
  const product = db
    .prepare('SELECT id FROM products WHERE id = ? AND is_active = 1')
    .get(input.productId) as { id: number } | undefined;

  if (!product) {
    throw new Error('Parent product not found.');
  }

  if (input.imei1) assertUniqueIdentifier(input.imei1, 'IMEI');
  if (input.imei2) assertUniqueIdentifier(input.imei2, 'IMEI');
  if (input.serialNo) assertUniqueIdentifier(input.serialNo, 'S/N');

  const now = new Date().toISOString();
  const info = db
    .prepare(
      `
      INSERT INTO stock_items (product_id, imei1, imei2, serial_no, status, sold_invoice_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'in_stock', NULL, ?, ?)
      `
    )
    .run(input.productId, input.imei1 ?? null, input.imei2 ?? null, input.serialNo ?? null, now, now);

  return db
    .prepare('SELECT *, NULL AS sold_invoice_no FROM stock_items WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as StockItemRecord;
}
