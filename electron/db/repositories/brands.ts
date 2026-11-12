import { getDb } from '../connection';
import { brandInputSchema } from '../../lib/validators';

export interface BrandRecord {
  id: number;
  category_id: number;
  name: string;
  is_active: number;
  stock_count: number;
  product_count: number;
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
        (
          SELECT COUNT(*)
          FROM products p
          WHERE p.brand_id = b.id AND p.is_active = 1
        ) AS product_count,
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

export function createBrand(rawInput: { categoryId: number; name: string }): BrandRecord {
  const parsed = brandInputSchema.parse(rawInput);
  const db = getDb();
  const now = new Date().toISOString();

  const category = db
    .prepare('SELECT id, has_brands FROM categories WHERE id = ? AND is_active = 1')
    .get(parsed.categoryId) as { id: number; has_brands: number } | undefined;

  if (!category) {
    throw new Error('Selected category not found.');
  }
  if (category.has_brands !== 1) {
    throw new Error('This category does not use brands.');
  }

  const existing = db
    .prepare('SELECT id, is_active FROM brands WHERE category_id = ? AND name = ? COLLATE NOCASE')
    .get(parsed.categoryId, parsed.name) as { id: number; is_active: number } | undefined;

  if (existing) {
    if (existing.is_active === 1) {
      throw new Error(`Brand "${parsed.name}" already exists in this category.`);
    }
    db.prepare('UPDATE brands SET name = ?, is_active = 1, updated_at = ? WHERE id = ?').run(
      parsed.name,
      now,
      existing.id
    );
    return listBrandsByCategory(parsed.categoryId).find((b) => b.id === existing.id)!;
  }

  const info = db
    .prepare(
      `
      INSERT INTO brands (category_id, name, is_active, created_at, updated_at)
      VALUES (?, ?, 1, ?, ?)
      `
    )
    .run(parsed.categoryId, parsed.name, now, now);

  const insertedId = Number(info.lastInsertRowid);
  return listBrandsByCategory(parsed.categoryId).find((b) => b.id === insertedId)!;
}

export function archiveBrand(brandId: number): void {
  const db = getDb();
  const brand = db.prepare('SELECT id, name FROM brands WHERE id = ? AND is_active = 1').get(brandId) as
    | { id: number; name: string }
    | undefined;

  if (!brand) {
    throw new Error('Brand not found.');
  }

  const activeProducts = db
    .prepare('SELECT COUNT(*) AS cnt FROM products WHERE brand_id = ? AND is_active = 1')
    .get(brandId) as { cnt: number };

  if (activeProducts.cnt > 0) {
    throw new Error(`Brand "${brand.name}" has ${activeProducts.cnt} active product(s) and cannot be removed.`);
  }

  db.prepare('UPDATE brands SET is_active = 0, updated_at = ? WHERE id = ?').run(new Date().toISOString(), brandId);
}

export function restoreBrand(brandId: number): BrandRecord {
  const db = getDb();
  const existing = db
    .prepare('SELECT id, category_id FROM brands WHERE id = ?')
    .get(brandId) as { id: number; category_id: number } | undefined;
  if (!existing) {
    throw new Error('Brand not found.');
  }
  db.prepare('UPDATE brands SET is_active = 1, updated_at = ? WHERE id = ?').run(new Date().toISOString(), brandId);
  return listBrandsByCategory(existing.category_id).find((b) => b.id === brandId)!;
}
