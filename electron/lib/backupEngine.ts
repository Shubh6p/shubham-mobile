import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export const REQUIRED_SCHEMA_TABLES = [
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
] as const;

export interface BackupValidationResult {
  valid: boolean;
  schemaVersion: number;
  error?: string;
}

export interface AutoBackupEntry {
  fileName: string;
  filePath: string;
  sizeBytes: number;
  modifiedAt: string;
}

export function formatBackupFilename(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `shop-backup-${yyyy}${mm}${dd}-${hh}${min}.db`;
}

export function formatAutoBackupFilename(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `shop-autobackup-${yyyy}${mm}${dd}.db`;
}

export function validateBackupFile(backupFilePath: string): BackupValidationResult {
  if (!backupFilePath || !fs.existsSync(backupFilePath)) {
    return { valid: false, schemaVersion: 0, error: 'Selected backup file does not exist.' };
  }

  const stat = fs.statSync(backupFilePath);
  if (!stat.isFile() || stat.size === 0) {
    return { valid: false, schemaVersion: 0, error: 'Selected backup file is empty.' };
  }

  let testDb: Database.Database | null = null;
  try {
    testDb = new Database(backupFilePath, { readonly: true, fileMustExist: true });

    const integrity = testDb.pragma('quick_check(1)', { simple: true });
    if (String(integrity).toLowerCase() !== 'ok') {
      return {
        valid: false,
        schemaVersion: 0,
        error: `Backup failed SQLite integrity check (${String(integrity)}).`
      };
    }

    const tables = (
      testDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>
    ).map((r) => r.name);
    const tableSet = new Set(tables);

    const missing = REQUIRED_SCHEMA_TABLES.filter((t) => !tableSet.has(t));
    if (missing.length > 0) {
      return {
        valid: false,
        schemaVersion: 0,
        error: `Not a valid Shubham Mobile database backup (missing tables: ${missing.join(', ')}).`
      };
    }

    const versionRow = testDb
      .prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_version')
      .get() as { version: number };

    if (versionRow.version < 1) {
      return {
        valid: false,
        schemaVersion: 0,
        error: 'Backup database has an uninitialized schema version.'
      };
    }

    return { valid: true, schemaVersion: versionRow.version };
  } catch (err) {
    return {
      valid: false,
      schemaVersion: 0,
      error: err instanceof Error ? err.message : 'Unable to open backup as a SQLite database.'
    };
  } finally {
    if (testDb) {
      try {
        testDb.close();
      } catch {
        // Ignore close error on invalid file
      }
    }
  }
}

export function checkExistingDatabaseHealth(dbPath: string): { ok: boolean; error?: string } {
  if (!fs.existsSync(dbPath)) {
    return { ok: true };
  }

  const stat = fs.statSync(dbPath);
  if (stat.size === 0) {
    return { ok: false, error: 'Database file exists on disk but is empty (0 bytes).' };
  }

  let checkDb: Database.Database | null = null;
  try {
    checkDb = new Database(dbPath, { readonly: true, fileMustExist: true });
    const integrity = checkDb.pragma('integrity_check(1)', { simple: true });
    if (String(integrity).toLowerCase() !== 'ok') {
      return { ok: false, error: `SQLite integrity check failed: ${String(integrity)}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Database file is corrupted or unreadable.'
    };
  } finally {
    if (checkDb) {
      try {
        checkDb.close();
      } catch {
        // Ignore
      }
    }
  }
}

export async function backupDatabaseToFile(db: Database.Database, targetPath: string): Promise<void> {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  await db.backup(targetPath);
}

export async function runDailyAutoBackup(
  db: Database.Database,
  backupsDir: string,
  now: Date = new Date(),
  maxRetained: number = 30,
  force: boolean = false
): Promise<{ created: boolean; filePath: string; prunedCount: number }> {
  fs.mkdirSync(backupsDir, { recursive: true });
  const filename = formatAutoBackupFilename(now);
  const filePath = path.join(backupsDir, filename);

  let created = false;
  const fileExists = fs.existsSync(filePath) && fs.statSync(filePath).size > 0;
  if (!fileExists || force) {
    await backupDatabaseToFile(db, filePath);
    created = !fileExists;
  }

  const autoFiles = fs
    .readdirSync(backupsDir)
    .filter((name) => /^shop-autobackup-\d{8}\.db$/i.test(name))
    .sort((a, b) => b.localeCompare(a));

  let prunedCount = 0;
  for (const oldFile of autoFiles.slice(maxRetained)) {
    try {
      fs.unlinkSync(path.join(backupsDir, oldFile));
      prunedCount += 1;
    } catch {
      // Ignore unlink failure if locked
    }
  }

  return { created, filePath, prunedCount };
}

export function listAutoBackups(backupsDir: string): AutoBackupEntry[] {
  if (!fs.existsSync(backupsDir)) {
    return [];
  }

  return fs
    .readdirSync(backupsDir)
    .filter((name) => /^shop-(?:auto)?backup-.*\.db$/i.test(name))
    .map((fileName) => {
      const fullPath = path.join(backupsDir, fileName);
      const stat = fs.statSync(fullPath);
      return {
        fileName,
        filePath: fullPath,
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        mtimeMs: stat.mtimeMs
      };
    })
    .filter((entry) => entry.sizeBytes > 0)
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .map(({ mtimeMs: _mtimeMs, ...rest }) => rest);
}

function removeWalSidecars(dbPath: string): void {
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${dbPath}${suffix}`;
    if (fs.existsSync(sidecar)) {
      fs.unlinkSync(sidecar);
    }
  }
}

export function createSafetyCopyOfDatabase(
  targetDbPath: string,
  safetyDir: string,
  now: Date = new Date()
): string | null {
  if (!fs.existsSync(targetDbPath)) {
    return null;
  }
  fs.mkdirSync(safetyDir, { recursive: true });
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
  const safetyCopyPath = path.join(safetyDir, `shop-safety-${stamp}.db`);
  fs.copyFileSync(targetDbPath, safetyCopyPath);
  return safetyCopyPath;
}

export function restoreDatabaseFromBackup(params: {
  backupFilePath: string;
  targetDbPath: string;
  safetyDir: string;
  closeActiveDb: () => void;
  now?: Date;
}): { safetyCopyPath: string | null; schemaVersion: number } {
  const validation = validateBackupFile(params.backupFilePath);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid backup file.');
  }

  params.closeActiveDb();

  const safetyCopyPath = createSafetyCopyOfDatabase(
    params.targetDbPath,
    params.safetyDir,
    params.now
  );

  fs.mkdirSync(path.dirname(params.targetDbPath), { recursive: true });
  removeWalSidecars(params.targetDbPath);
  fs.copyFileSync(params.backupFilePath, params.targetDbPath);

  return { safetyCopyPath, schemaVersion: validation.schemaVersion };
}

export function archiveCorruptDatabase(params: {
  targetDbPath: string;
  safetyDir: string;
  closeActiveDb: () => void;
}): { safetyCopyPath: string | null } {
  params.closeActiveDb();
  const safetyCopyPath = createSafetyCopyOfDatabase(params.targetDbPath, params.safetyDir);
  removeWalSidecars(params.targetDbPath);
  if (fs.existsSync(params.targetDbPath)) {
    fs.unlinkSync(params.targetDbPath);
  }
  return { safetyCopyPath };
}

