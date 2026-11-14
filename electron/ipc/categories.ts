import { ipcMain } from 'electron';
import {
  archiveCategory,
  createCategory,
  listActiveCategories,
  restoreCategory
} from '../db/repositories/categories';
import { triggerAutoBackup } from '../services/backup';

export function registerCategoryIpc(): void {
  ipcMain.handle('categories:list', () => {
    return listActiveCategories();
  });

  ipcMain.handle(
    'categories:create',
    (_event, input: { name: string; type?: 'accessory' | 'other'; hasBrands?: boolean }) => {
      const res = createCategory(input);
      triggerAutoBackup();
      return res;
    }
  );

  ipcMain.handle('categories:archive', (_event, categoryId: number) => {
    archiveCategory(categoryId);
    triggerAutoBackup();
  });

  ipcMain.handle('categories:restore', (_event, categoryId: number) => {
    const res = restoreCategory(categoryId);
    triggerAutoBackup();
    return res;
  });
}
