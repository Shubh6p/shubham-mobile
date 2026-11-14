import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDatabase, openDatabase } from '../electron/db/connection';
import { runMigrationsAndSeed } from '../electron/db/migrator';
import { listActiveCategories } from '../electron/db/repositories/categories';
import { getInvoiceById } from '../electron/db/repositories/invoices';
import { saveProductWithStock } from '../electron/db/repositories/products';
import { saveSettings } from '../electron/db/repositories/settings';
import {
  archiveCorruptDatabase,
  backupDatabaseToFile,
  checkExistingDatabaseHealth,
  formatBackupFilename,
  listAutoBackups,
  restoreDatabaseFromBackup,
  runDailyAutoBackup,
  validateBackupFile
} from '../electron/lib/backupEngine';
import { issueInvoice } from '../electron/services/billing';

describe('Phase 7 Data Safety: Backup, Restore, Auto-Backup Retention & Corrupt DB Detection', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    closeDatabase();
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  function makeTempDir(prefix = 'shop-backup-') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  it('creates valid backup, deletes DB, restores backup, and recovers all data intact', async () => {
    const tmpDir = makeTempDir();
    const dbPath = path.join(tmpDir, 'shop.db');
    const backupDir = path.join(tmpDir, 'backups');
    const backupPath = path.join(backupDir, formatBackupFilename(new Date('2026-11-12T13:15:00')));
    expect(path.basename(backupPath)).toBe('shop-backup-20261112-1315.db');

    const db = openDatabase(dbPath);
    runMigrationsAndSeed(db, path.resolve(__dirname, '..', 'electron', 'db', 'migrations'));

    saveSettings({
      shop_name: 'SHUBHAM MOBILE',
      shop_address: 'Bus Stand, Basopatti, Madhubani, Bihar 847225',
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

    const accCat = listActiveCategories().find((c) => c.type === 'accessory')!;
    const charger = saveProductWithStock({
      categoryId: accCat.id,
      name: 'Fast Charger 33W',
      pricePaise: 100000,
      taxPercent: 18,
      trackMode: 'quantity',
      quantity: 10
    });

    const issued = issueInvoice({
      customer: { name: 'Backup Test Buyer', phone: '9876543210', district: 'Madhubani', state: 'Bihar' },
      lines: [{ productId: charger.product.id, unitPricePaise: 100000, taxPercent: 18, quantity: 2 }],
      paymentMode: 'upi'
    });

    await backupDatabaseToFile(db, backupPath);

    const validation = validateBackupFile(backupPath);
    expect(validation.valid).toBe(true);
    expect(validation.schemaVersion).toBe(3);

    // Simulate deleting the live database completely
    closeDatabase();
    fs.rmSync(dbPath, { force: true });
    fs.rmSync(`${dbPath}-wal`, { force: true });
    fs.rmSync(`${dbPath}-shm`, { force: true });
    expect(fs.existsSync(dbPath)).toBe(false);

    // Restore backup
    const restoreRes = restoreDatabaseFromBackup({
      backupFilePath: backupPath,
      targetDbPath: dbPath,
      safetyDir: backupDir,
      closeActiveDb: closeDatabase
    });
    expect(restoreRes.schemaVersion).toBe(3);
    expect(restoreRes.safetyCopyPath).toBeNull(); // Target DB was deleted

    // Reopen and verify all data returned
    openDatabase(dbPath);
    const recoveredInvoice = getInvoiceById(issued.invoice.id);
    expect(recoveredInvoice).not.toBeNull();
    expect(recoveredInvoice!.invoice.invoice_no).toBe(issued.invoice.invoice_no);
    expect(recoveredInvoice!.invoice.grand_total).toBe(200000);
  });

  it('rejects invalid or foreign SQLite files before touching live database and creates safety copy on overwrite', async () => {
    const tmpDir = makeTempDir();
    const dbPath = path.join(tmpDir, 'shop.db');
    const safetyDir = path.join(tmpDir, 'safety');

    const db = openDatabase(dbPath);
    runMigrationsAndSeed(db, path.resolve(__dirname, '..', 'electron', 'db', 'migrations'));
    const goodBackup = path.join(tmpDir, 'good.db');
    await backupDatabaseToFile(db, goodBackup);

    // 1. Plain text garbage file
    const garbageFile = path.join(tmpDir, 'not-a-db.db');
    fs.writeFileSync(garbageFile, 'definitely not sqlite', 'utf8');
    expect(validateBackupFile(garbageFile).valid).toBe(false);

    // 2. Valid SQLite DB missing our tables
    const foreignDbPath = path.join(tmpDir, 'foreign.db');
    const foreignDb = new Database(foreignDbPath);
    foreignDb.exec('CREATE TABLE random_stuff (id INTEGER PRIMARY KEY);');
    foreignDb.close();
    const foreignCheck = validateBackupFile(foreignDbPath);
    expect(foreignCheck.valid).toBe(false);
    expect(foreignCheck.error).toContain('Not a valid Shubham Mobile database backup');

    // 3. Restoring valid backup over existing DB creates a safety copy first
    const restoreRes = restoreDatabaseFromBackup({
      backupFilePath: goodBackup,
      targetDbPath: dbPath,
      safetyDir,
      closeActiveDb: closeDatabase
    });
    expect(restoreRes.safetyCopyPath).not.toBeNull();
    expect(fs.existsSync(restoreRes.safetyCopyPath!)).toBe(true);
  });

  it('creates daily auto-backups and prunes old auto-backups beyond the newest 30', async () => {
    const tmpDir = makeTempDir();
    const dbPath = path.join(tmpDir, 'shop.db');
    const autoDir = path.join(tmpDir, 'ShopBackups');
    fs.mkdirSync(autoDir, { recursive: true });

    const db = openDatabase(dbPath);
    runMigrationsAndSeed(db, path.resolve(__dirname, '..', 'electron', 'db', 'migrations'));

    // Seed 31 older daily auto-backups
    for (let day = 1; day <= 31; day++) {
      const dd = String(day).padStart(2, '0');
      fs.writeFileSync(path.join(autoDir, `shop-autobackup-202610${dd}.db`), 'dummy', 'utf8');
    }

    const res1 = await runDailyAutoBackup(db, autoDir, new Date('2026-11-12T09:00:00'), 30);
    expect(res1.created).toBe(true);
    expect(res1.prunedCount).toBe(2); // 31 + 1 = 32 -> 2 oldest deleted, 30 kept

    const remaining = fs.readdirSync(autoDir).filter((f) => f.startsWith('shop-autobackup-'));
    expect(remaining).toHaveLength(30);
    expect(remaining).toContain('shop-autobackup-20261112.db');
    expect(remaining).not.toContain('shop-autobackup-20261001.db');
    expect(remaining).not.toContain('shop-autobackup-20261002.db');

    // Second run same day is idempotent
    const res2 = await runDailyAutoBackup(db, autoDir, new Date('2026-11-12T18:00:00'), 30);
    expect(res2.created).toBe(false);

    const listed = listAutoBackups(autoDir);
    expect(listed.length).toBeGreaterThanOrEqual(30);
  });

  it('detects corrupt DB on startup health check and archives it safely on reset', () => {
    const tmpDir = makeTempDir();
    const dbPath = path.join(tmpDir, 'shop.db');
    const safetyDir = path.join(tmpDir, 'safety');

    fs.writeFileSync(dbPath, 'CORRUPT_HEADER_BYTES_123456', 'utf8');
    const health = checkExistingDatabaseHealth(dbPath);
    expect(health.ok).toBe(false);

    const archived = archiveCorruptDatabase({
      targetDbPath: dbPath,
      safetyDir,
      closeActiveDb: closeDatabase
    });
    expect(archived.safetyCopyPath).not.toBeNull();
    expect(fs.existsSync(archived.safetyCopyPath!)).toBe(true);
    expect(fs.existsSync(dbPath)).toBe(false);
  });
});

