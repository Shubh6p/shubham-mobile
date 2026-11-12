import { ipcMain } from 'electron';
import { listActiveCategories } from '../db/repositories/categories';

export function registerCategoryIpc(): void {
  ipcMain.handle('categories:list', () => {
    return listActiveCategories();
  });
}

