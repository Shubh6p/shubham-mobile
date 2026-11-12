import { getDb } from '../connection';

export interface StockItemRecord {
  id: number;
  product_id: number;
  imei1: string | null;
  imei2: string | null;
  serial_no: string | null;
  status: 'in_stock' | 'sold';
  sold_invoice_id: number | null;
}

export function listStockItemsByProduct(productId: number): StockItemRecord[] {
  const db = getDb();
  return db
    .prepare('SELECT * FROM stock_items WHERE product_id = ? ORDER BY id DESC')
    .all(productId) as StockItemRecord[];
}

