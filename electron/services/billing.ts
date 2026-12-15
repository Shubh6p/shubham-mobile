import { getDb } from '../db/connection';
import { upsertCustomer } from '../db/repositories/customers';
import { getInvoiceById, type InvoiceDetail } from '../db/repositories/invoices';
import { getAllSettings } from '../db/repositories/settings';
import { calculateBillSummary } from '../lib/gst';
import { cancelInvoiceSchema, issueInvoiceSchema, updateInvoiceSchema } from '../lib/validators';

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
  paymentMode: 'cash' | 'upi' | 'card' | 'mixed' | 'emi';
  paymentDetails?: string | null;
  notes?: string;
}

export interface UpdateInvoiceLineInput {
  id?: number;
  productId?: number;
  stockItemId?: number | null;
  description?: string;
  imeiOrSerial?: string | null;
  quantity?: number;
  unitPricePaise: number;
  taxPercent?: number;
}

export interface UpdateInvoiceInput {
  invoiceId: number;
  customer: {
    name: string;
    phone: string;
    village?: string;
    district?: string;
    state?: string;
    pincode?: string;
  };
  paymentMode: 'cash' | 'upi' | 'card' | 'mixed' | 'emi';
  paymentDetails?: string | null;
  notes?: string;
  lines?: UpdateInvoiceLineInput[];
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

import { formatPlaceOfSupply } from '../lib/indianStates';
import { getFiscalYearLabel } from '../lib/fiscalYear';
export { getFiscalYearLabel };

export function formatCustomerFullAddress(customer: {
  village?: string | null;
  district?: string | null;
  state?: string | null;
  pincode?: string | null;
}): string {
  const villageLines = (customer.village ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const cityStateParts = [
    customer.district?.trim(),
    customer.state ? formatPlaceOfSupply(customer.state) : '',
    customer.pincode?.trim() ? `PIN Code ${customer.pincode.trim()}` : '',
    'India'
  ].filter(Boolean);

  const cityStateLine = cityStateParts.join(', ');

  const allLines = [...villageLines];
  if (cityStateLine) {
    allLines.push(cityStateLine);
  }

  return allLines.join('\n');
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
    const invoicePrefix = settings.invoice_prefix?.trim() || 'SM';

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
    const customerAddress = formatCustomerFullAddress(customer);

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
          discount, round_off, grand_total, payment_mode, payment_details, notes, status, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'active', ?, ?)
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
        parsed.paymentDetails || null,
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

export interface DeleteInvoiceResult {
  deletedInvoiceNo: string;
  deletedCustomer: boolean;
  rolledBackCounter: boolean;
}

export function deleteInvoice(invoiceId: number): DeleteInvoiceResult {
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
    throw new Error('Invalid invoice id.');
  }

  const db = getDb();
  const tx = db.transaction((): DeleteInvoiceResult => {
    const existing = db
      .prepare('SELECT id, invoice_no, customer_id, status FROM invoices WHERE id = ?')
      .get(invoiceId) as
      | { id: number; invoice_no: string; customer_id: number; status: 'active' | 'cancelled' }
      | undefined;

    if (!existing) {
      throw new Error('Invoice not found.');
    }

    const timestamp = new Date().toISOString();

    if (existing.status === 'active') {
      const items = db
        .prepare('SELECT id, product_id, stock_item_id, quantity FROM invoice_items WHERE invoice_id = ?')
        .all(invoiceId) as Array<{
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
          restoreUnitStmt.run(timestamp, item.stock_item_id, invoiceId);
        } else {
          restoreQtyStmt.run(item.quantity, timestamp, item.product_id);
        }
      }
    }

    db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(invoiceId);
    const delInv = db.prepare('DELETE FROM invoices WHERE id = ?').run(invoiceId);
    if (delInv.changes !== 1) {
      throw new Error('Failed to delete invoice.');
    }

    // Delete customer only if they have no other invoices
    const remainingForCustomer = db
      .prepare('SELECT COUNT(*) AS cnt FROM invoices WHERE customer_id = ?')
      .get(existing.customer_id) as { cnt: number };

    let deletedCustomer = false;
    if (remainingForCustomer.cnt === 0) {
      db.prepare('DELETE FROM customers WHERE id = ?').run(existing.customer_id);
      deletedCustomer = true;
    }

    // Roll back invoice counter if this was the latest invoice number in its fiscal year
    let rolledBackCounter = false;
    const match = /-(\d{4}-\d{2})-(\d+)$/.exec(existing.invoice_no);
    if (match) {
      const fiscalYear = match[1];
      const seqNum = Number.parseInt(match[2], 10);
      const counter = db
        .prepare('SELECT last_number FROM invoice_counters WHERE fiscal_year = ?')
        .get(fiscalYear) as { last_number: number } | undefined;

      if (counter && counter.last_number === seqNum) {
        db.prepare('UPDATE invoice_counters SET last_number = ? WHERE fiscal_year = ?').run(
          Math.max(0, seqNum - 1),
          fiscalYear
        );
        rolledBackCounter = true;
      }
    }

    return {
      deletedInvoiceNo: existing.invoice_no,
      deletedCustomer,
      rolledBackCounter
    };
  });

  return tx.immediate();
}

export function updateInvoice(rawInput: UpdateInvoiceInput): InvoiceDetail {
  const parsed = updateInvoiceSchema.parse(rawInput);
  const db = getDb();

  const tx = db.transaction((): number => {
    const existing = db
      .prepare('SELECT id, invoice_no, customer_id, status FROM invoices WHERE id = ?')
      .get(parsed.invoiceId) as
      | { id: number; invoice_no: string; customer_id: number; status: 'active' | 'cancelled' }
      | undefined;

    if (!existing) {
      throw new Error('Invoice not found.');
    }
    if (existing.status === 'cancelled') {
      throw new Error('Cancelled invoices cannot be edited.');
    }

    const settings = getAllSettings();
    const shopState = settings.shop_state?.trim() || 'Bihar';

    const customer = upsertCustomer(parsed.customer);
    const customerState = customer.state?.trim() || shopState;
    const customerAddress = formatCustomerFullAddress(customer);

    const timestamp = new Date().toISOString();

    // If lines are updated
    if (parsed.lines && parsed.lines.length > 0) {
      const currentItems = db
        .prepare('SELECT * FROM invoice_items WHERE invoice_id = ?')
        .all(parsed.invoiceId) as Array<{
        id: number;
        invoice_id: number;
        product_id: number;
        stock_item_id: number | null;
        description: string;
        imei_or_serial: string | null;
        quantity: number;
        unit_price: number;
        tax_percent: number;
      }>;

      const currentItemsById = new Map(currentItems.map((it) => [it.id, it]));

      // 1. Temporarily release all sold units on this invoice back to in_stock
      db.prepare(`
        UPDATE stock_items
        SET status = 'in_stock', sold_invoice_id = NULL, updated_at = ?
        WHERE sold_invoice_id = ?
      `).run(timestamp, parsed.invoiceId);

      // 2. Temporarily restore quantities back to products
      const restoreQtyStmt = db.prepare(`
        UPDATE products
        SET quantity = quantity + ?, updated_at = ?
        WHERE id = ?
      `);
      for (const it of currentItems) {
        if (it.stock_item_id === null) {
          restoreQtyStmt.run(it.quantity, timestamp, it.product_id);
        }
      }

      // 3. Clear existing invoice_items rows
      db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(parsed.invoiceId);

      // 4. Resolve and claim each line in the updated list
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
      const seenStockIds = new Set<number>();
      const requestedQtyByProduct = new Map<number, { product: ProductSnapshotRow; totalQty: number }>();

      for (const line of parsed.lines) {
        let productId = line.productId;
        let stockItemId = line.stockItemId ?? null;
        let description = line.description;
        let imeiOrSerial = line.imeiOrSerial ?? null;
        let quantity = line.quantity ?? 1;
        let taxPercent = line.taxPercent;

        // If line has existing item ID but missing details, inherit from current items
        if (line.id && !productId) {
          const orig = currentItemsById.get(line.id);
          if (orig) {
            productId = orig.product_id;
            stockItemId = orig.stock_item_id;
            description = orig.description;
            imeiOrSerial = orig.imei_or_serial;
            quantity = line.quantity ?? orig.quantity;
            taxPercent = line.taxPercent ?? orig.tax_percent;
          }
        }

        if (!productId) {
          throw new Error('Product is required for each line.');
        }

        const product = selectProductStmt.get(productId) as ProductSnapshotRow | undefined;
        if (!product || product.is_active !== 1) {
          throw new Error('This item is no longer available.');
        }

        if (!description) {
          description = buildSnapshotDescription(product);
        }
        if (taxPercent === undefined) {
          taxPercent = 18;
        }

        if (product.track_mode === 'unit') {
          if (!stockItemId || quantity !== 1) {
            throw new Error('Unit-tracked item requires an in-stock unit and quantity of 1.');
          }
          if (seenStockIds.has(stockItemId)) {
            throw new Error('The same IMEI or serial number cannot appear twice on one bill.');
          }
          seenStockIds.add(stockItemId);

          const unit = selectStockStmt.get(stockItemId) as StockUnitRow | undefined;
          if (!unit || unit.product_id !== product.id || unit.status !== 'in_stock') {
            throw new Error('Selected IMEI / stock unit is no longer available.');
          }

          if (!imeiOrSerial) {
            imeiOrSerial = unit.imei1
              ? unit.imei2
                ? `${unit.imei1} / ${unit.imei2}`
                : unit.imei1
              : unit.serial_no?.trim() || null;
          }

          preparedLines.push({
            productId: product.id,
            stockItemId: unit.id,
            trackMode: 'unit',
            description,
            imeiOrSerial,
            quantity: 1,
            unitPricePaise: line.unitPricePaise,
            taxPercent
          });
        } else {
          const agg = requestedQtyByProduct.get(product.id) ?? { product, totalQty: 0 };
          agg.totalQty += quantity;
          requestedQtyByProduct.set(product.id, agg);

          if (agg.totalQty > product.quantity) {
            throw new Error(`Insufficient stock for ${description}. Available: ${product.quantity}, requested: ${agg.totalQty}.`);
          }

          preparedLines.push({
            productId: product.id,
            stockItemId: null,
            trackMode: 'quantity',
            description,
            imeiOrSerial: null,
            quantity,
            unitPricePaise: line.unitPricePaise,
            taxPercent
          });
        }
      }

      // Check quantities & claim stock
      const markUnitSoldStmt = db.prepare(`
        UPDATE stock_items
        SET status = 'sold', sold_invoice_id = ?, updated_at = ?
        WHERE id = ? AND status = 'in_stock'
      `);
      const decrementQtyStmt = db.prepare(`
        UPDATE products
        SET quantity = quantity - ?, updated_at = ?
        WHERE id = ? AND quantity >= ?
      `);

      for (const pl of preparedLines) {
        if (pl.trackMode === 'unit' && pl.stockItemId !== null) {
          const res = markUnitSoldStmt.run(parsed.invoiceId, timestamp, pl.stockItemId);
          if (res.changes !== 1) {
            throw new Error('Selected IMEI or unit is no longer available in stock.');
          }
        } else {
          const res = decrementQtyStmt.run(pl.quantity, timestamp, pl.productId, pl.quantity);
          if (res.changes !== 1) {
            throw new Error(`Insufficient stock available for ${pl.description}.`);
          }
        }
      }

      // Recalculate GST summary
      const summary = calculateBillSummary({
        lines: preparedLines.map((l) => ({
          unitPricePaise: l.unitPricePaise,
          quantity: l.quantity,
          taxPercent: l.taxPercent
        })),
        shopState,
        customerState
      });

      const insertItemStmt = db.prepare(`
        INSERT INTO invoice_items (
          invoice_id, product_id, stock_item_id, description, imei_or_serial,
          quantity, unit_price, tax_percent, taxable_value, tax_amount, line_total
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      preparedLines.forEach((pl, idx) => {
        const tax = summary.lines[idx];
        insertItemStmt.run(
          parsed.invoiceId,
          pl.productId,
          pl.stockItemId,
          pl.description,
          pl.imeiOrSerial,
          pl.quantity,
          pl.unitPricePaise,
          pl.taxPercent,
          tax.taxableValuePaise,
          tax.taxAmountPaise,
          tax.lineTotalPaise
        );
      });

      db.prepare(`
        UPDATE invoices
        SET customer_id = ?,
            customer_name = ?,
            customer_phone = ?,
            customer_address = ?,
            customer_state = ?,
            subtotal = ?,
            cgst = ?,
            sgst = ?,
            igst = ?,
            round_off = ?,
            grand_total = ?,
            payment_mode = ?,
            payment_details = ?,
            notes = ?,
            updated_at = ?
        WHERE id = ?
      `).run(
        customer.id,
        customer.name,
        customer.phone,
        customerAddress || null,
        customerState,
        summary.subtotalTaxablePaise,
        summary.totalCgstPaise,
        summary.totalSgstPaise,
        summary.totalIgstPaise,
        summary.roundOffPaise,
        summary.grandTotalPaise,
        parsed.paymentMode,
        parsed.paymentDetails || null,
        parsed.notes || null,
        timestamp,
        parsed.invoiceId
      );
    } else {
      db.prepare(`
        UPDATE invoices
        SET customer_id = ?,
            customer_name = ?,
            customer_phone = ?,
            customer_address = ?,
            customer_state = ?,
            payment_mode = ?,
            payment_details = ?,
            notes = ?,
            updated_at = ?
        WHERE id = ?
      `).run(
        customer.id,
        customer.name,
        customer.phone,
        customerAddress || null,
        customerState,
        parsed.paymentMode,
        parsed.paymentDetails || null,
        parsed.notes || null,
        timestamp,
        parsed.invoiceId
      );
    }

    return parsed.invoiceId;
  });

  const updatedId = tx.immediate();
  const detail = getInvoiceById(updatedId);
  if (!detail) {
    throw new Error('Failed to load updated invoice.');
  }
  return detail;
}

