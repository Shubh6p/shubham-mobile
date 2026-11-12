import { app, ipcMain } from 'electron';
import path from 'node:path';
import { getDb, getDbPath } from '../db/connection';
import { getBackupOverview } from '../services/backup';

export interface StartupStatus {
  dbHealthy: boolean;
  dbError: string | null;
  dbPath: string;
}

let startupStatus: StartupStatus = {
  dbHealthy: true,
  dbError: null,
  dbPath: ''
};

export function setStartupStatus(status: StartupStatus): void {
  startupStatus = status;
}

export function getStartupTargetDbPath(): string {
  return startupStatus.dbPath || path.join(app.getPath('userData'), 'shop.db');
}

export function registerSystemIpc(): void {
  ipcMain.handle('system:getStartupStatus', () => {
    const overview = getBackupOverview();
    return {
      ...startupStatus,
      dbPath: getStartupTargetDbPath(),
      autoBackupDir: overview.autoBackupDir,
      autoBackups: overview.autoBackups
    };
  });

  ipcMain.handle('system:getAppInfo', () => {
    const db = getDb();
    const versionRow = db
      .prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_version')
      .get() as { version: number };

    return {
      appVersion: app.getVersion(),
      userDataPath: app.getPath('userData'),
      dbPath: getDbPath(),
      schemaVersion: versionRow.version
    };
  });
}
