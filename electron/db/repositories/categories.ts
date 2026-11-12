import { getDb } from '../connection';

export interface CategoryRecord {
  id: number;
  name: string;
  type: 'phone' | 'accessory' | 'other';
  has_brands: number;
  is_system: number;
  is_active: number;
  stock_count: number;
}

export function listActiveCategories(): CategoryRecord[] {
  const db = getDb();
  return db
    .prepare(
      `
      SELECT
        c.id,
        c.name,
        c.type,
        c.has_brands,
        c.is_system,
        c.is_active,
        COALESCE(
          (
            SELECT SUM(
              CASE
                WHEN p.track_mode = 'unit' THEN (
                  SELECT COUNT(*) FROM stock_items s WHERE s.product_id = p.id AND s.status = 'in_stock'
                )
                ELSE p.quantity
              END
            )
            FROM products p
            WHERE p.category_id = c.id AND p.is_active = 1
          ),
          0
        ) AS stock_count
      FROM categories c
      WHERE c.is_active = 1
      ORDER BY c.is_system DESC, c.id ASC
      `
    )
    .all() as CategoryRecord[];
}

