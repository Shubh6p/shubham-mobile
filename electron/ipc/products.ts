import { ipcMain } from 'electron';
import {
  archiveProduct,
  listProductsByCategory,
  restoreProduct,
  saveProductWithStock,
  searchInventory,
  updateProduct,
  type SaveProductInput
} from '../db/repositories/products';
import { triggerAutoBackup } from '../services/backup';

export function registerProductIpc(): void {
  ipcMain.handle(
    'products:listByCategory',
    (_event, params: { categoryId: number; brandId?: number | null }) => {
      return listProductsByCategory(params.categoryId, params.brandId);
    }
  );

  ipcMain.handle('products:search', (_event, query: string) => {
    return searchInventory(query);
  });

  ipcMain.handle('products:save', (_event, input: SaveProductInput) => {
    const res = saveProductWithStock(input);
    triggerAutoBackup();
    return res;
  });

  ipcMain.handle(
    'products:update',
    (
      _event,
      input: {
        id: number;
        name: string;
        colour?: string;
        ram?: string;
        storage?: string;
        pricePaise: number;
        taxPercent: number;
        lowStockLimit: number;
        quantity?: number;
        trackMode?: 'unit' | 'quantity';
      }
    ) => {
      const res = updateProduct(input);
      triggerAutoBackup();
      return res;
    }
  );

  ipcMain.handle('products:archive', (_event, productId: number, force = false) => {
    archiveProduct(productId, Boolean(force));
    triggerAutoBackup();
  });

  ipcMain.handle('products:restore', (_event, productId: number) => {
    const res = restoreProduct(productId);
    triggerAutoBackup();
    return res;
  });
}

