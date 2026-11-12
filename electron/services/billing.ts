import { getDb } from '../db/connection';
import { upsertCustomer } from '../db/repositories/customers';
import { getInvoiceById, type InvoiceDetail } from '../db/repositories/invoices';
import { getAllSettings } from '../db/repositories/settings';
import { calculateBillSummary } from '../lib/gst';
import { cancelInvoiceSchema, issueInvoiceSchema } from '../lib/validators';

export interface IssueInvoiceLineInput {
  productId: number;
  stockItemId?: number | null;
  unitPricePaise: number;
  taxPercent: number;
  quantity: number;
}

export interface IssueInvoiceInput {
  customer: {
    name: string;
    phone: string;
    village?: string;
    district?: string;
    state?: string;
    pincode?: string;
  };
  lines: IssueInvoiceLineInput[];
  paymentMode: 'cash' | 'upi' | 'card' | 'mixed';
  notes?: string;
}

interface ProductSnapshotRow {
  id: number;
  name: string;
  colour: string | null;
  ram: string | null;
  storage: string | null;
  track_mode: 'unit' | 'quantity';
  quantity: number;
  is_active: number;
  brand_name: string | null;
}

interface StockUnitRow {
  id: number;
  product_id: number;
  imei1: string | null;
  imei2: string | null;
  serial_no: string | null;
  status: 'in_stock' | 'sold';
}

export function getFiscalYearLabel(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = date.getMonth(); // 0 = Jan .. 11 = Dec; FY starts April (3)
  const startYear = month >= 3 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

export function allocateNextInvoiceNo(prefix: string, date: Date = new Date()): string {
  const db = getDb();
  const cleanPrefix = prefix.trim().toUpperCase() || 'INV';
  const fiscalYear = getFiscalYearLabel(date);

  const row = db
    .prepare(
      `
      INSERT INTO invoice_counters (fiscal_year, last_number)
      VALUES (?, 1)
      ON CONFLICT(fiscal_year) DO UPDATE SET last_number = last_number + 1
      RETURNING last_number
      `
    )
    .get(fiscalYear) as { last_number: number };

  return `${cleanPrefix}-${fiscalYear}-${String(row.last_number).padStart(5, '0')}`;
}

function buildSnapshotDescription(product: ProductSnapshotRow): string {
  const specs = [product.ram, product.storage].filter(Boolean).join('/');
  return [product.brand_name, product.name, product.colour, specs].filter(Boolean).join(' ');
}

export function issueInvoice(rawInput: IssueInvoiceInput, now: Date = new Date()): InvoiceDetail {
  const parsed = issueInvoiceSchema.parse(rawInput);
  const db = getDb();

  const tx = db.transaction((): number => {
    const seenStockIds = new Set<number>();
    for (const line of parsed.lines) {
      if (line.stockItemId !== null) {
        if (seenStockIds.has(line.stockItemId)) {
          throw new Error('The same IMEI or serial number cannot appear twice on one bill.');
        }
        seenStockIds.add(line.stockItemId);
      }
    }

    const settings = getAllSettings();
    const shopGstin = settings.gstin?.trim() || '';
    if (!shopGstin) {
      throw new Error('Shop GSTIN is missing. Please save Shop Settings before issuing a bill.');
    }
    const shopState = settings.shop_state?.trim() || 'Bihar';
    const invoicePrefix = settings.invoice_prefix?.trim() || 'INV';

    const selectProductStmt = db.prepare(`
      SELECT p.id, p.name, p.colour, p.ram, p.storage, p.track_mode, p.quantity, p.is_active, b.name AS brand_name
      FROM products p
      LEFT JOIN brands b ON b.id = p.brand_id
      WHERE p.id = ?
    `);
    const selectStockStmt = db.prepare(`
      SELECT id, product_id, imei1, imei2, serial_no, status
      FROM stock_items
      WHERE id = ?
    `);

    const requestedQtyByProduct = new Map<number, { product: ProductSnapshotRow; totalQty: number }>();

    interface PreparedLine {
      productId: number;
      stockItemId: number | null;
      trackMode: 'unit' | 'quantity';
      description: string;
      imeiOrSerial: string | null;
      quantity: number;
      unitPricePaise: number;
      taxPercent: number;
    }

    const preparedLines: PreparedLine[] = [];

    for (const line of parsed.lines) {
      const product = selectProductStmt.get(line.productId) as ProductSnapshotRow | undefined;
      if (!product || product.is_active !== 1) {
        throw new Error('This item is no longer available.');
      }

      const description = buildSnapshotDescription(product);

      if (product.track_mode === 'unit') {
        if (!line.stockItemId || line.quantity !== 1) {
          throw new Error('Unit-tracked item requires an in-stock unit and quantity of 1.');
        }

        const unit = selectStockStmt.get(line.stockItemId) as StockUnitRow | undefined;
        if (!unit || unit.product_id !== product.id || unit.status !== 'in_stock') {
          throw new Error('This item is no longer available.');
        }

        const imeiOrSerial = unit.imei1
          ? unit.imei2
            ? `${unit.imei1} / ${unit.imei2}`
            : unit.imei1
          : unit.serial_no?.trim() || null;

        preparedLines.push({
          productId: product.id,
          stockItemId: unit.id,
          trackMode: 'unit',
          description,
          imeiOrSerial,
          quantity: 1,
          unitPricePaise: line.unitPricePaise,
          taxPercent: line.taxPercent
        });
      } else {
        if (line.stockItemId !== null) {
          throw new Error('Quantity-tracked product cannot reference a stock item unit.');
        }

        const agg = requestedQtyByProduct.get(product.id) ?? { product, totalQty: 0 };
        agg.totalQty += line.quantity;
        requestedQtyByProduct.set(product.id, agg);

        if (agg.totalQty > product.quantity) {
          throw new Error('This item is no longer available.');
        }

        preparedLines.push({
          productId: product.id,
          stockItemId: null,
          trackMode: 'quantity',
          description,
          imeiOrSerial: null,
          quantity: line.quantity,
          unitPricePaise: line.unitPricePaise,
          taxPercent: line.taxPercent
        });
      }
    }

    const customer = upsertCustomer(parsed.customer);
    const customerState = customer.state?.trim() || shopState;
    const customerAddress = [
      customer.village?.trim(),
      customer.district?.trim(),
      customer.state?.trim(),
      customer.pincode?.trim() ? `PIN Code ${customer.pincode.trim()}` : ''
    ]
      .filter(Boolean)
      .join(', ');

    const summary = calculateBillSummary({
      lines: preparedLines.map((l) => ({
        unitPricePaise: l.unitPricePaise,
        quantity: l.quantity,
        taxPercent: l.taxPercent
      })),
      shopState,
      customerState
    });

    const timestamp = now.toISOString();
    const invoiceNo = allocateNextInvoiceNo(invoicePrefix, now);

    const insertInvoiceResult = db
      .prepare(
        `
        INSERT INTO invoices (
          invoice_no, customer_id, customer_name, customer_phone, customer_address,
          customer_state, shop_gstin, invoice_date, subtotal, cgst, sgst, igst,
          discount, round_off, grand_total, payment_mode, notes, status, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'active', ?, ?)
        `
      )
      .run(
        invoiceNo,
        customer.id,
        customer.name,
        customer.phone,
        customerAddress || null,
        customerState,
        shopGstin,
        timestamp,
        summary.subtotalTaxablePaise,
        summary.totalCgstPaise,
        summary.totalSgstPaise,
        summary.totalIgstPaise,
        summary.roundOffPaise,
        summary.grandTotalPaise,
        parsed.paymentMode,
        parsed.notes || null,
        timestamp,
        timestamp
      );

    const invoiceId = Number(insertInvoiceResult.lastInsertRowid);

    const insertItemStmt = db.prepare(
      `
      INSERT INTO invoice_items (
        invoice_id, product_id, stock_item_id, description, imei_or_serial,
        quantity, unit_price, tax_percent, taxable_value, tax_amount, line_total
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
    );

    const markUnitSoldStmt = db.prepare(
      `
      UPDATE stock_items
      SET status = 'sold', sold_invoice_id = ?, updated_at = ?
      WHERE id = ? AND status = 'in_stock'
      `
    );

    const decrementProductQtyStmt = db.prepare(
      `
      UPDATE products
      SET quantity = quantity - ?, updated_at = ?
      WHERE id = ? AND quantity >= ?
      `
    );

    preparedLines.forEach((line, idx) => {
      const tax = summary.lines[idx];
      insertItemStmt.run(
        invoiceId,
        line.productId,
        line.stockItemId,
        line.description,
        line.imeiOrSerial,
        line.quantity,
        line.unitPricePaise,
        line.taxPercent,
        tax.taxableValuePaise,
        tax.taxAmountPaise,
        tax.lineTotalPaise
      );

      if (line.trackMode === 'unit' && line.stockItemId !== null) {
        const res = markUnitSoldStmt.run(invoiceId, timestamp, line.stockItemId);
        if (res.changes !== 1) {
          throw new Error('This item is no longer available.');
        }
      } else {
        const res = decrementProductQtyStmt.run(line.quantity, timestamp, line.productId, line.quantity);
        if (res.changes !== 1) {
          throw new Error('This item is no longer available.');
        }
      }
    });

    return invoiceId;
  });

  const createdInvoiceId = tx.immediate();
  const detail = getInvoiceById(createdInvoiceId);
  if (!detail) {
    throw new Error('Failed to load newly issued invoice.');
  }
  return detail;
}

export function cancelInvoice(rawInput: { invoiceId: number; reason: string }): InvoiceDetail {
  const parsed = cancelInvoiceSchema.parse(rawInput);
  const db = getDb();

  const tx = db.transaction((): number => {
    const existing = db
      .prepare('SELECT id, status FROM invoices WHERE id = ?')
      .get(parsed.invoiceId) as { id: number; status: 'active' | 'cancelled' } | undefined;

    if (!existing) {
      throw new Error('Invoice not found.');
    }
    if (existing.status === 'cancelled') {
      throw new Error('This bill has already been cancelled.');
    }

    const timestamp = new Date().toISOString();

    const updateInv = db
      .prepare(
        `
        UPDATE invoices
        SET status = 'cancelled', cancelled_reason = ?, updated_at = ?
        WHERE id = ? AND status = 'active'
        `
      )
      .run(parsed.reason, timestamp, parsed.invoiceId);

    if (updateInv.changes !== 1) {
      throw new Error('Failed to cancel invoice.');
    }

    const items = db
      .prepare('SELECT id, product_id, stock_item_id, quantity FROM invoice_items WHERE invoice_id = ?')
      .all(parsed.invoiceId) as Array<{
      id: number;
      product_id: number;
      stock_item_id: number | null;
      quantity: number;
    }>;

    const restoreUnitStmt = db.prepare(
      `
      UPDATE stock_items
      SET status = 'in_stock', sold_invoice_id = NULL, updated_at = ?
      WHERE id = ? AND sold_invoice_id = ?
      `
    );

    const restoreQtyStmt = db.prepare(
      `
      UPDATE products
      SET quantity = quantity + ?, updated_at = ?
      WHERE id = ?
      `
    );

    for (const item of items) {
      if (item.stock_item_id !== null) {
        const res = restoreUnitStmt.run(timestamp, item.stock_item_id, parsed.invoiceId);
        if (res.changes !== 1) {
          throw new Error('Could not restore sold unit back to inventory.');
        }
      } else {
        const res = restoreQtyStmt.run(item.quantity, timestamp, item.product_id);
        if (res.changes !== 1) {
          throw new Error('Could not restore product quantity back to inventory.');
        }
      }
    }

    return parsed.invoiceId;
  });

  const cancelledId = tx.immediate();
  const detail = getInvoiceById(cancelledId);
  if (!detail) {
    throw new Error('Failed to load cancelled invoice.');
  }
  return detail;
}

