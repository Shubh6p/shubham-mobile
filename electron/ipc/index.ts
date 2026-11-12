import { registerBackupIpc } from './backup';
import { registerBrandIpc } from './brands';
import { registerCategoryIpc } from './categories';
import { registerCustomerIpc } from './customers';
import { registerInvoiceIpc } from './invoices';
import { registerProductIpc } from './products';
import { registerSettingsIpc } from './settings';
import { registerStockIpc } from './stock';
import { registerSystemIpc } from './system';

export function registerAllIpc(): void {
  registerSystemIpc();
  registerBackupIpc();
  registerCategoryIpc();
  registerBrandIpc();
  registerProductIpc();
  registerStockIpc();
  registerCustomerIpc();
  registerInvoiceIpc();
  registerSettingsIpc();
}
