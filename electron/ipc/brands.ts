import { ipcMain } from 'electron';
import { archiveBrand, createBrand, listBrandsByCategory, restoreBrand } from '../db/repositories/brands';
import { triggerAutoBackup } from '../services/backup';

export function registerBrandIpc(): void {
  ipcMain.handle('brands:listByCategory', (_event, categoryId: number) => {
    return listBrandsByCategory(categoryId);
  });

  ipcMain.handle('brands:create', (_event, input: { categoryId: number; name: string }) => {
    const res = createBrand(input);
    triggerAutoBackup();
    return res;
  });

  ipcMain.handle('brands:archive', (_event, brandId: number) => {
    archiveBrand(brandId);
    triggerAutoBackup();
  });

  ipcMain.handle('brands:restore', (_event, brandId: number) => {
    const res = restoreBrand(brandId);
    triggerAutoBackup();
    return res;
  });
}
