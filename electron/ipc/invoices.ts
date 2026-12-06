import { BrowserWindow, ipcMain } from 'electron';
import { getInvoiceById, querySales, type SalesFilterInput } from '../db/repositories/invoices';
import { cancelInvoice, deleteInvoice, issueInvoice, updateInvoice, type IssueInvoiceInput, type UpdateInvoiceInput } from '../services/billing';
import { exportSalesCsv, printInvoice, saveInvoicePdf } from '../services/print';
import { triggerAutoBackup } from '../services/backup';

export function registerInvoiceIpc(): void {
  ipcMain.handle('invoices:issue', (_event, input: IssueInvoiceInput) => {
    const res = issueInvoice(input);
    triggerAutoBackup();
    return res;
  });

  ipcMain.handle('invoices:update', (_event, input: UpdateInvoiceInput) => {
    const res = updateInvoice(input);
    triggerAutoBackup();
    return res;
  });

  ipcMain.handle('invoices:getById', (_event, invoiceId: number) => {
    return getInvoiceById(invoiceId);
  });

  ipcMain.handle('invoices:listSales', (_event, filter: SalesFilterInput) => {
    return querySales(filter);
  });

  ipcMain.handle('invoices:cancel', (_event, input: { invoiceId: number; reason: string }) => {
    const res = cancelInvoice(input);
    triggerAutoBackup();
    return res;
  });

  ipcMain.handle('invoices:delete', (_event, invoiceId: number) => {
    const res = deleteInvoice(invoiceId);
    triggerAutoBackup();
    return res;
  });

  ipcMain.handle('invoices:print', (_event, invoiceId: number, pageSize?: 'a4' | 'a5' | 'letter') => {
    return printInvoice(invoiceId, pageSize);
  });

  ipcMain.handle('invoices:savePdf', (event, invoiceId: number, pageSize?: 'a4' | 'a5' | 'letter') => {
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    return saveInvoicePdf(invoiceId, parentWindow, pageSize);
  });

  ipcMain.handle('invoices:exportCsv', (event, filter: SalesFilterInput) => {
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    return exportSalesCsv(filter, parentWindow);
  });
}

