-- 002_stock_indexes.sql: Additional uniqueness and search indexes for inventory

CREATE UNIQUE INDEX IF NOT EXISTS ux_stock_imei2 ON stock_items(imei2) WHERE imei2 IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_products_category_active ON products(category_id, is_active);
CREATE INDEX IF NOT EXISTS ix_products_brand_active ON products(brand_id, is_active);
CREATE INDEX IF NOT EXISTS ix_stock_items_product_status ON stock_items(product_id, status);

