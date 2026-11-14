import { app, dialog, ipcMain } from 'electron';
import {
  clearShopLogo,
  getAllSettings,
  getShopLogoDataUrl,
  saveSettings,
  saveShopLogoFile,
  type SettingsUpdateInput
} from '../db/repositories/settings';
import { triggerAutoBackup } from '../services/backup';

export function registerSettingsIpc(): void {
  ipcMain.handle('settings:getAll', () => {
    return getAllSettings();
  });

  ipcMain.handle('settings:save', (_event, input: SettingsUpdateInput) => {
    const res = saveSettings(input);
    triggerAutoBackup();
    return res;
  });

  ipcMain.handle('settings:getLogoDataUrl', () => {
    return getShopLogoDataUrl();
  });

  ipcMain.handle('settings:uploadLogo', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Select Shop Logo',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    });

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    saveShopLogoFile(result.filePaths[0], app.getPath('userData'));
    return getShopLogoDataUrl();
  });

  ipcMain.handle('settings:removeLogo', () => {
    clearShopLogo();
    return null;
  });
}
