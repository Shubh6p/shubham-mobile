import { getDb } from '../connection';
import { saveProductInputSchema, updateProductInputSchema } from '../../lib/validators';
import { getAllSettings } from './settings';
import type { StockItemRecord } from './stock';

export interface ProductRecord {
  id: number;
  category_id: number;
  brand_id: number | null;
  category_name: string;
  category_type: 'phone' | 'accessory' | 'other';
  has_brands: number;
  brand_name: string | null;
  name: string;
  colour: string | null;
  ram: string | null;
  storage: string | null;
  price: number;
  tax_percent: number;
  track_mode: 'unit' | 'quantity';
  quantity: number;
  stock_count: number;
  low_stock_limit: number;
  is_active: number;
}

export interface InventorySearchResult extends ProductRecord {
  matched_stock_item_id: number | null;
  matched_imei1: string | null;
  matched_serial_no: string | null;
  matched_stock_status: 'in_stock' | 'sold' | null;
}

export interface SaveProductInput {
  categoryId: number;
  brandId?: number | null;
  name: string;
  colour?: string;
  ram?: string;
  storage?: string;
  pricePaise: number;
  taxPercent: number;
  trackMode: 'unit' | 'quantity';
  imei1?: string;
  imei2?: string;
  serialNo?: string;
  quantity?: number;
  lowStockLimit?: number;
}

export interface SaveProductResult {
  product: ProductRecord;
  stockItem: StockItemRecord | null;
  mergedExisting: boolean;
}

const PRODUCT_SELECT_BASE = `
  SELECT
    p.id,
    p.category_id,
    p.brand_id,
    c.name AS category_name,
    c.type AS category_type,
    c.has_brands AS has_brands,
    b.name AS brand_name,
    p.name,
    p.colour,
    p.ram,
    p.storage,
    p.price,
    p.tax_percent,
    p.track_mode,
    p.quantity,
    CASE
      WHEN p.track_mode = 'unit' THEN (
        SELECT COUNT(*) FROM stock_items s WHERE s.product_id = p.id AND s.status = 'in_stock'
      )
      ELSE p.quantity
    END AS stock_count,
    p.low_stock_limit,
    p.is_active
  FROM products p
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN brands b ON b.id = p.brand_id
`;

export function getProductById(productId: number): ProductRecord | undefined {
  const db = getDb();
  return db
    .prepare(`${PRODUCT_SELECT_BASE} WHERE p.id = ? AND p.is_active = 1`)
    .get(productId) as ProductRecord | undefined;
}

export function listProductsByCategory(categoryId: number, brandId?: number | null): ProductRecord[] {
  const db = getDb();
  if (brandId !== undefined && brandId !== null) {
    return db
      .prepare(
        `${PRODUCT_SELECT_BASE}
         WHERE p.category_id = ? AND p.brand_id = ? AND p.is_active = 1
         ORDER BY p.name COLLATE NOCASE ASC, p.colour COLLATE NOCASE ASC`
      )
      .all(categoryId, brandId) as ProductRecord[];
  }

  return db
    .prepare(
      `${PRODUCT_SELECT_BASE}
       WHERE p.category_id = ? AND p.is_active = 1
       ORDER BY p.name COLLATE NOCASE ASC, p.colour COLLATE NOCASE ASC`
    )
    .all(categoryId) as ProductRecord[];
}

export function searchInventory(query: string): InventorySearchResult[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  const db = getDb();
  const like = `%${trimmed}%`;

  // Exact IMEI or Serial match first
  const stockMatches = db
    .prepare(
      `
      SELECT
        p.id,
        p.category_id,
        p.brand_id,
        c.name AS category_name,
        c.type AS category_type,
        c.has_brands AS has_brands,
        b.name AS brand_name,
        p.name,
        p.colour,
        p.ram,
        p.storage,
        p.price,
        p.tax_percent,
        p.track_mode,
        p.quantity,
        CASE
          WHEN p.track_mode = 'unit' THEN (
            SELECT COUNT(*) FROM stock_items s2 WHERE s2.product_id = p.id AND s2.status = 'in_stock'
          )
          ELSE p.quantity
        END AS stock_count,
        p.low_stock_limit,
        p.is_active,
        s.id AS matched_stock_item_id,
        s.imei1 AS matched_imei1,
        s.serial_no AS matched_serial_no,
        s.status AS matched_stock_status
      FROM stock_items s
      JOIN products p ON p.id = s.product_id
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN brands b ON b.id = p.brand_id
      WHERE p.is_active = 1
        AND (
          s.imei1 LIKE ?
          OR s.imei2 LIKE ?
          OR s.serial_no LIKE ?
        )
      ORDER BY CASE WHEN s.status = 'in_stock' THEN 0 ELSE 1 END, s.id DESC
      LIMIT 25
      `
    )
    .all(like, like, like) as InventorySearchResult[];

  if (stockMatches.length > 0 && /^\d{8,}$/.test(trimmed)) {
    return stockMatches;
  }

  const productMatches = db
    .prepare(
      `
      SELECT
        p.id,
        p.category_id,
        p.brand_id,
        c.name AS category_name,
        c.type AS category_type,
        c.has_brands AS has_brands,
        b.name AS brand_name,
        p.name,
        p.colour,
        p.ram,
        p.storage,
        p.price,
        p.tax_percent,
        p.track_mode,
        p.quantity,
        CASE
          WHEN p.track_mode = 'unit' THEN (
            SELECT COUNT(*) FROM stock_items s2 WHERE s2.product_id = p.id AND s2.status = 'in_stock'
          )
          ELSE p.quantity
        END AS stock_count,
        p.low_stock_limit,
        p.is_active,
        NULL AS matched_stock_item_id,
        NULL AS matched_imei1,
        NULL AS matched_serial_no,
        NULL AS matched_stock_status
      FROM products p
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN brands b ON b.id = p.brand_id
      WHERE p.is_active = 1
        AND (
          p.name LIKE ?
          OR COALESCE(b.name, '') LIKE ?
          OR COALESCE(p.colour, '') LIKE ?
          OR COALESCE(p.ram, '') LIKE ?
          OR COALESCE(p.storage, '') LIKE ?
          OR (COALESCE(b.name, '') || ' ' || p.name) LIKE ?
        )
      ORDER BY p.name COLLATE NOCASE ASC
      LIMIT 30
      `
    )
    .all(like, like, like, like, like, like) as InventorySearchResult[];

  const seenProductIds = new Set(stockMatches.map((m) => m.id));
  const combined = [...stockMatches];
  for (const pm of productMatches) {
    if (!seenProductIds.has(pm.id)) {
      combined.push(pm);
    }
  }
  return combined.slice(0, 35);
}

export function assertUniqueIdentifier(
  fieldValue: string,
  kind: 'IMEI' | 'S/N',
  excludeStockItemId?: number
): void {
  const db = getDb();
  const row = db
    .prepare(
      `
      SELECT
        s.id,
        p.name AS product_name,
        p.colour AS product_colour,
        b.name AS brand_name
      FROM stock_items s
      JOIN products p ON p.id = s.product_id
      LEFT JOIN brands b ON b.id = p.brand_id
      WHERE (s.imei1 = ? OR s.imei2 = ? OR s.serial_no = ?)
        AND (? IS NULL OR s.id != ?)
      LIMIT 1
      `
    )
    .get(fieldValue, fieldValue, fieldValue, excludeStockItemId ?? null, excludeStockItemId ?? null) as
    | { id: number; product_name: string; product_colour: string | null; brand_name: string | null }
    | undefined;

  if (row) {
    const label = [row.brand_name, row.product_name, row.product_colour].filter(Boolean).join(' ');
    throw new Error(`${kind} "${fieldValue}" already exists on product: ${label}`);
  }
}

export function saveProductWithStock(rawInput: SaveProductInput): SaveProductResult {
  const parsed = saveProductInputSchema.parse(rawInput);
  const db = getDb();
  const settings = getAllSettings();
  const defaultLowStock = Number.parseInt(settings.low_stock_default ?? '2', 10) || 2;

  const category = db
    .prepare('SELECT id, name, type, has_brands FROM categories WHERE id = ? AND is_active = 1')
    .get(parsed.categoryId) as
    | { id: number; name: string; type: 'phone' | 'accessory' | 'other'; has_brands: number }
    | undefined;

  if (!category) {
    throw new Error('Selected category not found.');
  }

  const isPhoneStyle = category.type === 'phone';
  const colour = parsed.colour?.trim() || null;
  const ram = isPhoneStyle ? parsed.ram?.trim() || null : null;
  const storage = isPhoneStyle ? parsed.storage?.trim() || null : null;
  const trackMode = isPhoneStyle ? 'unit' : parsed.trackMode;

  if (category.has_brands === 1) {
    if (!parsed.brandId) {
      throw new Error('Brand is required for this category.');
    }
    const brand = db
      .prepare('SELECT id FROM brands WHERE id = ? AND category_id = ? AND is_active = 1')
      .get(parsed.brandId, category.id);
    if (!brand) {
      throw new Error('Selected brand is invalid for this category.');
    }
  }

  if (category.type === 'phone') {
    if (!colour) {
      throw new Error('Colour is required for mobile phones.');
    }
    if (!parsed.imei1) {
      throw new Error('IMEI 1 is required for mobile phones.');
    }
  }

  if (trackMode === 'unit') {
    if (isPhoneStyle && !parsed.imei1) {
      throw new Error('IMEI 1 is required.');
    }
    if (!isPhoneStyle && (!parsed.serialNo || parsed.serialNo.trim().length === 0)) {
      throw new Error('Serial number (S/N) is required when tracking each item by serial number.');
    }
  }

  const tx = db.transaction((): SaveProductResult => {
    if (parsed.imei1) {
      assertUniqueIdentifier(parsed.imei1, 'IMEI');
    }
    if (parsed.imei2) {
      assertUniqueIdentifier(parsed.imei2, 'IMEI');
    }
    if (parsed.serialNo && parsed.serialNo.trim().length > 0) {
      assertUniqueIdentifier(parsed.serialNo.trim(), 'S/N');
    }

    const now = new Date().toISOString();

    let existingProduct: { id: number; quantity: number } | undefined;

    if (isPhoneStyle) {
      existingProduct = db
        .prepare(
          `
          SELECT id, quantity FROM products
          WHERE category_id = ?
            AND COALESCE(brand_id, 0) = COALESCE(?, 0)
            AND LOWER(TRIM(name)) = LOWER(?)
            AND LOWER(TRIM(COALESCE(colour, ''))) = LOWER(?)
            AND LOWER(TRIM(COALESCE(ram, ''))) = LOWER(?)
            AND LOWER(TRIM(COALESCE(storage, ''))) = LOWER(?)
            AND track_mode = 'unit'
            AND is_active = 1
          LIMIT 1
          `
        )
        .get(
          category.id,
          parsed.brandId ?? null,
          parsed.name,
          colour ?? '',
          ram ?? '',
          storage ?? ''
        ) as { id: number; quantity: number } | undefined;
    } else {
      const effectiveBrandId = category.has_brands === 1 ? (parsed.brandId ?? null) : null;
      existingProduct = db
        .prepare(
          `
          SELECT id, quantity FROM products
          WHERE category_id = ?
            AND COALESCE(brand_id, 0) = COALESCE(?, 0)
            AND LOWER(TRIM(name)) = LOWER(?)
            AND LOWER(TRIM(COALESCE(colour, ''))) = LOWER(?)
            AND track_mode = ?
            AND is_active = 1
          LIMIT 1
          `
        )
        .get(category.id, effectiveBrandId, parsed.name, colour ?? '', trackMode) as
        | { id: number; quantity: number }
        | undefined;
    }

    let productId: number;
    let mergedExisting = false;

    if (existingProduct) {
      productId = existingProduct.id;
      mergedExisting = true;
      if (trackMode === 'quantity') {
        const qtyToAdd = parsed.quantity ?? 1;
        db.prepare('UPDATE products SET quantity = quantity + ?, updated_at = ? WHERE id = ?').run(
          qtyToAdd,
          now,
          productId
        );
      }
    } else {
      const initialQty = trackMode === 'quantity' ? (parsed.quantity ?? 1) : 0;
      const insertProduct = db
        .prepare(
          `
          INSERT INTO products (
            category_id, brand_id, name, colour, ram, storage,
            price, tax_percent, track_mode, quantity, low_stock_limit,
            is_active, created_at, updated_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
          `
        )
        .run(
          category.id,
          category.has_brands === 1 ? (parsed.brandId ?? null) : null,
          parsed.name,
          colour,
          ram,
          storage,
          parsed.pricePaise,
          parsed.taxPercent,
          trackMode,
          initialQty,
          parsed.lowStockLimit ?? defaultLowStock,
          now,
          now
        );
      productId = Number(insertProduct.lastInsertRowid);
    }

    let createdStockItem: StockItemRecord | null = null;
    if (trackMode === 'unit') {
      const insertStock = db
        .prepare(
          `
          INSERT INTO stock_items (product_id, imei1, imei2, serial_no, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'in_stock', ?, ?)
          `
        )
        .run(
          productId,
          parsed.imei1 ?? null,
          parsed.imei2 ?? null,
          parsed.serialNo?.trim() || null,
          now,
          now
        );

      createdStockItem = db
        .prepare('SELECT * FROM stock_items WHERE id = ?')
        .get(Number(insertStock.lastInsertRowid)) as StockItemRecord;
    }

    const product = getProductById(productId)!;
    return {
      product,
      stockItem: createdStockItem,
      mergedExisting
    };
  });

  return tx();
}

export function updateProduct(rawInput: {
  id: number;
  name: string;
  colour?: string;
  ram?: string;
  storage?: string;
  pricePaise: number;
  taxPercent: number;
  lowStockLimit: number;
  quantity?: number;
  trackMode?: 'unit' | 'quantity';
}): ProductRecord {
  const parsed = updateProductInputSchema.parse(rawInput);
  const db = getDb();
  const existing = db
    .prepare('SELECT id, track_mode FROM products WHERE id = ? AND is_active = 1')
    .get(parsed.id) as { id: number; track_mode: 'unit' | 'quantity' } | undefined;
  if (!existing) {
    throw new Error('Product not found.');
  }

  const now = new Date().toISOString();
  const switchingToUnit = existing.track_mode === 'quantity' && parsed.trackMode === 'unit';
  const nextTrackMode = switchingToUnit ? 'unit' : existing.track_mode;
  const nextQuantity = switchingToUnit
    ? 0
    : existing.track_mode === 'quantity' && parsed.quantity !== undefined
      ? parsed.quantity
      : undefined;

  if (nextQuantity !== undefined) {
    db.prepare(
      `
      UPDATE products
      SET name = ?, colour = ?, ram = ?, storage = ?, price = ?, tax_percent = ?, low_stock_limit = ?, track_mode = ?, quantity = ?, updated_at = ?
      WHERE id = ?
      `
    ).run(
      parsed.name,
      parsed.colour?.trim() || null,
      parsed.ram?.trim() || null,
      parsed.storage?.trim() || null,
      parsed.pricePaise,
      parsed.taxPercent,
      parsed.lowStockLimit,
      nextTrackMode,
      nextQuantity,
      now,
      parsed.id
    );
  } else {
    db.prepare(
      `
      UPDATE products
      SET name = ?, colour = ?, ram = ?, storage = ?, price = ?, tax_percent = ?, low_stock_limit = ?, updated_at = ?
      WHERE id = ?
      `
    ).run(
      parsed.name,
      parsed.colour?.trim() || null,
      parsed.ram?.trim() || null,
      parsed.storage?.trim() || null,
      parsed.pricePaise,
      parsed.taxPercent,
      parsed.lowStockLimit,
      now,
      parsed.id
    );
  }

  return getProductById(parsed.id)!;
}

export function archiveProduct(productId: number, force = false): void {
  const db = getDb();
  const product = getProductById(productId);
  if (!product) {
    throw new Error('Product not found.');
  }
  if (!force && product.stock_count > 0) {
    throw new Error(
      `Cannot remove "${product.name}" while ${product.stock_count} unit(s) are still in stock.`
    );
  }

  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    if (force && product.stock_count > 0) {
      if (product.track_mode === 'unit') {
        db.prepare("DELETE FROM stock_items WHERE product_id = ? AND status = 'in_stock'").run(productId);
      } else {
        db.prepare('UPDATE products SET quantity = 0, updated_at = ? WHERE id = ?').run(now, productId);
      }
    }
    db.prepare('UPDATE products SET is_active = 0, updated_at = ? WHERE id = ?').run(now, productId);
  });
  tx();
}

export function restoreProduct(productId: number): ProductRecord {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(productId) as { id: number } | undefined;
  if (!existing) {
    throw new Error('Product not found.');
  }
  db.prepare('UPDATE products SET is_active = 1, updated_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    productId
  );
  return getProductById(productId)!;
}
