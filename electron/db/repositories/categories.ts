import { getDb } from '../connection';
import { categoryInputSchema } from '../../lib/validators';

export interface CategoryRecord {
  id: number;
  name: string;
  type: 'phone' | 'accessory' | 'other';
  has_brands: number;
  is_system: number;
  is_active: number;
  stock_count: number;
  product_count: number;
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
        (
          SELECT COUNT(*)
          FROM products p
          WHERE p.category_id = c.id AND p.is_active = 1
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

export function createCategory(rawInput: {
  name: string;
  type?: 'accessory' | 'other';
  hasBrands?: boolean;
}): CategoryRecord {
  const parsed = categoryInputSchema.parse(rawInput);
  const db = getDb();
  const now = new Date().toISOString();

  const existing = db
    .prepare('SELECT id, is_active FROM categories WHERE LOWER(TRIM(name)) = LOWER(?)')
    .get(parsed.name) as { id: number; is_active: number } | undefined;

  if (existing) {
    if (existing.is_active === 1) {
      throw new Error(`Category "${parsed.name}" already exists.`);
    }
    db.prepare(
      'UPDATE categories SET name = ?, type = ?, has_brands = ?, is_active = 1, updated_at = ? WHERE id = ?'
    ).run(parsed.name, parsed.type, parsed.hasBrands ? 1 : 0, now, existing.id);

    return listActiveCategories().find((c) => c.id === existing.id)!;
  }

  const info = db
    .prepare(
      `
      INSERT INTO categories (name, type, has_brands, is_system, is_active, created_at, updated_at)
      VALUES (?, ?, ?, 0, 1, ?, ?)
      `
    )
    .run(parsed.name, parsed.type, parsed.hasBrands ? 1 : 0, now, now);

  const insertedId = Number(info.lastInsertRowid);
  return listActiveCategories().find((c) => c.id === insertedId)!;
}

export function archiveCategory(categoryId: number): void {
  const db = getDb();
  const cat = db.prepare('SELECT id, name, is_system FROM categories WHERE id = ? AND is_active = 1').get(categoryId) as
    | { id: number; name: string; is_system: number }
    | undefined;

  if (!cat) {
    throw new Error('Category not found.');
  }
  if (cat.is_system === 1) {
    throw new Error(`Built-in category "${cat.name}" cannot be removed.`);
  }

  const activeProducts = db
    .prepare('SELECT COUNT(*) AS cnt FROM products WHERE category_id = ? AND is_active = 1')
    .get(categoryId) as { cnt: number };

  if (activeProducts.cnt > 0) {
    throw new Error(`Category "${cat.name}" still has ${activeProducts.cnt} active product(s). Remove/archive them first.`);
  }

  db.prepare('UPDATE categories SET is_active = 0, updated_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    categoryId
  );
}

export function restoreCategory(categoryId: number): CategoryRecord {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId) as { id: number } | undefined;
  if (!existing) {
    throw new Error('Category not found.');
  }
  db.prepare('UPDATE categories SET is_active = 1, updated_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    categoryId
  );
  return listActiveCategories().find((c) => c.id === categoryId)!;
}
