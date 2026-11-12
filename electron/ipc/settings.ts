import { ipcMain } from 'electron';
import { getAllSettings } from '../db/repositories/settings';

export function registerSettingsIpc(): void {
  ipcMain.handle('settings:getAll', () => {
    return getAllSettings();
  });
}

