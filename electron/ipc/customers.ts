import { ipcMain } from 'electron';
import {
  deleteCustomer,
  findCustomerByPhone,
  listCustomersWithStats,
  queryCustomersPaginated,
  upsertCustomer,
  type CustomerUpsertInput
} from '../db/repositories/customers';
import { triggerAutoBackup } from '../services/backup';

export function registerCustomerIpc(): void {
  ipcMain.handle('customers:listWithStats', (_event, query?: string) => {
    return listCustomersWithStats(query);
  });

  ipcMain.handle(
    'customers:listPaginated',
    (_event, params?: { query?: string; page?: number; pageSize?: number }) => {
      return queryCustomersPaginated(params);
    }
  );

  ipcMain.handle('customers:findByPhone', (_event, phone: string) => {
    return findCustomerByPhone(phone) ?? null;
  });

  ipcMain.handle('customers:upsert', (_event, input: CustomerUpsertInput) => {
    const res = upsertCustomer(input);
    triggerAutoBackup();
    return res;
  });

  ipcMain.handle('customers:delete', (_event, customerId: number) => {
    const res = deleteCustomer(customerId);
    triggerAutoBackup();
    return res;
  });
}

