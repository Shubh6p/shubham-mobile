import { BrowserWindow, ipcMain } from 'electron';
import { getInvoiceById } from '../db/repositories/invoices';
import { issueInvoice, type IssueInvoiceInput } from '../services/billing';
import { printInvoice, saveInvoicePdf } from '../services/print';

export function registerInvoiceIpc(): void {
  ipcMain.handle('invoices:issue', (_event, input: IssueInvoiceInput) => {
    return issueInvoice(input);
  });

  ipcMain.handle('invoices:getById', (_event, invoiceId: number) => {
    return getInvoiceById(invoiceId);
  });

  ipcMain.handle('invoices:print', (_event, invoiceId: number) => {
    return printInvoice(invoiceId);
  });

  ipcMain.handle('invoices:savePdf', (event, invoiceId: number) => {
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    return saveInvoicePdf(invoiceId, parentWindow);
  });
}
