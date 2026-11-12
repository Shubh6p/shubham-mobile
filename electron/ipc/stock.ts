import { ipcMain } from 'electron';
import { deleteStockItem, listStockItemsByProduct, updateStockItem } from '../db/repositories/stock';

export function registerStockIpc(): void {
  ipcMain.handle('stock:listByProduct', (_event, productId: number) => {
    return listStockItemsByProduct(productId);
  });

  ipcMain.handle(
    'stock:update',
    (_event, input: { id: number; imei1?: string; imei2?: string; serialNo?: string }) => {
      return updateStockItem(input);
    }
  );

  ipcMain.handle('stock:delete', (_event, stockItemId: number) => {
    deleteStockItem(stockItemId);
  });
}

