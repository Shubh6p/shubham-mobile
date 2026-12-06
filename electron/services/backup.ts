import { app, BrowserWindow, dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { closeDatabase, getDb } from '../db/connection';
import {
  archiveCorruptDatabase,
  backupDatabaseToFile,
  formatBackupFilename,
  listAutoBackups,
  restoreDatabaseFromBackup,
  runDailyAutoBackup,
  validateBackupFile,
  type AutoBackupEntry
} from '../lib/backupEngine';

export function getAutoBackupsDir(): string {
  try {
    const db = getDb();
    if (db) {
      const row = db.prepare("SELECT value FROM settings WHERE key = 'auto_backup_dir'").get() as
        | { value: string | null }
        | undefined;
      if (row?.value && row.value.trim().length > 0) {
        const customDir = row.value.trim();
        fs.mkdirSync(customDir, { recursive: true });
        return customDir;
      }
    }
  } catch {
    // Fallback if DB not ready or settings query fails
  }
  return path.join(app.getPath('documents'), 'ShopBackups');
}

export function setAutoBackupsDir(newDir: string): string {
  const trimmed = newDir.trim();
  fs.mkdirSync(trimmed, { recursive: true });
  const db = getDb();
  db.prepare(`
    INSERT INTO settings (key, value)
    VALUES ('auto_backup_dir', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(trimmed);
  triggerAutoBackup();
  return trimmed;
}

export async function selectBackupDirectory(
  parentWindow?: BrowserWindow | null
): Promise<{ canceled: boolean; dirPath: string | null }> {
  const currentDir = getAutoBackupsDir();
  const options: Electron.OpenDialogOptions = {
    title: 'Select Backup Folder (e.g. D:\\ShopBackups)',
    defaultPath: currentDir,
    properties: ['openDirectory', 'createDirectory']
  };

  const result = parentWindow
    ? await dialog.showOpenDialog(parentWindow, options)
    : await dialog.showOpenDialog(options);

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true, dirPath: null };
  }

  const selectedPath = result.filePaths[0];
  setAutoBackupsDir(selectedPath);
  return { canceled: false, dirPath: selectedPath };
}

export async function backupNow(
  parentWindow?: BrowserWindow | null
): Promise<{ canceled: boolean; filePath: string | null }> {
  const defaultDir = getAutoBackupsDir();
  const defaultPath = path.join(defaultDir, formatBackupFilename());

  const options: Electron.SaveDialogOptions = {
    title: 'Backup Shop Database',
    defaultPath,
    filters: [{ name: 'SQLite Database Backup', extensions: ['db'] }]
  };

  const result = parentWindow
    ? await dialog.showSaveDialog(parentWindow, options)
    : await dialog.showSaveDialog(options);

  if (result.canceled || !result.filePath) {
    return { canceled: true, filePath: null };
  }

  await backupDatabaseToFile(getDb(), result.filePath);
  return { canceled: false, filePath: result.filePath };
}

export async function chooseAndValidateRestoreFile(parentWindow?: BrowserWindow | null): Promise<{
  canceled: boolean;
  filePath: string | null;
  valid: boolean;
  schemaVersion: number;
  error?: string;
}> {
  const options: Electron.OpenDialogOptions = {
    title: 'Select Backup File to Restore',
    defaultPath: getAutoBackupsDir(),
    properties: ['openFile'],
    filters: [{ name: 'SQLite Database Backup', extensions: ['db'] }]
  };

  const result = parentWindow
    ? await dialog.showOpenDialog(parentWindow, options)
    : await dialog.showOpenDialog(options);

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true, filePath: null, valid: false, schemaVersion: 0 };
  }

  const filePath = result.filePaths[0];
  const validation = validateBackupFile(filePath);
  return {
    canceled: false,
    filePath,
    valid: validation.valid,
    schemaVersion: validation.schemaVersion,
    error: validation.error
  };
}

let autoBackupTimeout: NodeJS.Timeout | null = null;
let lastAutoBackupTimestamp: string | null = null;

export function triggerAutoBackup(): void {
  if (autoBackupTimeout) {
    clearTimeout(autoBackupTimeout);
  }
  autoBackupTimeout = setTimeout(() => {
    autoBackupTimeout = null;
    const db = getDb();
    if (!db) return;
    const now = new Date();
    const backupsDir = getAutoBackupsDir();
    runDailyAutoBackup(db, backupsDir, now, 30, true)
      .then(() => {
        lastAutoBackupTimestamp = now.toISOString();
      })
      .catch((err) => {
        console.error('Triggered auto-backup failed:', err);
      });
  }, 1000); // 1 second debounce
}

export function getBackupOverview(): {
  autoBackupDir: string;
  autoBackups: AutoBackupEntry[];
  lastAutoBackupTime: string | null;
} {
  const dir = getAutoBackupsDir();
  const backups = listAutoBackups(dir);
  const latestBackupTime = backups.length > 0 ? backups[0].modifiedAt : null;
  return {
    autoBackupDir: dir,
    autoBackups: backups,
    lastAutoBackupTime: lastAutoBackupTimestamp || latestBackupTime
  };
}

export async function performAutoBackupOnStartup(): Promise<void> {
  try {
    const now = new Date();
    await runDailyAutoBackup(getDb(), getAutoBackupsDir(), now, 30);
    lastAutoBackupTimestamp = now.toISOString();
  } catch (err) {
    console.error('Daily auto-backup failed:', err);
  }
}

export function performRestoreAndRelaunch(
  backupFilePath: string,
  targetDbPath: string
): { safetyCopyPath: string | null; schemaVersion: number } {
  const result = restoreDatabaseFromBackup({
    backupFilePath,
    targetDbPath,
    safetyDir: getAutoBackupsDir(),
    closeActiveDb: closeDatabase
  });

  setTimeout(() => {
    app.relaunch();
    app.exit(0);
  }, 150);

  return result;
}

export function resetCorruptDatabaseAndRelaunch(targetDbPath: string): {
  safetyCopyPath: string | null;
} {
  const result = archiveCorruptDatabase({
    targetDbPath,
    safetyDir: getAutoBackupsDir(),
    closeActiveDb: closeDatabase
  });

  setTimeout(() => {
    app.relaunch();
    app.exit(0);
  }, 150);

  return result;
}
