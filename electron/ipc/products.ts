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
    return saveProductWithStock(input);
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
      }
    ) => {
      return updateProduct(input);
    }
  );

  ipcMain.handle('products:archive', (_event, productId: number) => {
    archiveProduct(productId);
  });

  ipcMain.handle('products:restore', (_event, productId: number) => {
    return restoreProduct(productId);
  });
}

