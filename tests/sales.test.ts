import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDatabase, openDatabase } from '../electron/db/connection';
import { runMigrationsAndSeed } from '../electron/db/migrator';
import { listBrandsByCategory } from '../electron/db/repositories/brands';
import { listActiveCategories } from '../electron/db/repositories/categories';
import { listAllFilteredSalesForExport, querySales } from '../electron/db/repositories/invoices';
import { getProductById, saveProductWithStock } from '../electron/db/repositories/products';
import { saveSettings } from '../electron/db/repositories/settings';
import { listStockItemsByProduct } from '../electron/db/repositories/stock';
import { buildSalesCsv } from '../electron/lib/csv';
import { buildInvoiceHtml } from '../electron/lib/invoiceTemplate';
import { cancelInvoice, issueInvoice } from '../electron/services/billing';

function makeValidImei(prefix14: string): string {
  const digits = prefix14.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let d = digits[i];
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${prefix14}${check}`;
}

describe('Phase 6 Sales Module: Filters, Summary Cards, Cancel Bill & CSV Export', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    closeDatabase();
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  function setupTestEnv() {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-app-sales-'));
    tempDirs.push(tmpDir);
    const db = openDatabase(path.join(tmpDir, 'shop.db'));
    runMigrationsAndSeed(db, path.resolve(__dirname, '..', 'electron', 'db', 'migrations'));

    saveSettings({
      shop_name: 'SHUBHAM MOBILE',
      shop_address: 'Bus Stand, Basopatti, Madhubani, Bihar, PIN Code 847225',
      shop_phone: '9934072665',
      shop_state: 'Bihar',
      gstin: '10BDSPP7152G1ZF',
      invoice_prefix: 'INV',
      default_tax_percent: 18,
      default_payment_mode: 'cash',
      low_stock_default: 2,
      terms_text: 'Goods Once Sold Will Not Be Taken Back.',
      bill_footer_note: 'Thank you!'
    });

    const cats = listActiveCategories();
    const phoneCat = cats.find((c) => c.type === 'phone')!;
    const accCat = cats.find((c) => c.type === 'accessory')!;
    const brands = listBrandsByCategory(phoneCat.id);
    const realme = brands.find((b) => b.name === 'Realme')!;
    const samsung = brands.find((b) => b.name === 'Samsung')!;

    const imei1 = makeValidImei('35492859016781');
    const imei2 = makeValidImei('35492859016782');
    const imei3 = makeValidImei('35492859016783');

    const r1 = saveProductWithStock({
      categoryId: phoneCat.id,
      brandId: realme.id,
      name: 'Realme C65',
      colour: 'Black',
      ram: '6 GB',
      storage: '128 GB',
      pricePaise: 1200000,
      taxPercent: 18,
      trackMode: 'unit',
      imei1
    });
    const r2 = saveProductWithStock({
      categoryId: phoneCat.id,
      brandId: realme.id,
      name: 'Realme C65',
      colour: 'Black',
      ram: '6 GB',
      storage: '128 GB',
      pricePaise: 1200000,
      taxPercent: 18,
      trackMode: 'unit',
      imei1: imei2
    });
    const s1 = saveProductWithStock({
      categoryId: phoneCat.id,
      brandId: samsung.id,
      name: 'Galaxy A15',
      colour: 'Blue',
      ram: '8 GB',
      storage: '128 GB',
      pricePaise: 1500000,
      taxPercent: 18,
      trackMode: 'unit',
      imei1: imei3
    });
    const charger = saveProductWithStock({
      categoryId: accCat.id,
      name: 'Adapter 25W',
      pricePaise: 100000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 10
    });

    return { r1, r2, s1, charger, imei1, imei2, imei3 };
  }

  it('filters sales by search (customer, phone, invoice no, IMEI), payment mode, date range, and computes summary cards', () => {
    const { r1, r2, s1, charger, imei2 } = setupTestEnv();

    const inv1 = issueInvoice(
      {
        customer: { name: 'Ravi Shankar', phone: '9876543210', district: 'Madhubani', state: 'Bihar' },
        lines: [
          {
            productId: r1.product.id,
            stockItemId: r1.stockItem!.id,
            unitPricePaise: 1200000,
            taxPercent: 18,
            quantity: 1
          },
          {
            productId: charger.product.id,
            stockItemId: null,
            unitPricePaise: 100000,
            taxPercent: 18,
            quantity: 2
          }
        ],
        paymentMode: 'cash'
      },
      new Date('2026-11-10T11:00:00')
    );

    const inv2 = issueInvoice(
      {
        customer: { name: 'Suman Devi', phone: '9123456789', district: 'Madhubani', state: 'Bihar' },
        lines: [
          {
            productId: r2.product.id,
            stockItemId: r2.stockItem!.id,
            unitPricePaise: 1200000,
            taxPercent: 18,
            quantity: 1
          }
        ],
        paymentMode: 'upi'
      },
      new Date('2026-11-11T15:30:00')
    );

    const inv3 = issueInvoice(
      {
        customer: { name: 'Manoj Thakur', phone: '9000012345', district: 'Darbhanga', state: 'Bihar' },
        lines: [
          {
            productId: s1.product.id,
            stockItemId: s1.stockItem!.id,
            unitPricePaise: 1500000,
            taxPercent: 18,
            quantity: 1
          }
        ],
        paymentMode: 'upi'
      },
      new Date('2026-11-12T10:15:00')
    );

    const all = querySales({});
    expect(all.totalCount).toBe(3);
    // Newest first
    expect(all.rows.map((r) => r.invoice_no)).toEqual([
      inv3.invoice.invoice_no,
      inv2.invoice.invoice_no,
      inv1.invoice.invoice_no
    ]);
    expect(all.summary.billCount).toBe(3);
    expect(all.summary.totalSalesPaise).toBe(1400000 + 1200000 + 1500000);
    expect(all.summary.phonesSold).toBe(3);
    expect(all.summary.bestSellingBrand?.name).toBe('Realme');
    expect(all.summary.bestSellingBrand?.unitsSold).toBe(2);
    expect(all.summary.dailySeries).toHaveLength(3);

    // Search by IMEI finds exact bill
    const byImei = querySales({ search: imei2 });
    expect(byImei.totalCount).toBe(1);
    expect(byImei.rows[0].invoice_no).toBe(inv2.invoice.invoice_no);

    // Search by paymentMode + date range
    const upiNov11 = querySales({
      fromDate: '2026-11-11',
      toDate: '2026-11-11',
      paymentMode: 'upi'
    });
    expect(upiNov11.totalCount).toBe(1);
    expect(upiNov11.rows[0].customer_name).toBe('Suman Devi');

    // Pagination test
    const p1 = querySales({ page: 1, pageSize: 2 });
    const p2 = querySales({ page: 2, pageSize: 2 });
    expect(p1.rows).toHaveLength(2);
    expect(p1.totalPages).toBe(2);
    expect(p2.rows).toHaveLength(1);
  });

  it('cancels an active bill, restores unit & quantity stock, keeps invoice no gapless, and excludes from totals', () => {
    const { r1, r2, charger } = setupTestEnv();

    const inv1 = issueInvoice({
      customer: { name: 'First Buyer', phone: '9876543210', district: 'Madhubani', state: 'Bihar' },
      lines: [
        {
          productId: r1.product.id,
          stockItemId: r1.stockItem!.id,
          unitPricePaise: 1200000,
          taxPercent: 18,
          quantity: 1
        },
        {
          productId: charger.product.id,
          stockItemId: null,
          unitPricePaise: 100000,
          taxPercent: 18,
          quantity: 3
        }
      ],
      paymentMode: 'cash'
    });

    expect(getProductById(charger.product.id)!.quantity).toBe(7);

    // Reject missing/short reason
    expect(() => cancelInvoice({ invoiceId: inv1.invoice.id, reason: 'no' })).toThrow();

    const cancelled = cancelInvoice({
      invoiceId: inv1.invoice.id,
      reason: 'Customer switched to higher storage variant'
    });

    expect(cancelled.invoice.status).toBe('cancelled');
    expect(cancelled.invoice.cancelled_reason).toBe('Customer switched to higher storage variant');

    // Print HTML shows CANCELLED watermark
    expect(buildInvoiceHtml(cancelled, null)).toContain('CANCELLED');

    // Unit IMEI returned to in_stock and sold_invoice_id cleared; charger qty restored 7 -> 10
    const units = listStockItemsByProduct(r1.product.id);
    const restoredUnit = units.find((u) => u.id === r1.stockItem!.id)!;
    expect(restoredUnit.status).toBe('in_stock');
    expect(restoredUnit.sold_invoice_id).toBeNull();
    expect(getProductById(charger.product.id)!.quantity).toBe(10);

    // Cannot cancel twice
    expect(() => cancelInvoice({ invoiceId: inv1.invoice.id, reason: 'Duplicate cancel' })).toThrow(
      'This bill has already been cancelled.'
    );

    // Sales summary excludes cancelled bill even when status filter is 'all'
    const salesAfterCancel = querySales({ status: 'all' });
    expect(salesAfterCancel.totalCount).toBe(1);
    expect(salesAfterCancel.summary.billCount).toBe(0);
    expect(salesAfterCancel.summary.totalSalesPaise).toBe(0);
    expect(salesAfterCancel.summary.phonesSold).toBe(0);

    // Returned IMEI can be sold again, and next invoice no never reuses 00001 -> gets 00002!
    const inv2 = issueInvoice({
      customer: { name: 'Second Buyer', phone: '9888877777', district: 'Madhubani', state: 'Bihar' },
      lines: [
        {
          productId: r1.product.id,
          stockItemId: r1.stockItem!.id,
          unitPricePaise: 1200000,
          taxPercent: 18,
          quantity: 1
        },
        {
          productId: r2.product.id,
          stockItemId: r2.stockItem!.id,
          unitPricePaise: 1200000,
          taxPercent: 18,
          quantity: 1
        }
      ],
      paymentMode: 'upi'
    });
    expect(inv2.invoice.invoice_no).toBe('INV-2026-27-00002');
  });

  it('builds Excel-compatible UTF-8 BOM CSV for filtered sales rows', () => {
    const { r1 } = setupTestEnv();

    issueInvoice({
      customer: {
        name: 'Kumar, Suresh',
        phone: '9911223344',
        district: 'Madhubani',
        state: 'Bihar'
      },
      lines: [
        {
          productId: r1.product.id,
          stockItemId: r1.stockItem!.id,
          unitPricePaise: 1200000,
          taxPercent: 18,
          quantity: 1
        }
      ],
      paymentMode: 'card'
    });

    const rows = listAllFilteredSalesForExport({});
    const csv = buildSalesCsv(rows);

    expect(csv.startsWith('\uFEFFInvoice No,Date,Time,Customer Name,Phone')).toBe(true);
    expect(csv).toContain('"Kumar, Suresh"');
    expect(csv).toContain('INV-2026-27-00001');
    expect(csv).toContain('12000.00');
    expect(csv).toContain('CARD');
    expect(csv).toContain('ACTIVE');
  });
});

