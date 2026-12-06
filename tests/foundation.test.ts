import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDatabase, openDatabase } from '../electron/db/connection';
import { runMigrationsAndSeed } from '../electron/db/migrator';
import { listActiveCategories } from '../electron/db/repositories/categories';
import { listBrandsByCategory } from '../electron/db/repositories/brands';
import { calculateLineGst } from '../src/lib/gst';
import { isValidGstin, isValidImei, isValidPhone, isValidPincode } from '../src/lib/validators';

describe('Phase 1 Foundation: Database, Migrations & Seed', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    closeDatabase();
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it('creates shop.db with WAL mode, foreign keys, all tables, and idempotent seed data', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-app-test-'));
    tempDirs.push(tmpDir);
    const dbPath = path.join(tmpDir, 'shop.db');

    const db = openDatabase(dbPath);
    const migrationsDir = path.resolve(__dirname, '..', 'electron', 'db', 'migrations');
    const version = runMigrationsAndSeed(db, migrationsDir);

    expect(version).toBe(3);
    expect(fs.existsSync(dbPath)).toBe(true);
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(String(db.pragma('journal_mode', { simple: true })).toLowerCase()).toBe('wal');

    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>
    ).map((t) => t.name);

    expect(tables).toEqual(
      expect.arrayContaining([
        'schema_version',
        'categories',
        'brands',
        'products',
        'stock_items',
        'customers',
        'invoices',
        'invoice_items',
        'settings',
        'invoice_counters'
      ])
    );

    // Run a second time to verify idempotency
    const versionAfterRerun = runMigrationsAndSeed(db, migrationsDir);
    expect(versionAfterRerun).toBe(3);

    const categories = listActiveCategories();
    expect(categories.map((c) => c.name)).toEqual(['Mobile Phones', 'Chargers', 'Other Products']);

    const mobileCategory = categories.find((c) => c.name === 'Mobile Phones')!;
    expect(mobileCategory.has_brands).toBe(1);

    const brands = listBrandsByCategory(mobileCategory.id);
    expect(brands).toHaveLength(12);
    expect(brands.map((b) => b.name)).toEqual(
      expect.arrayContaining(['Realme', 'Redmi', 'Samsung', 'Vivo', 'Oppo', 'OnePlus', 'Apple', 'Poco'])
    );
  });
});

describe('Core Lib: GST and Validators', () => {
  it('extracts GST from 20,000.00 inclusive at 18% with strictly equal CGST and SGST', () => {
    const intra = calculateLineGst({
      unitPricePaise: 2000000,
      quantity: 1,
      taxPercent: 18,
      isInterState: false
    });
    expect(intra.cgstPaise).toBe(152543);
    expect(intra.sgstPaise).toBe(152543);
    expect(intra.cgstPaise).toBe(intra.sgstPaise);
    expect(intra.taxableValuePaise).toBe(1694914);
    expect(intra.taxAmountPaise).toBe(305086);
    expect(intra.igstPaise).toBe(0);
    expect(intra.lineTotalPaise).toBe(2000000);

    const inter = calculateLineGst({
      unitPricePaise: 2000000,
      quantity: 1,
      taxPercent: 18,
      isInterState: true
    });
    expect(inter.cgstPaise).toBe(0);
    expect(inter.sgstPaise).toBe(0);
    expect(inter.igstPaise).toBe(305085);
  });

  it('validates IMEI Luhn, phone, pincode, and GSTIN', () => {
    expect(isValidImei('354928590167742')).toBe(true);
    expect(isValidImei('354928590167743')).toBe(false);
    expect(isValidImei('12345')).toBe(false);
    expect(isValidPhone('9934072665')).toBe(true);
    expect(isValidPhone('1234567890')).toBe(false);
    expect(isValidPincode('847240')).toBe(true);
    expect(isValidPincode('047240')).toBe(false);
    expect(isValidGstin('10BDSPP7152G1ZF')).toBe(true);
    expect(isValidGstin('INVALID')).toBe(false);
  });
});

