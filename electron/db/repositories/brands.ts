import { getDb } from '../connection';

export interface BrandRecord {
  id: number;
  category_id: number;
  name: string;
  is_active: number;
  stock_count: number;
}

export function listBrandsByCategory(categoryId: number): BrandRecord[] {
  const db = getDb();
  return db
    .prepare(
      `
      SELECT
        b.id,
        b.category_id,
        b.name,
        b.is_active,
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
            WHERE p.brand_id = b.id AND p.is_active = 1
          ),
          0
        ) AS stock_count
      FROM brands b
      WHERE b.category_id = ? AND b.is_active = 1
      ORDER BY b.name COLLATE NOCASE ASC
      `
    )
    .all(categoryId) as BrandRecord[];
}

