import { BrowserWindow, ipcMain } from 'electron';
import { getInvoiceById, querySales, type SalesFilterInput } from '../db/repositories/invoices';
import { cancelInvoice, deleteInvoice, issueInvoice, type IssueInvoiceInput } from '../services/billing';
import { exportSalesCsv, printInvoice, saveInvoicePdf } from '../services/print';

export function registerInvoiceIpc(): void {
  ipcMain.handle('invoices:issue', (_event, input: IssueInvoiceInput) => {
    return issueInvoice(input);
  });

  ipcMain.handle('invoices:getById', (_event, invoiceId: number) => {
    return getInvoiceById(invoiceId);
  });

  ipcMain.handle('invoices:listSales', (_event, filter: SalesFilterInput) => {
    return querySales(filter);
  });

  ipcMain.handle('invoices:cancel', (_event, input: { invoiceId: number; reason: string }) => {
    return cancelInvoice(input);
  });

  ipcMain.handle('invoices:delete', (_event, invoiceId: number) => {
    return deleteInvoice(invoiceId);
  });

  ipcMain.handle('invoices:print', (_event, invoiceId: number) => {
    return printInvoice(invoiceId);
  });

  ipcMain.handle('invoices:savePdf', (event, invoiceId: number) => {
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    return saveInvoicePdf(invoiceId, parentWindow);
  });

  ipcMain.handle('invoices:exportCsv', (event, filter: SalesFilterInput) => {
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    return exportSalesCsv(filter, parentWindow);
  });
}

