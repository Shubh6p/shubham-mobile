import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, openDatabase } from '../electron/db/connection';
import { runMigrationsAndSeed } from '../electron/db/migrator';
import { archiveBrand, createBrand, listBrandsByCategory } from '../electron/db/repositories/brands';
import { archiveCategory, createCategory, listActiveCategories } from '../electron/db/repositories/categories';
import {
  archiveProduct,
  getProductById,
  listProductsByCategory,
  restoreProduct,
  saveProductWithStock,
  searchInventory,
  updateProduct
} from '../electron/db/repositories/products';
import {
  deleteStockItem,
  listStockItemsByProduct,
  restoreStockItem,
  updateStockItem
} from '../electron/db/repositories/stock';
import { listCustomersWithStats, queryCustomersPaginated } from '../electron/db/repositories/customers';
import { cancelInvoice, issueInvoice } from '../electron/services/billing';

// Valid 15-digit Luhn IMEIs for tests
const IMEI_A = '354928590167742';
const IMEI_B = '354928590167759';
const IMEI_C = '354928590167767';
const IMEI_D = '354928590167775';

describe('Phase 2: Inventory Repositories & Stock Rules', () => {
  const tempDirs: string[] = [];

  beforeEach(() => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-inv-test-'));
    tempDirs.push(tmpDir);
    const db = openDatabase(path.join(tmpDir, 'shop.db'));
    const migrationsDir = path.resolve(__dirname, '..', 'electron', 'db', 'migrations');
    runMigrationsAndSeed(db, migrationsDir);
  });

  afterEach(() => {
    closeDatabase();
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('creates custom categories and brands with duplicate and system protection', () => {
    const cats = listActiveCategories();
    const mobileCat = cats.find((c) => c.name === 'Mobile Phones')!;

    expect(() => archiveCategory(mobileCat.id)).toThrow(/cannot be removed/i);
    expect(() => createCategory({ name: 'Chargers', type: 'accessory', hasBrands: false })).toThrow(/already exists/i);

    const customCat = createCategory({ name: 'Smartwatches', type: 'accessory', hasBrands: true });
    expect(customCat.has_brands).toBe(1);

    const brand = createBrand({ categoryId: customCat.id, name: 'Noise' });
    expect(brand.name).toBe('Noise');
    expect(() => createBrand({ categoryId: customCat.id, name: 'noise' })).toThrow(/already exists/i);

    archiveBrand(brand.id);
    archiveCategory(customCat.id);
    expect(listActiveCategories().some((c) => c.id === customCat.id)).toBe(false);
  });

  it('merges phone units under one variant product, blocks duplicate/invalid IMEIs, and enforces unit edit/delete rules', () => {
    const mobileCat = listActiveCategories().find((c) => c.name === 'Mobile Phones')!;
    const realme = listBrandsByCategory(mobileCat.id).find((b) => b.name === 'Realme')!;

    const first = saveProductWithStock({
      categoryId: mobileCat.id,
      brandId: realme.id,
      name: 'Realme Narzo 60',
      colour: 'Mars Orange',
      ram: '8 GB',
      storage: '128 GB',
      pricePaise: 1799900,
      taxPercent: 18,
      trackMode: 'unit',
      imei1: IMEI_A
    });

    expect(first.mergedExisting).toBe(false);
    expect(first.product.stock_count).toBe(1);

    const second = saveProductWithStock({
      categoryId: mobileCat.id,
      brandId: realme.id,
      name: '  realme narzo 60 ',
      colour: 'mars orange',
      ram: '8 gb',
      storage: '128 gb',
      pricePaise: 1799900,
      taxPercent: 18,
      trackMode: 'unit',
      imei1: IMEI_B
    });

    expect(second.mergedExisting).toBe(true);
    expect(second.product.id).toBe(first.product.id);
    expect(second.product.stock_count).toBe(2);

    const third = saveProductWithStock({
      categoryId: mobileCat.id,
      brandId: realme.id,
      name: 'Realme Narzo 60',
      colour: 'Mars Orange',
      ram: '8 GB',
      storage: '128 GB',
      pricePaise: 1799900,
      taxPercent: 18,
      trackMode: 'unit',
      imei1: IMEI_C
    });
    expect(third.product.stock_count).toBe(3);

    // Duplicate IMEI should mention the owning product
    expect(() =>
      saveProductWithStock({
        categoryId: mobileCat.id,
        brandId: realme.id,
        name: 'Realme 12',
        colour: 'Blue',
        ram: '6 GB',
        storage: '128 GB',
        pricePaise: 1499900,
        taxPercent: 18,
        trackMode: 'unit',
        imei1: IMEI_A
      })
    ).toThrow(/Realme Narzo 60/i);

    // Invalid Luhn IMEI rejected
    expect(() =>
      saveProductWithStock({
        categoryId: mobileCat.id,
        brandId: realme.id,
        name: 'Realme 12',
        colour: 'Blue',
        pricePaise: 1499900,
        taxPercent: 18,
        trackMode: 'unit',
        imei1: '354928590167743'
      })
    ).toThrow();

    // Cannot archive product with stock > 0
    expect(() => archiveProduct(first.product.id)).toThrow(/still in stock/i);

    // Edit in-stock IMEI & delete in-stock unit
    const units = listStockItemsByProduct(first.product.id);
    expect(units).toHaveLength(3);
    const updatedUnit = updateStockItem({ id: units[0].id, imei1: IMEI_D });
    expect(updatedUnit.imei1).toBe(IMEI_D);

    deleteStockItem(units[0].id);
    expect(getProductById(first.product.id)?.stock_count).toBe(2);

    // Update product price for future bills
    const updatedProduct = updateProduct({
      id: first.product.id,
      name: 'Realme Narzo 60',
      colour: 'Mars Orange',
      ram: '8 GB',
      storage: '128 GB',
      pricePaise: 1699900,
      taxPercent: 18,
      lowStockLimit: 2
    });
    expect(updatedProduct.price).toBe(1699900);
  });

  it('supports quantity-tracked and serial-tracked accessories and global IMEI/product search', () => {
    const cats = listActiveCategories();
    const chargers = cats.find((c) => c.name === 'Chargers')!;

    // Quantity-tracked accessory merges stock quantity
    const q1 = saveProductWithStock({
      categoryId: chargers.id,
      name: '33W USB-C Adapter',
      colour: 'White',
      pricePaise: 120000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 5
    });
    expect(q1.product.stock_count).toBe(5);

    const q2 = saveProductWithStock({
      categoryId: chargers.id,
      name: '33W USB-C Adapter',
      colour: 'White',
      pricePaise: 120000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 3
    });
    expect(q2.mergedExisting).toBe(true);
    expect(q2.product.stock_count).toBe(8);

    // Serial-tracked accessory
    const s1 = saveProductWithStock({
      categoryId: chargers.id,
      name: '65W GaN Charger',
      colour: 'Black',
      pricePaise: 249900,
      taxPercent: 18,
      trackMode: 'unit',
      serialNo: 'SN-GAN-001'
    });
    expect(s1.product.stock_count).toBe(1);
    expect(() =>
      saveProductWithStock({
        categoryId: chargers.id,
        name: 'Other Charger',
        pricePaise: 99900,
        taxPercent: 18,
        trackMode: 'unit',
        serialNo: 'SN-GAN-001'
      })
    ).toThrow(/65W GaN Charger/i);

    // Search by S/N and product name
    const bySerial = searchInventory('SN-GAN-001');
    expect(bySerial).toHaveLength(1);
    expect(bySerial[0].matched_serial_no).toBe('SN-GAN-001');

    const byName = searchInventory('USB-C');
    expect(byName.some((r) => r.id === q1.product.id)).toBe(true);

    expect(listProductsByCategory(chargers.id)).toHaveLength(2);
  });

  it('allows deleting an in-stock unit that was previously on a cancelled invoice', () => {
    const mobileCat = listActiveCategories().find((c) => c.name === 'Mobile Phones')!;
    const realme = listBrandsByCategory(mobileCat.id).find((b) => b.name === 'Realme')!;

    const created = saveProductWithStock({
      categoryId: mobileCat.id,
      brandId: realme.id,
      name: 'Realme C65',
      colour: 'Black',
      ram: '6 GB',
      storage: '128 GB',
      pricePaise: 1299900,
      taxPercent: 18,
      trackMode: 'unit',
      imei1: IMEI_A
    });
    const unit = listStockItemsByProduct(created.product.id)[0];

    const issued = issueInvoice({
      customer: { phone: '9876543210', name: 'Test Buyer', state: 'Bihar' },
      paymentMode: 'cash',
      lines: [
        {
          productId: created.product.id,
          stockItemId: unit.id,
          unitPricePaise: 1299900,
          taxPercent: 18,
          quantity: 1
        }
      ]
    });

    cancelInvoice({ invoiceId: issued.invoice.id, reason: 'Test bill cancelled' });

    // Unit is back in stock; deleting it must not fail with FK constraint
    deleteStockItem(unit.id);
    expect(listStockItemsByProduct(created.product.id)).toHaveLength(0);
    expect(getProductById(created.product.id)?.stock_count).toBe(0);

    // Undo delete: restore stock item & archive/restore product
    const restoredUnit = restoreStockItem({
      productId: created.product.id,
      imei1: unit.imei1,
      imei2: unit.imei2,
      serialNo: unit.serial_no
    });
    expect(restoredUnit.imei1).toBe(IMEI_A);
    expect(getProductById(created.product.id)?.stock_count).toBe(1);

    deleteStockItem(restoredUnit.id);
    archiveProduct(created.product.id);
    expect(getProductById(created.product.id)).toBeUndefined();
    const restoredProd = restoreProduct(created.product.id);
    expect(restoredProd.id).toBe(created.product.id);
  });

  it('lists customers with purchase stats, orders top buyers first, and filters by name/phone/address/city/state', () => {
    const mobileCat = listActiveCategories().find((c) => c.name === 'Mobile Phones')!;
    const realme = listBrandsByCategory(mobileCat.id).find((b) => b.name === 'Realme')!;

    const p1 = saveProductWithStock({
      categoryId: mobileCat.id,
      brandId: realme.id,
      name: 'Realme 13 Pro',
      colour: 'Gold',
      pricePaise: 2500000,
      taxPercent: 18,
      trackMode: 'unit',
      imei1: IMEI_A
    });
    const p2 = saveProductWithStock({
      categoryId: mobileCat.id,
      brandId: realme.id,
      name: 'Realme 13 Pro',
      colour: 'Gold',
      pricePaise: 2500000,
      taxPercent: 18,
      trackMode: 'unit',
      imei1: IMEI_B
    });
    const units = listStockItemsByProduct(p1.product.id);

    issueInvoice({
      customer: {
        name: 'Amit Sharma',
        phone: '9876543210',
        village: 'Basopatti Bazar',
        district: 'Madhubani',
        state: 'Bihar',
        pincode: '847225'
      },
      paymentMode: 'cash',
      lines: [{ productId: p1.product.id, stockItemId: units[0].id, unitPricePaise: 2500000, taxPercent: 18, quantity: 1 }]
    });

    const chargers = listActiveCategories().find((c) => c.type === 'accessory')!;
    const ch = saveProductWithStock({
      categoryId: chargers.id,
      name: 'Type-C Cable',
      pricePaise: 50000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 5
    });

    issueInvoice({
      customer: {
        name: 'Priya Verma',
        phone: '9123456789',
        village: 'Kankarbagh',
        district: 'Patna',
        state: 'Bihar',
        pincode: '800020'
      },
      paymentMode: 'upi',
      lines: [{ productId: ch.product.id, unitPricePaise: 50000, taxPercent: 18, quantity: 1 }]
    });

    const all = listCustomersWithStats();
    expect(all).toHaveLength(2);
    expect(all[0].name).toBe('Amit Sharma');
    expect(all[0].invoice_count).toBe(1);
    expect(all[0].total_spent).toBeGreaterThan(all[1].total_spent);

    expect(listCustomersWithStats('91234')[0].name).toBe('Priya Verma');
    expect(listCustomersWithStats('Basopatti')[0].name).toBe('Amit Sharma');
    expect(listCustomersWithStats('Patna')[0].name).toBe('Priya Verma');
    expect(listCustomersWithStats('Bihar')).toHaveLength(2);

    const page1 = queryCustomersPaginated({ page: 1, pageSize: 1 });
    expect(page1.totalCount).toBe(2);
    expect(page1.totalPages).toBe(2);
    expect(page1.rows).toHaveLength(1);
    expect(page1.rows[0].name).toBe('Amit Sharma');
    expect(page1.totalCustomersAll).toBe(2);
    expect(page1.topCustomers).toHaveLength(2);

    const page2 = queryCustomersPaginated({ page: 2, pageSize: 1 });
    expect(page2.rows).toHaveLength(1);
    expect(page2.rows[0].name).toBe('Priya Verma');

    const filtered = queryCustomersPaginated({ query: 'Patna', page: 1, pageSize: 50 });
    expect(filtered.totalCount).toBe(1);
    expect(filtered.rows[0].name).toBe('Priya Verma');
  });

  it('allows updating quantity on qty-tracked products and force-archiving products with in-stock units', () => {
    const otherCat = listActiveCategories().find((c) => c.name === 'Other Products')!;
    const nb = saveProductWithStock({
      categoryId: otherCat.id,
      name: 'Neckband Duplicate',
      colour: 'Black',
      pricePaise: 34500,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 3
    });
    expect(nb.product.stock_count).toBe(3);

    const updated = updateProduct({
      id: nb.product.id,
      name: 'Neckband Duplicate',
      colour: 'Black',
      pricePaise: 34500,
      taxPercent: 18,
      lowStockLimit: 2,
      quantity: 1
    });
    expect(updated.stock_count).toBe(1);

    // Force-archive clears remaining stock and hides product
    archiveProduct(nb.product.id, true);
    expect(getProductById(nb.product.id)).toBeUndefined();
  });

  it('allows branded accessory categories (e.g. Earbuds/Neckbands) to use Serial Number or Quantity without IMEI', () => {
    const earbudsCat = createCategory({ name: 'Earbuds', type: 'accessory', hasBrands: true });
    const boat = createBrand({ categoryId: earbudsCat.id, name: 'boAt' });

    const serialTracked = saveProductWithStock({
      categoryId: earbudsCat.id,
      brandId: boat.id,
      name: 'Airdopes 141',
      colour: 'Black',
      pricePaise: 129900,
      taxPercent: 18,
      trackMode: 'unit',
      serialNo: 'BOAT-SN-001'
    });
    expect(serialTracked.product.brand_name).toBe('boAt');
    expect(serialTracked.stockItem?.serial_no).toBe('BOAT-SN-001');
    expect(serialTracked.stockItem?.imei1).toBeNull();

    const qtyTracked = saveProductWithStock({
      categoryId: earbudsCat.id,
      brandId: boat.id,
      name: 'Rockerz 255',
      colour: 'Blue',
      pricePaise: 99900,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 5
    });
    expect(qtyTracked.product.stock_count).toBe(5);

    // Switch qty-tracked product to serial-number (unit) tracking -> quantity resets to 0
    const converted = updateProduct({
      id: qtyTracked.product.id,
      name: 'Rockerz 255',
      colour: 'Blue',
      pricePaise: 99900,
      taxPercent: 18,
      lowStockLimit: 2,
      trackMode: 'unit'
    });
    expect(converted.track_mode).toBe('unit');
    expect(converted.stock_count).toBe(0);

    // Can now add serial-numbered unit to it
    const withSn = saveProductWithStock({
      categoryId: earbudsCat.id,
      brandId: boat.id,
      name: 'Rockerz 255',
      colour: 'Blue',
      pricePaise: 99900,
      taxPercent: 18,
      trackMode: 'unit',
      serialNo: 'ROCK-SN-001'
    });
    expect(withSn.product.id).toBe(qtyTracked.product.id);
    expect(withSn.product.stock_count).toBe(1);
    expect(withSn.stockItem?.serial_no).toBe('ROCK-SN-001');
  });
});

