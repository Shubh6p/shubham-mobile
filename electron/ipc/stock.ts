import { ipcMain } from 'electron';
import {
  deleteStockItem,
  listStockItemsByProduct,
  restoreStockItem,
  updateStockItem
} from '../db/repositories/stock';
import { triggerAutoBackup } from '../services/backup';

export function registerStockIpc(): void {
  ipcMain.handle('stock:listByProduct', (_event, productId: number) => {
    return listStockItemsByProduct(productId);
  });

  ipcMain.handle(
    'stock:update',
    (_event, input: { id: number; imei1?: string; imei2?: string; serialNo?: string }) => {
      const res = updateStockItem(input);
      triggerAutoBackup();
      return res;
    }
  );

  ipcMain.handle('stock:delete', (_event, stockItemId: number) => {
    deleteStockItem(stockItemId);
    triggerAutoBackup();
  });

  ipcMain.handle(
    'stock:restore',
    (_event, input: { productId: number; imei1?: string | null; imei2?: string | null; serialNo?: string | null }) => {
      const res = restoreStockItem(input);
      triggerAutoBackup();
      return res;
    }
  );
}

