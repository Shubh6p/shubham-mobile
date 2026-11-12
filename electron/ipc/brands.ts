import { ipcMain } from 'electron';
import { listBrandsByCategory } from '../db/repositories/brands';

export function registerBrandIpc(): void {
  ipcMain.handle('brands:listByCategory', (_event, categoryId: number) => {
    return listBrandsByCategory(categoryId);
  });
}

