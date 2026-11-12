import type { SalesRow } from '../db/repositories/invoices';
import { formatIndianDateTime } from './invoiceTemplate';

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '');
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function formatPaiseDecimal(paise: number): string {
  return (paise / 100).toFixed(2);
}

/**
 * Excel-compatible UTF-8 CSV with BOM (\uFEFF) per Section 8.4.
 */
export function buildSalesCsv(rows: SalesRow[]): string {
  const headers = [
    'Invoice No',
    'Date',
    'Time',
    'Customer Name',
    'Phone',
    'Items',
    'Taxable (INR)',
    'CGST (INR)',
    'SGST (INR)',
    'IGST (INR)',
    'Round Off (INR)',
    'Grand Total (INR)',
    'Payment Mode',
    'Status',
    'Cancel Reason'
  ];

  const lines: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const row of rows) {
    const { date, time } = formatIndianDateTime(row.invoice_date);
    const cells = [
      row.invoice_no,
      date,
      time,
      row.customer_name ?? '',
      row.customer_phone ?? '',
      row.items_count,
      formatPaiseDecimal(row.subtotal),
      formatPaiseDecimal(row.cgst),
      formatPaiseDecimal(row.sgst),
      formatPaiseDecimal(row.igst),
      formatPaiseDecimal(row.round_off),
      formatPaiseDecimal(row.grand_total),
      row.payment_mode.toUpperCase(),
      row.status.toUpperCase(),
      row.cancelled_reason ?? ''
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

