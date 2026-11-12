import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, openDatabase } from '../electron/db/connection';
import { runMigrationsAndSeed } from '../electron/db/migrator';
import {
  clearShopLogo,
  getAllSettings,
  getShopLogoDataUrl,
  saveSettings,
  saveShopLogoFile
} from '../electron/db/repositories/settings';

describe('Phase 3: Settings Repository & Validation', () => {
  const tempDirs: string[] = [];
  let userDataDir = '';

  beforeEach(() => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-settings-test-'));
    tempDirs.push(tmpDir);
    userDataDir = tmpDir;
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

  it('seeds Shubham Mobile shop profile defaults and saves validated updates', () => {
    const initial = getAllSettings();
    expect(initial.shop_name).toBe('SHUBHAM MOBILE');
    expect(initial.gstin).toBe('10BDSPP7152G1ZF');
    expect(initial.shop_phone).toBe('9934072665');
    expect(initial.shop_state).toBe('Bihar');
    expect(initial.shop_address).toContain('847225');
    expect(initial.terms_text).toContain('authorised service centre');

    const updated = saveSettings({
      shop_name: 'SHUBHAM MOBILE',
      shop_address: 'Bus Stand, Basopatti, Madhubani - 847225',
      shop_phone: '9934072665',
      shop_state: 'Bihar',
      gstin: '10bdspp7152g1zf',
      invoice_prefix: 'SM',
      default_tax_percent: 18,
      default_payment_mode: 'upi',
      low_stock_default: 3,
      terms_text: 'Goods Once Sold Will Not Be Taken Back.',
      bill_footer_note: 'Visit again!'
    });

    expect(updated.gstin).toBe('10BDSPP7152G1ZF');
    expect(updated.invoice_prefix).toBe('SM');
    expect(updated.default_payment_mode).toBe('upi');
    expect(updated.low_stock_default).toBe('3');
    expect(getAllSettings().invoice_prefix).toBe('SM');
  });

  it('rejects invalid GSTIN and invalid phone numbers', () => {
    expect(() =>
      saveSettings({
        shop_name: 'Test Shop',
        shop_address: 'Basopatti',
        shop_phone: '1234567890',
        shop_state: 'Bihar',
        gstin: '10BDSPP7152G1ZF',
        invoice_prefix: 'INV',
        default_tax_percent: 18,
        default_payment_mode: 'cash',
        low_stock_default: 2
      })
    ).toThrow(/Phone/i);

    expect(() =>
      saveSettings({
        shop_name: 'Test Shop',
        shop_address: 'Basopatti',
        shop_phone: '9934072665',
        shop_state: 'Bihar',
        gstin: 'INVALID-GSTIN',
        invoice_prefix: 'INV',
        default_tax_percent: 18,
        default_payment_mode: 'cash',
        low_stock_default: 2
      })
    ).toThrow(/GSTIN/i);
  });

  it('copies shop logo into userData, returns base64 data URL, and removes it cleanly', () => {
    const srcLogo = path.join(userDataDir, 'sample.png');
    fs.writeFileSync(srcLogo, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

    const savedPath = saveShopLogoFile(srcLogo, userDataDir);
    expect(fs.existsSync(savedPath)).toBe(true);

    const dataUrl = getShopLogoDataUrl();
    expect(dataUrl).toMatch(/^data:image\/png;base64,/);

    clearShopLogo();
    expect(getShopLogoDataUrl()).toBeNull();
    expect(getAllSettings().logo_path).toBe('');
  });
});

