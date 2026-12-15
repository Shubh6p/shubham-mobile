import { app, BrowserWindow, dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  getInvoiceById,
  listAllFilteredSalesForExport,
  type SalesFilterInput
} from '../db/repositories/invoices';
import { getShopLogoDataUrl } from '../db/repositories/settings';
import { buildSalesCsv } from '../lib/csv';
import { buildInvoiceHtml, type InvoicePageSize } from '../lib/invoiceTemplate';

function sanitizeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, '-');
}

function getElectronPageSize(size?: InvoicePageSize): 'A4' | 'A5' | 'Letter' {
  if (size === 'a5') return 'A5';
  if (size === 'letter') return 'Letter';
  return 'A4';
}

function getPdfPageSize(
  size?: InvoicePageSize
): 'A4' | 'A5' | 'Letter' | { width: number; height: number } {
  if (size === 'half-a4') {
    // Half-A4 exact dimensions in inches (210mm x 148.5mm)
    return { width: 210 / 25.4, height: 148.5 / 25.4 };
  }
  if (size === 'a5') return 'A5';
  if (size === 'letter') return 'Letter';
  return 'A4';
}

async function createHiddenInvoiceWindow(
  invoiceId: number,
  pageSize: InvoicePageSize = 'half-a4',
  forPdf: boolean = false
): Promise<{
  win: BrowserWindow;
  invoiceNo: string;
}> {
  const detail = getInvoiceById(invoiceId);
  if (!detail) {
    throw new Error('Invoice not found.');
  }
  const logoDataUrl = getShopLogoDataUrl();
  const html = buildInvoiceHtml(detail, logoDataUrl, { previewMode: false, pageSize, forPdf });

  const isHalfA4 = pageSize === 'half-a4';
  const isA5 = pageSize === 'a5';
  const isLetter = pageSize === 'letter';

  const win = new BrowserWindow({
    show: false,
    width: isA5 ? 559 : isLetter ? 816 : 794,
    height: isHalfA4 ? 561 : isA5 ? 794 : isLetter ? 1056 : 1123,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

  return { win, invoiceNo: detail.invoice.invoice_no };
}

export async function printInvoice(
  invoiceId: number,
  pageSize: InvoicePageSize = 'half-a4'
): Promise<{ printed: boolean; failureReason?: string }> {
  const { win } = await createHiddenInvoiceWindow(invoiceId, pageSize);
  const electronPageSize = getElectronPageSize(pageSize);

  try {
    return await new Promise<{ printed: boolean; failureReason?: string }>((resolve) => {
      win.webContents.print(
        {
          silent: false,
          printBackground: true,
          pageSize: electronPageSize,
          margins: { marginType: 'none' }
        },
        (success, failureReason) => {
          if (success) {
            resolve({ printed: true });
          } else {
            resolve({ printed: false, failureReason: failureReason || 'Print cancelled' });
          }
        }
      );
    });
  } finally {
    if (!win.isDestroyed()) {
      win.close();
    }
  }
}

export async function saveInvoicePdf(
  invoiceId: number,
  parentWindow?: BrowserWindow | null,
  pageSize: InvoicePageSize = 'half-a4'
): Promise<{ canceled: boolean; filePath: string | null }> {
  const { win, invoiceNo } = await createHiddenInvoiceWindow(invoiceId, pageSize, true);
  const pdfPageSize = getPdfPageSize(pageSize);

  try {
    const billsDir = path.join(app.getPath('documents'), 'ShopBills');
    fs.mkdirSync(billsDir, { recursive: true });
    const defaultPath = path.join(billsDir, `${sanitizeFileName(invoiceNo)}.pdf`);

    const dialogOptions: Electron.SaveDialogOptions = {
      title: 'Save Invoice as PDF',
      defaultPath,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }]
    };

    const result = parentWindow
      ? await dialog.showSaveDialog(parentWindow, dialogOptions)
      : await dialog.showSaveDialog(dialogOptions);

    if (result.canceled || !result.filePath) {
      return { canceled: true, filePath: null };
    }

    const pdfBuffer = await win.webContents.printToPDF({
      pageSize: pdfPageSize,
      preferCSSPageSize: true,
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    });

    fs.writeFileSync(result.filePath, pdfBuffer);
    return { canceled: false, filePath: result.filePath };
  } finally {
    if (!win.isDestroyed()) {
      win.close();
    }
  }
}

export async function exportSalesCsv(
  filter: SalesFilterInput,
  parentWindow?: BrowserWindow | null
): Promise<{ canceled: boolean; filePath: string | null; rowCount: number }> {
  const rows = listAllFilteredSalesForExport(filter);
  const csvContent = buildSalesCsv(rows);

  const billsDir = path.join(app.getPath('documents'), 'ShopBills');
  fs.mkdirSync(billsDir, { recursive: true });
  const now = new Date();
  const yyyymmdd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const defaultPath = path.join(billsDir, `sales-${yyyymmdd}.csv`);

  const dialogOptions: Electron.SaveDialogOptions = {
    title: 'Export Sales to CSV',
    defaultPath,
    filters: [{ name: 'CSV Spreadsheet', extensions: ['csv'] }]
  };

  const result = parentWindow
    ? await dialog.showSaveDialog(parentWindow, dialogOptions)
    : await dialog.showSaveDialog(dialogOptions);

  if (result.canceled || !result.filePath) {
    return { canceled: true, filePath: null, rowCount: rows.length };
  }

  fs.writeFileSync(result.filePath, csvContent, 'utf8');
  return { canceled: false, filePath: result.filePath, rowCount: rows.length };
}

