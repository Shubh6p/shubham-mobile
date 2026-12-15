import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDatabase, openDatabase } from '../electron/db/connection';
import { runMigrationsAndSeed } from '../electron/db/migrator';
import { listBrandsByCategory } from '../electron/db/repositories/brands';
import { listActiveCategories } from '../electron/db/repositories/categories';
import { findCustomerByPhone } from '../electron/db/repositories/customers';
import { getInvoiceById } from '../electron/db/repositories/invoices';
import { getProductById, saveProductWithStock, updateProduct } from '../electron/db/repositories/products';
import { saveSettings } from '../electron/db/repositories/settings';
import { listStockItemsByProduct } from '../electron/db/repositories/stock';
import { buildInvoiceHtml, getInvoiceLayoutMode } from '../electron/lib/invoiceTemplate';
import { cancelInvoice, deleteInvoice, getFiscalYearLabel, issueInvoice, updateInvoice } from '../electron/services/billing';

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

describe('Phase 5 Invoice Issuing, Numbering, Rollback & Print Template', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    closeDatabase();
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  function setupDbWithShopSettings() {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-app-inv-'));
    tempDirs.push(tmpDir);
    const dbPath = path.join(tmpDir, 'shop.db');
    const db = openDatabase(dbPath);
    const migrationsDir = path.resolve(__dirname, '..', 'electron', 'db', 'migrations');
    runMigrationsAndSeed(db, migrationsDir);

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
      terms_text: 'Goods Once Sold Will Not Be Taken Back.\nProducts under warranty will be covered from authorised service centre.\nThis is a computer generated bill signature is not required.',
      bill_footer_note: 'Thank you for shopping at Shubham Mobile!'
    });

    return db;
  }

  it('generates April-March fiscal year labels and gapless sequential invoice numbers', () => {
    expect(getFiscalYearLabel(new Date('2026-04-01T10:00:00'))).toBe('2026-27');
    expect(getFiscalYearLabel(new Date('2027-03-31T23:59:00'))).toBe('2026-27');
    expect(getFiscalYearLabel(new Date('2027-04-01T00:01:00'))).toBe('2027-28');

    setupDbWithShopSettings();
    const cats = listActiveCategories();
    const chargers = cats.find((c) => c.type === 'accessory')!;
    const chargerRes = saveProductWithStock({
      categoryId: chargers.id,
      name: 'Fast Charger 33W',
      pricePaise: 100000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 20
    });

    const cust = {
      name: 'Amit Kumar',
      phone: '9876543210',
      village: 'Basopatti',
      district: 'Madhubani',
      state: 'Bihar',
      pincode: '847225'
    };

    const inv1 = issueInvoice(
      {
        customer: cust,
        lines: [{ productId: chargerRes.product.id, unitPricePaise: 100000, taxPercent: 18, quantity: 1 }],
        paymentMode: 'cash'
      },
      new Date('2026-05-10T11:30:00')
    );
    expect(inv1.invoice.invoice_no).toBe('INV-2026-27-00001');

    const inv2 = issueInvoice(
      {
        customer: cust,
        lines: [{ productId: chargerRes.product.id, unitPricePaise: 100000, taxPercent: 18, quantity: 1 }],
        paymentMode: 'upi'
      },
      new Date('2027-02-15T14:00:00')
    );
    expect(inv2.invoice.invoice_no).toBe('INV-2026-27-00002');

    // New fiscal year resets counter cleanly at 00001
    const inv3 = issueInvoice(
      {
        customer: cust,
        lines: [{ productId: chargerRes.product.id, unitPricePaise: 100000, taxPercent: 18, quantity: 1 }],
        paymentMode: 'card'
      },
      new Date('2027-04-02T09:15:00')
    );
    expect(inv3.invoice.invoice_no).toBe('INV-2027-28-00001');
  });

  it('issues invoice atomically, updates unit/quantity stock, preserves snapshots, and rejects sold IMEIs', () => {
    setupDbWithShopSettings();
    const cats = listActiveCategories();
    const phonesCat = cats.find((c) => c.type === 'phone')!;
    const chargerCat = cats.find((c) => c.type === 'accessory')!;
    const brands = listBrandsByCategory(phonesCat.id);
    const realme = brands.find((b) => b.name === 'Realme')!;

    const imeiA = makeValidImei('35492859016774');
    const imeiB = makeValidImei('35492859016775');

    const unit1 = saveProductWithStock({
      categoryId: phonesCat.id,
      brandId: realme.id,
      name: 'Realme Narzo 60',
      colour: 'Black',
      ram: '8 GB',
      storage: '128 GB',
      pricePaise: 2000000,
      taxPercent: 18,
      trackMode: 'unit',
      imei1: imeiA
    });

    const unit2 = saveProductWithStock({
      categoryId: phonesCat.id,
      brandId: realme.id,
      name: 'Realme Narzo 60',
      colour: 'Black',
      ram: '8 GB',
      storage: '128 GB',
      pricePaise: 2000000,
      taxPercent: 18,
      trackMode: 'unit',
      imei1: imeiB
    });

    const charger = saveProductWithStock({
      categoryId: chargerCat.id,
      name: 'Type-C Cable',
      colour: 'White',
      pricePaise: 30000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 5
    });

    // Sell unit1 at negotiated price 19,500.00 + 2 cables
    const issued = issueInvoice({
      customer: {
        name: 'Customer Name',
        phone: '8434453673',
        village: 'Basopatti',
        district: 'Madhubani',
        state: 'Bihar',
        pincode: '847225'
      },
      lines: [
        {
          productId: unit1.product.id,
          stockItemId: unit1.stockItem!.id,
          unitPricePaise: 1950000,
          taxPercent: 18,
          quantity: 1
        },
        {
          productId: charger.product.id,
          stockItemId: null,
          unitPricePaise: 30000,
          taxPercent: 18,
          quantity: 2
        }
      ],
      paymentMode: 'mixed',
      notes: 'Cash + UPI'
    });

    expect(issued.invoice.invoice_no).toBe('INV-2026-27-00001');
    expect(issued.invoice.grand_total).toBe(2010000);
    expect(issued.invoice.igst).toBe(0);
    expect(issued.items).toHaveLength(2);
    expect(issued.items[0].imei_or_serial).toBe(imeiA);

    // Check stock state
    const stockUnits = listStockItemsByProduct(unit1.product.id);
    const soldUnit = stockUnits.find((u) => u.id === unit1.stockItem!.id)!;
    const stillInStockUnit = stockUnits.find((u) => u.id === unit2.stockItem!.id)!;
    expect(soldUnit.status).toBe('sold');
    expect(soldUnit.sold_invoice_id).toBe(issued.invoice.id);
    expect(stillInStockUnit.status).toBe('in_stock');

    // Editing product price afterward must NOT alter the historical invoice
    updateProduct({
      id: unit1.product.id,
      name: 'Realme Narzo 60 Pro',
      colour: 'Blue',
      ram: '12 GB',
      storage: '256 GB',
      pricePaise: 2500000,
      taxPercent: 18,
      lowStockLimit: 2
    });
    const historical = getInvoiceById(issued.invoice.id)!;
    expect(historical.items[0].unit_price).toBe(1950000);
    expect(historical.items[0].description).toContain('Realme Narzo 60 Black');

    // Trying to bill already-sold IMEI must be rejected and leave counter at 1
    expect(() =>
      issueInvoice({
        customer: {
          name: 'Another Customer',
          phone: '9123456789',
          district: 'Madhubani',
          state: 'Bihar'
        },
        lines: [
          {
            productId: unit1.product.id,
            stockItemId: unit1.stockItem!.id,
            unitPricePaise: 2000000,
            taxPercent: 18,
            quantity: 1
          }
        ],
        paymentMode: 'cash'
      })
    ).toThrow('This item is no longer available.');

    // Billing the remaining in_stock IMEI inter-state (Jharkhand) gets gapless number 00002 + IGST
    const inv2 = issueInvoice({
      customer: {
        name: 'Jharkhand Buyer',
        phone: '9123456780',
        district: 'Ranchi',
        state: 'Jharkhand',
        pincode: '834001'
      },
      lines: [
        {
          productId: unit1.product.id,
          stockItemId: unit2.stockItem!.id,
          unitPricePaise: 2000000,
          taxPercent: 18,
          quantity: 1
        }
      ],
      paymentMode: 'upi'
    });
    expect(inv2.invoice.invoice_no).toBe('INV-2026-27-00002');
    expect(inv2.invoice.cgst).toBe(0);
    expect(inv2.invoice.sgst).toBe(0);
    expect(inv2.invoice.igst).toBe(305085);
  });

  it('rolls back invoice, counter, customer, and stock completely if any step inside transaction fails', () => {
    const db = setupDbWithShopSettings();
    const cats = listActiveCategories();
    const phonesCat = cats.find((c) => c.type === 'phone')!;
    const chargerCat = cats.find((c) => c.type === 'accessory')!;
    const brands = listBrandsByCategory(phonesCat.id);
    const samsung = brands.find((b) => b.name === 'Samsung')!;

    const phone = saveProductWithStock({
      categoryId: phonesCat.id,
      brandId: samsung.id,
      name: 'Galaxy A15',
      colour: 'Blue',
      ram: '6 GB',
      storage: '128 GB',
      pricePaise: 1500000,
      taxPercent: 18,
      trackMode: 'unit',
      imei1: makeValidImei('35888811000001')
    });

    const charger = saveProductWithStock({
      categoryId: chargerCat.id,
      name: 'Samsung 25W Adapter',
      pricePaise: 120000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 4
    });

    // Inject mid-transaction failure after customer upsert, counter increment & invoices row insert
    db.exec(`
      CREATE TEMP TRIGGER fail_invoice_item_insert
      BEFORE INSERT ON invoice_items
      BEGIN
        SELECT RAISE(ABORT, 'Simulated mid-transaction disk failure');
      END;
    `);

    expect(() =>
      issueInvoice({
        customer: {
          name: 'Rollback Customer',
          phone: '9988776655',
          district: 'Madhubani',
          state: 'Bihar',
          pincode: '847225'
        },
        lines: [
          {
            productId: phone.product.id,
            stockItemId: phone.stockItem!.id,
            unitPricePaise: 1500000,
            taxPercent: 18,
            quantity: 1
          },
          {
            productId: charger.product.id,
            stockItemId: null,
            unitPricePaise: 120000,
            taxPercent: 18,
            quantity: 2
          }
        ],
        paymentMode: 'cash'
      })
    ).toThrow('Simulated mid-transaction disk failure');

    db.exec('DROP TRIGGER fail_invoice_item_insert;');

    // Nothing should be half-saved
    const invCount = (db.prepare('SELECT COUNT(*) AS cnt FROM invoices').get() as { cnt: number }).cnt;
    const custCount = (db.prepare('SELECT COUNT(*) AS cnt FROM customers').get() as { cnt: number }).cnt;
    const counterCount = (db.prepare('SELECT COUNT(*) AS cnt FROM invoice_counters').get() as { cnt: number }).cnt;
    const stockRow = db.prepare('SELECT status, sold_invoice_id FROM stock_items WHERE id = ?').get(phone.stockItem!.id) as {
      status: string;
      sold_invoice_id: number | null;
    };
    const qtyRow = db.prepare('SELECT quantity FROM products WHERE id = ?').get(charger.product.id) as {
      quantity: number;
    };

    expect(invCount).toBe(0);
    expect(custCount).toBe(0);
    expect(counterCount).toBe(0);
    expect(stockRow.status).toBe('in_stock');
    expect(stockRow.sold_invoice_id).toBeNull();
    expect(qtyRow.quantity).toBe(4);
  });

  it('builds half-A4 print layout up to 8 lines and full/multi-page A4 above 8 lines', () => {
    expect(getInvoiceLayoutMode(1)).toBe('half-a4');
    expect(getInvoiceLayoutMode(8)).toBe('half-a4');
    expect(getInvoiceLayoutMode(9)).toBe('full-a4');
    expect(getInvoiceLayoutMode(25)).toBe('full-a4');
    expect(getInvoiceLayoutMode(26)).toBe('multi-page-a4');

    setupDbWithShopSettings();
    const cats = listActiveCategories();
    const chargerCat = cats.find((c) => c.type === 'accessory')!;
    const charger = saveProductWithStock({
      categoryId: chargerCat.id,
      name: 'Fast Charger',
      pricePaise: 100000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 50
    });

    const issued = issueInvoice({
      customer: {
        name: 'Print Test Customer',
        phone: '9000011111',
        village: 'Basopatti',
        district: 'Madhubani',
        state: 'Bihar',
        pincode: '847225'
      },
      lines: [{ productId: charger.product.id, unitPricePaise: 100000, taxPercent: 18, quantity: 1 }],
      paymentMode: 'cash'
    });

    // Default is half-A4 (half of A4 size)
    const defaultHtml = buildInvoiceHtml(issued, null);
    expect(defaultHtml).toContain('@page { size: A4 portrait;');
    expect(defaultHtml).toContain('148.5mm');
    expect(defaultHtml).toContain('SHUBHAM MOBILE');
    expect(defaultHtml).toContain('10BDSPP7152G1ZF');
    expect(defaultHtml).toContain('INV-2026-27-00001');
    expect(defaultHtml).toContain('One Thousand Only');

    const halfA4PdfHtml = buildInvoiceHtml(issued, null, { pageSize: 'half-a4', forPdf: true });
    expect(halfA4PdfHtml).toContain('@page { size: 210mm 148.5mm;');

    // Test Full A4, A5, and Letter page sizes
    const a4Html = buildInvoiceHtml(issued, null, { pageSize: 'a4' });
    expect(a4Html).toContain('min-height: 297mm;');

    const a5Html = buildInvoiceHtml(issued, null, { pageSize: 'a5' });
    expect(a5Html).toContain('@page { size: A5 portrait;');

    const letterHtml = buildInvoiceHtml(issued, null, { pageSize: 'letter' });
    expect(letterHtml).toContain('@page { size: letter portrait;');
  });

  it('deletes bill with restock, rolls back latest bill number, and deletes customer only if no other bills exist', () => {
    setupDbWithShopSettings();
    const cats = listActiveCategories();
    const chargers = cats.find((c) => c.type === 'accessory')!;
    const charger = saveProductWithStock({
      categoryId: chargers.id,
      name: '25W Adapter',
      pricePaise: 120000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 10
    });

    const repeatCustomer = {
      name: 'Repeat Buyer',
      phone: '9888877777',
      state: 'Bihar'
    };

    const inv1 = issueInvoice(
      {
        customer: repeatCustomer,
        lines: [{ productId: charger.product.id, unitPricePaise: 120000, taxPercent: 18, quantity: 1 }],
        paymentMode: 'cash'
      },
      new Date('2026-05-10T10:00:00')
    );
    expect(inv1.invoice.invoice_no).toBe('INV-2026-27-00001');

    const inv2 = issueInvoice(
      {
        customer: repeatCustomer,
        lines: [{ productId: charger.product.id, unitPricePaise: 120000, taxPercent: 18, quantity: 2 }],
        paymentMode: 'upi'
      },
      new Date('2026-05-10T11:00:00')
    );
    expect(inv2.invoice.invoice_no).toBe('INV-2026-27-00002');
    expect(getProductById(charger.product.id)?.stock_count).toBe(7);

    // Delete inv2 for repeat customer -> restocks 2, keeps repeat customer, rolls back 00002
    const delRepeat = deleteInvoice(inv2.invoice.id);
    expect(delRepeat.deletedInvoiceNo).toBe('INV-2026-27-00002');
    expect(delRepeat.deletedCustomer).toBe(false);
    expect(delRepeat.rolledBackCounter).toBe(true);
    expect(findCustomerByPhone('9888877777')).toBeDefined();
    expect(getProductById(charger.product.id)?.stock_count).toBe(9);

    // Next bill for a brand new customer reuses INV-2026-27-00002
    const invNew = issueInvoice(
      {
        customer: { name: 'One-Time Buyer', phone: '9777766666', state: 'Bihar' },
        lines: [{ productId: charger.product.id, unitPricePaise: 120000, taxPercent: 18, quantity: 1 }],
        paymentMode: 'cash'
      },
      new Date('2026-05-10T12:00:00')
    );
    expect(invNew.invoice.invoice_no).toBe('INV-2026-27-00002');

    // Delete invNew -> restocks 1, deletes One-Time Buyer, rolls back 00002 again
    const delNew = deleteInvoice(invNew.invoice.id);
    expect(delNew.deletedCustomer).toBe(true);
    expect(delNew.rolledBackCounter).toBe(true);
    expect(findCustomerByPhone('9777766666')).toBeUndefined();
    expect(getProductById(charger.product.id)?.stock_count).toBe(9);

    const invAfter = issueInvoice(
      {
        customer: repeatCustomer,
        lines: [{ productId: charger.product.id, unitPricePaise: 120000, taxPercent: 18, quantity: 1 }],
        paymentMode: 'cash'
      },
      new Date('2026-05-10T13:00:00')
    );
    expect(invAfter.invoice.invoice_no).toBe('INV-2026-27-00002');
  });

  it('supports editing an active invoice (customer, payment mode, payment details, item prices) with recalculation', () => {
    setupDbWithShopSettings();
    const cats = listActiveCategories();
    const chargers = cats.find((c) => c.type === 'accessory')!;
    const charger = saveProductWithStock({
      categoryId: chargers.id,
      name: 'FAST CHARGER 33W',
      pricePaise: 100000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 10
    });

    const issued = issueInvoice(
      {
        customer: {
          name: 'RAMESH KUMAR',
          phone: '9876543210',
          village: 'Basopatti',
          district: 'Madhubani',
          state: 'Bihar',
          pincode: '847225'
        },
        lines: [{ productId: charger.product.id, unitPricePaise: 100000, taxPercent: 18, quantity: 2 }],
        paymentMode: 'upi',
        paymentDetails: JSON.stringify({ upiRrn: '431289123456' }),
        notes: 'Initial purchase'
      },
      new Date('2026-05-10T10:00:00')
    );

    expect(issued.invoice.grand_total).toBe(200000);
    expect(issued.invoice.payment_mode).toBe('upi');
    expect(issued.invoice.payment_details).toContain('431289123456');

    // Verify invoice HTML displays UPI RRN
    const htmlUpi = buildInvoiceHtml(issued, null);
    expect(htmlUpi).toContain('Payment Mode: <strong>UPI</strong>');
    expect(htmlUpi).toContain('431289123456');

    // Now edit the invoice: update customer name/phone, line item price (negotiated down to ₹900), mode to mixed
    const updated = updateInvoice({
      invoiceId: issued.invoice.id,
      customer: {
        name: 'RAMESH PRASAD',
        phone: '9876543211',
        village: 'Basopatti Ward 3',
        district: 'Madhubani',
        state: 'Bihar',
        pincode: '847225'
      },
      lines: [
        {
          id: issued.items[0].id,
          unitPricePaise: 90000
        }
      ],
      paymentMode: 'mixed',
      paymentDetails: JSON.stringify({
        cashPaise: 100000,
        upiPaise: 80000,
        upiRrn: '999888777666'
      }),
      notes: 'Price discounted to 900 per unit'
    });

    // 2 units * 900 = 1800.00 (180,000 paise)
    expect(updated.invoice.customer_name).toBe('RAMESH PRASAD');
    expect(updated.invoice.customer_phone).toBe('9876543211');
    expect(updated.invoice.grand_total).toBe(180000);
    expect(updated.invoice.payment_mode).toBe('mixed');
    expect(updated.invoice.notes).toBe('Price discounted to 900 per unit');

    // Verify template renders mixed breakdown with RRN
    const htmlMixed = buildInvoiceHtml(updated, null);
    expect(htmlMixed).toContain('Payment Mode: <strong>MIXED</strong>');
    expect(htmlMixed).toContain('Cash: &#8377; 1,000');
    expect(htmlMixed).toContain('UPI: &#8377; 800');
    expect(htmlMixed).toContain('999888777666');

    // Rejects edits on cancelled invoice
    cancelInvoice({ invoiceId: issued.invoice.id, reason: 'Customer returned items' });
    expect(() =>
      updateInvoice({
        invoiceId: issued.invoice.id,
        customer: { name: 'RAMESH PRASAD', phone: '9876543211' },
        paymentMode: 'cash'
      })
    ).toThrow('Cancelled invoices cannot be edited.');
  });

  it('supports adding and removing items during invoice editing with proper stock reconciliation', () => {
    setupDbWithShopSettings();
    const cats = listActiveCategories();
    const phonesCat = cats.find((c) => c.type === 'phone')!;
    const accCat = cats.find((c) => c.type === 'accessory')!;
    const brands = listBrandsByCategory(phonesCat.id);
    const brand = brands[0];

    const imeiX = makeValidImei('86420951372481');
    const phoneRes = saveProductWithStock({
      categoryId: phonesCat.id,
      brandId: brand.id,
      name: 'Realme 11 Pro',
      colour: 'Black',
      pricePaise: 2000000,
      taxPercent: 18,
      trackMode: 'unit',
      imei1: imeiX
    });

    const chargerRes = saveProductWithStock({
      categoryId: accCat.id,
      name: 'Charger Adapter',
      pricePaise: 50000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 10
    });

    const cableRes = saveProductWithStock({
      categoryId: accCat.id,
      name: 'USB-C Cable',
      pricePaise: 25000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 15
    });

    // Initial bill: 1 Phone + 2 Chargers = 20,000 + 1,000 = 21,000 (2,100,000 paise)
    const initialInv = issueInvoice({
      customer: { name: 'KISHORE KUMAR', phone: '9876543210' },
      lines: [
        {
          productId: phoneRes.product.id,
          stockItemId: phoneRes.stockItem!.id,
          unitPricePaise: 2000000,
          taxPercent: 18,
          quantity: 1
        },
        {
          productId: chargerRes.product.id,
          stockItemId: null,
          unitPricePaise: 50000,
          taxPercent: 18,
          quantity: 2
        }
      ],
      paymentMode: 'cash'
    });

    expect(initialInv.invoice.grand_total).toBe(2100000);
    expect(listStockItemsByProduct(phoneRes.product.id)[0].status).toBe('sold');
    expect(getProductById(chargerRes.product.id)?.quantity).toBe(8);

    // Edit bill: REMOVE the phone (returns to stock), INCREASE charger to 3, and ADD 1 Cable
    const editedInv = updateInvoice({
      invoiceId: initialInv.invoice.id,
      customer: { name: 'KISHORE KUMAR', phone: '9876543210' },
      lines: [
        {
          productId: chargerRes.product.id,
          stockItemId: null,
          description: 'Charger Adapter',
          quantity: 3,
          unitPricePaise: 50000,
          taxPercent: 18
        },
        {
          productId: cableRes.product.id,
          stockItemId: null,
          description: 'USB-C Cable',
          quantity: 1,
          unitPricePaise: 25000,
          taxPercent: 18
        }
      ],
      paymentMode: 'cash'
    });

    // 3 * 500 + 1 * 250 = 1,750.00 (175,000 paise)
    expect(editedInv.invoice.grand_total).toBe(175000);
    expect(editedInv.items).toHaveLength(2);

    // Stock check:
    // Phone was removed from invoice -> must be restored to in_stock!
    const phoneUnitsAfter = listStockItemsByProduct(phoneRes.product.id);
    expect(phoneUnitsAfter[0].status).toBe('in_stock');
    expect(phoneUnitsAfter[0].sold_invoice_id).toBeNull();

    // Charger quantity went from 8 to 7 (initial had 2 sold, now 3 sold from 10 total)
    expect(getProductById(chargerRes.product.id)?.quantity).toBe(7);

    // Cable quantity went from 15 to 14 (1 sold)
    expect(getProductById(cableRes.product.id)?.quantity).toBe(14);

    // Verify rejecting when editing invoice requests more quantity than available
    expect(() =>
      updateInvoice({
        invoiceId: initialInv.invoice.id,
        customer: { name: 'KISHORE KUMAR', phone: '9876543210' },
        lines: [
          {
            productId: chargerRes.product.id,
            stockItemId: null,
            description: 'Charger Adapter',
            quantity: 999, // exceeds total 10 available
            unitPricePaise: 50000,
            taxPercent: 18
          }
        ],
        paymentMode: 'cash'
      })
    ).toThrow(/Insufficient stock/);

    // Stock must remain unchanged after failed transaction
    expect(getProductById(chargerRes.product.id)?.quantity).toBe(7);
  });

  it('issues an EMI invoice with downpayment, tenure, and monthly EMI while keeping GST on the phone price', () => {
    setupDbWithShopSettings();
    const cats = listActiveCategories();
    const phones = cats.find((c) => c.type === 'phone')!;
    const brand = listBrandsByCategory(phones.id)[0];

    const phoneRes = saveProductWithStock({
      categoryId: phones.id,
      brandId: brand.id,
      name: 'EMI Phone',
      colour: 'Black',
      trackMode: 'unit',
      pricePaise: 1200000, // ₹12,000 GST-inclusive selling price
      taxPercent: 18,
      imei1: makeValidImei('86420951372482')
    });

    const phoneUnit = listStockItemsByProduct(phoneRes.product.id)[0];

    const issued = issueInvoice({
      customer: { name: 'RAMESH YADAV', phone: '9876543210' },
      lines: [
        {
          productId: phoneRes.product.id,
          stockItemId: phoneUnit.id,
          unitPricePaise: 1200000,
          taxPercent: 18,
          quantity: 1
        }
      ],
      paymentMode: 'emi',
      paymentDetails: JSON.stringify({
        provider: 'Bajaj Finserv',
        loanRef: 'BAJ-10099',
        downpaymentPaise: 300000, // ₹3,000
        downpaymentMode: 'cash',
        tenureMonths: 12,
        emiAmountPaise: 100000 // ₹1,000/mo -> total payable ₹15,000
      })
    });

    expect(issued.invoice.payment_mode).toBe('emi');
    expect(issued.invoice.grand_total).toBe(1200000);

    const html = buildInvoiceHtml(issued, null);
    expect(html).toContain('EMI (Bajaj Finserv)');
    expect(html).toContain('Downpayment: &#8377; 3,000 (CASH)');
    expect(html).toContain('12 mo &times; &#8377; 1,000/mo');
    expect(html).toContain('Total Payable: &#8377; 15,000');
    expect(html).toContain('Ref: BAJ-10099');
  });
});
