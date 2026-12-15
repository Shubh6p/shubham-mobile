-- 004_scalability_indexes.sql: Indexes for fast invoice, customer, and stock queries at scale

CREATE INDEX IF NOT EXISTS ix_invoices_date ON invoices(invoice_date);
CREATE INDEX IF NOT EXISTS ix_invoices_customer ON invoices(customer_id, status);
CREATE INDEX IF NOT EXISTS ix_invoices_status_mode ON invoices(status, payment_mode);
CREATE INDEX IF NOT EXISTS ix_invoice_items_invoice ON invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS ix_invoice_items_product ON invoice_items(product_id);
CREATE INDEX IF NOT EXISTS ix_stock_items_sold_invoice ON stock_items(sold_invoice_id) WHERE sold_invoice_id IS NOT NULL;
