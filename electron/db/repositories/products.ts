import { getDb } from '../connection';

export interface ProductRecord {
  id: number;
  category_id: number;
  brand_id: number | null;
  name: string;
  colour: string | null;
  ram: string | null;
  storage: string | null;
  price: number;
  tax_percent: number;
  track_mode: 'unit' | 'quantity';
  quantity: number;
  low_stock_limit: number;
  is_active: number;
}

export function listProductsByCategory(categoryId: number): ProductRecord[] {
  const db = getDb();
  return db
    .prepare('SELECT * FROM products WHERE category_id = ? AND is_active = 1 ORDER BY name COLLATE NOCASE ASC')
    .all(categoryId) as ProductRecord[];
}

