import { ipcMain } from 'electron';
import {
  findCustomerByPhone,
  upsertCustomer,
  type CustomerUpsertInput
} from '../db/repositories/customers';

export function registerCustomerIpc(): void {
  ipcMain.handle('customers:findByPhone', (_event, phone: string) => {
    return findCustomerByPhone(phone) ?? null;
  });

  ipcMain.handle('customers:upsert', (_event, input: CustomerUpsertInput) => {
    return upsertCustomer(input);
  });
}

