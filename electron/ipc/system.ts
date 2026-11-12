import { app, ipcMain } from 'electron';
import { getDb, getDbPath } from '../db/connection';

export function registerSystemIpc(): void {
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

