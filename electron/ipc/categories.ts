import { ipcMain } from 'electron';
import {
  archiveCategory,
  createCategory,
  listActiveCategories,
  restoreCategory
} from '../db/repositories/categories';

export function registerCategoryIpc(): void {
  ipcMain.handle('categories:list', () => {
    return listActiveCategories();
  });

  ipcMain.handle(
    'categories:create',
    (_event, input: { name: string; type?: 'accessory' | 'other'; hasBrands?: boolean }) => {
      return createCategory(input);
    }
  );

  ipcMain.handle('categories:archive', (_event, categoryId: number) => {
    archiveCategory(categoryId);
  });

  ipcMain.handle('categories:restore', (_event, categoryId: number) => {
    return restoreCategory(categoryId);
  });
}
