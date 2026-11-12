import { ipcMain } from 'electron';
import { archiveBrand, createBrand, listBrandsByCategory, restoreBrand } from '../db/repositories/brands';

export function registerBrandIpc(): void {
  ipcMain.handle('brands:listByCategory', (_event, categoryId: number) => {
    return listBrandsByCategory(categoryId);
  });

  ipcMain.handle('brands:create', (_event, input: { categoryId: number; name: string }) => {
    return createBrand(input);
  });

  ipcMain.handle('brands:archive', (_event, brandId: number) => {
    archiveBrand(brandId);
  });

  ipcMain.handle('brands:restore', (_event, brandId: number) => {
    return restoreBrand(brandId);
  });
}
