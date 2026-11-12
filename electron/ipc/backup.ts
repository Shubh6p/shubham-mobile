import { BrowserWindow, ipcMain } from 'electron';
import {
  backupNow,
  chooseAndValidateRestoreFile,
  getBackupOverview,
  performRestoreAndRelaunch,
  resetCorruptDatabaseAndRelaunch
} from '../services/backup';
import { getStartupTargetDbPath } from './system';

export function registerBackupIpc(): void {
  ipcMain.handle('backup:getOverview', () => {
    return getBackupOverview();
  });

  ipcMain.handle('backup:backupNow', (event) => {
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    return backupNow(parentWindow);
  });

  ipcMain.handle('backup:chooseRestoreFile', (event) => {
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    return chooseAndValidateRestoreFile(parentWindow);
  });

  ipcMain.handle('backup:restoreFromFile', (_event, backupFilePath: string) => {
    return performRestoreAndRelaunch(backupFilePath, getStartupTargetDbPath());
  });

  ipcMain.handle('backup:resetCorruptDb', () => {
    return resetCorruptDatabaseAndRelaunch(getStartupTargetDbPath());
  });
}

