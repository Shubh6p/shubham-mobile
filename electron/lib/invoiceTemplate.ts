import type { InvoiceDetail } from '../db/repositories/invoices';
import { formatPlaceOfSupplyShort } from './indianStates';

export type InvoiceLayoutMode = 'half-a4' | 'full-a4' | 'multi-page-a4';
export type InvoicePageSize = 'half-a4' | 'a4' | 'a5' | 'letter';

export function getInvoiceLayoutMode(itemCount: number): InvoiceLayoutMode {
  if (itemCount <= 8) return 'half-a4';
  if (itemCount <= 25) return 'full-a4';
  return 'multi-page-a4';
}

function escapeHtml(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoney2(paise: number): string {
  return (paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatGrandTotal(paise: number): string {
  const hasPaise = Math.abs(paise % 100) !== 0;
  return (paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2
  });
}

function formatSignedMoney2(paise: number): string {
  if (paise === 0) return '0.00';
  const sign = paise > 0 ? '+' : '-';
  return `${sign}${formatMoney2(Math.abs(paise))}`;
}

export function formatIndianDateTime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { date: iso, time: '' };
  }
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;

  return {
    date: `${day}/${month}/${year}`,
    time: `${String(hours).padStart(2, '0')}:${minutes} ${ampm}`
  };
}

function formatIdentifierLabel(imeiOrSerial: string): string {
  const digitsOnly = imeiOrSerial.replace(/[\s/]/g, '');
  if (/^\d{14,32}$/.test(digitsOnly)) {
    return `IMEI NO: ${imeiOrSerial}`;
  }
  return `S/N: ${imeiOrSerial}`;
}

function formatPaymentModeHtml(paymentMode: string, paymentDetailsJson: string | null | undefined): string {
  const modeUpper = (paymentMode || 'cash').toUpperCase();
  if (!paymentDetailsJson) {
    return `Payment Mode: <strong>${escapeHtml(modeUpper)}</strong>`;
  }

  try {
    const details = JSON.parse(paymentDetailsJson);
    if (paymentMode === 'upi' && details.upiRrn) {
      return `Payment Mode: <strong>UPI</strong> &bull; RRN: <strong>${escapeHtml(details.upiRrn)}</strong>`;
    }
    if (paymentMode === 'card' && details.cardTxnId) {
      return `Payment Mode: <strong>CARD</strong> &bull; Txn/RRN: <strong>${escapeHtml(details.cardTxnId)}</strong>`;
    }
    if (paymentMode === 'mixed') {
      const parts: string[] = [];
      if (typeof details.cashPaise === 'number' && details.cashPaise > 0) {
        parts.push(`Cash: &#8377; ${formatGrandTotal(details.cashPaise)}`);
      }
      if (typeof details.upiPaise === 'number' && details.upiPaise > 0) {
        const rrnSuffix = details.upiRrn ? ` (RRN: ${escapeHtml(details.upiRrn)})` : '';
        parts.push(`UPI: &#8377; ${formatGrandTotal(details.upiPaise)}${rrnSuffix}`);
      }
      if (typeof details.cardPaise === 'number' && details.cardPaise > 0) {
        const cardSuffix = details.cardTxnId ? ` (Txn: ${escapeHtml(details.cardTxnId)})` : '';
        parts.push(`Card: &#8377; ${formatGrandTotal(details.cardPaise)}${cardSuffix}`);
      }
      if (parts.length > 0) {
        return `Payment Mode: <strong>MIXED</strong> &bull; ${parts.join(' | ')}`;
      }
    }
    if (paymentMode === 'emi') {
      const providerLabel = details.provider ? ` (${escapeHtml(String(details.provider))})` : '';
      let line1 = `Payment Mode: <strong>EMI${providerLabel}</strong>`;
      if (typeof details.downpaymentPaise === 'number') {
        const dpMode = details.downpaymentMode ? ` (${escapeHtml(String(details.downpaymentMode).toUpperCase())})` : '';
        line1 += ` &bull; Downpayment: &#8377; ${formatGrandTotal(details.downpaymentPaise)}${dpMode}`;
      }

      const line2Parts: string[] = [];
      if (typeof details.tenureMonths === 'number' && typeof details.emiAmountPaise === 'number') {
        line2Parts.push(`${details.tenureMonths} mo &times; &#8377; ${formatGrandTotal(details.emiAmountPaise)}/mo`);
      }
      if (typeof details.downpaymentPaise === 'number' && typeof details.tenureMonths === 'number' && typeof details.emiAmountPaise === 'number') {
        const totalPayablePaise = Math.round((details.downpaymentPaise + details.tenureMonths * details.emiAmountPaise) / 100) * 100;
        line2Parts.push(`Total Payable: &#8377; ${formatGrandTotal(totalPayablePaise)}`);
      }
      if (details.loanRef) {
        line2Parts.push(`Ref: ${escapeHtml(String(details.loanRef))}`);
      }

      if (line2Parts.length > 0) {
        return `${line1}<br />${line2Parts.join(' | ')}`;
      }
      return line1;
    }
  } catch {
    return `Payment Mode: <strong>${escapeHtml(modeUpper)}</strong> &bull; ${escapeHtml(paymentDetailsJson)}`;
  }

  return `Payment Mode: <strong>${escapeHtml(modeUpper)}</strong>`;
}

function formatFooterNoteHtml(footerNote: string | undefined | null, shopName: string | undefined | null): string {
  const custom = (footerNote || '').trim();
  const shopClean = (shopName || 'SHUBHAM MOBILE').trim().replace(/!+$/, '');

  // If empty or matches standard shopping note (with any spacing/casing)
  if (!custom || /thank\s*you\s+for\s+shopping/i.test(custom) || /thankyou\s+for\s+shopping/i.test(custom)) {
    return `<div class="footer-note">
      <div class="footer-note-sub">Thankyou for shopping with</div>
      <div class="footer-note-shop">${escapeHtml(shopClean)}!</div>
    </div>`;
  }

  // If custom multi-line or single-line note
  const lines = custom.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length > 1) {
    return `<div class="footer-note">
      <div class="footer-note-sub">${escapeHtml(lines[0])}</div>
      <div class="footer-note-shop">${escapeHtml(lines.slice(1).join(' '))}</div>
    </div>`;
  }

  return `<div class="footer-note"><div class="footer-note-sub">${escapeHtml(custom)}</div></div>`;
}

export function buildInvoiceHtml(
  detail: InvoiceDetail,
  logoDataUrl: string | null,
  options?: { previewMode?: boolean; pageSize?: InvoicePageSize; forPdf?: boolean }
): string {
  const { invoice, items, summary, shop } = detail;
  const previewMode = Boolean(options?.previewMode);
  const forPdf = Boolean(options?.forPdf);
  const pageSize: InvoicePageSize = options?.pageSize ?? 'half-a4';
  const isInter = summary.isInterState;
  const { date, time } = formatIndianDateTime(invoice.invoice_date);

  // Layout sizing
  const isHalfA4 = pageSize === 'half-a4';
  const isA5 = pageSize === 'a5';
  const isLetter = pageSize === 'letter';
  const isCompact = isHalfA4 || isA5;

  const initials = (shop.shop_name || 'SM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  const logoHtml = logoDataUrl
    ? `<img src="${escapeHtml(logoDataUrl)}" alt="Shop Logo" class="shop-logo" />`
    : `<div class="logo-fallback">${escapeHtml(initials || 'SM')}</div>`;

  const totalQty = items.reduce((acc, it) => acc + it.quantity, 0);

  const rawWords = (summary.amountInWords || '').trim();
  const cleanAmountWords = rawWords.startsWith('₹') ? rawWords : `₹ ${rawWords}`;

  // Format customer address lines
  const rawAddr = (invoice.customer_address || '').trim();
  let addressLines = rawAddr ? rawAddr.split('\n').map((l) => l.trim()).filter(Boolean) : [];
  if (addressLines.length === 1 && addressLines[0].includes(',')) {
    const parts = addressLines[0].split(',').map((p) => p.trim());
    if (parts.length >= 2) {
      const cityIdx = Math.max(1, parts.length - 2);
      addressLines = [parts.slice(0, cityIdx).join(', '), parts.slice(cityIdx).join(', ')];
    }
  }

  // Build items rows
  const itemRowsHtml = items
    .map((item, idx) => {
      const lineTax = summary.lines[idx];
      const taxablePerUnit = Math.round(item.taxable_value / Math.max(1, item.quantity));

      // Resolve Title, Colour, IMEI
      let title = item.description;
      let colour = item.product_colour?.trim();
      if (item.product_name) {
        title = [item.brand_name, item.product_name].filter(Boolean).join(' ');
      } else if (colour) {
        title = item.description.replace(new RegExp(`\\b${colour}\\b`, 'i'), '').trim();
      }

      title = title.toUpperCase();
      const colourLine = colour ? `<div class="item-meta">COLOUR: ${escapeHtml(colour.toUpperCase())}</div>` : '';
      const imeiLine = item.imei_or_serial
        ? `<div class="item-meta">${escapeHtml(formatIdentifierLabel(item.imei_or_serial))}</div>`
        : '';

      const hsnCode = '8517';

      const taxCols = isInter
        ? `<td class="num col-alt">${formatMoney2(lineTax?.igstPaise ?? 0)}</td>`
        : `<td class="num">${formatMoney2(lineTax?.cgstPaise ?? 0)}</td>
           <td class="num col-alt">${formatMoney2(lineTax?.sgstPaise ?? 0)}</td>`;

      return `
        <tr class="item-row">
          <td class="ctr">${idx + 1}</td>
          <td class="desc">
            <div class="item-title">${escapeHtml(title)}</div>
            ${colourLine}
            ${imeiLine}
          </td>
          <td class="ctr col-alt">${hsnCode}</td>
          <td class="num">${item.quantity.toFixed(2)}</td>
          <td class="num col-alt">${formatMoney2(taxablePerUnit)}</td>
          ${taxCols}
          <td class="num amt">${formatMoney2(item.line_total)}</td>
        </tr>
      `;
    })
    .join('');

  const totalRowTaxCols = isInter
    ? `<td class="num col-alt">${formatMoney2(invoice.igst)}</td>`
    : `<td class="num">${formatMoney2(invoice.cgst)}</td>
       <td class="num col-alt">${formatMoney2(invoice.sgst)}</td>`;

  const cancelledWatermark =
    invoice.status === 'cancelled' ? `<div class="watermark">CANCELLED</div>` : '';

  // SVG Icons
  const houseSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#2a5c73" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="info-svg"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;
  const phoneSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#2a5c73" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="info-svg"><path d="M19 4H5a2 2 0 0 0-2 2v1c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><path d="M4.5 9.5 3 20h18l-1.5-10.5"/><circle cx="12" cy="15" r="2.5"/></svg>`;
  const infoSvg = `<svg width="11" height="11" viewBox="0 0 24 24" fill="#2a5c73" class="info-svg"><circle cx="12" cy="5" r="1.8"/><path d="M10 9h3v8h1.5v2h-5v-2H11v-6h-1V9z"/></svg>`;

  const pageSizeStyle = isHalfA4
    ? `@page { size: ${forPdf ? '210mm 148.5mm' : 'A4 portrait'}; margin: 0; }
       .sheet {
         width: 210mm;
         min-height: 148.5mm;
         box-sizing: border-box;
         padding: 4.5mm 7mm;
         font-size: 7.4pt;
         line-height: 1.22;
         display: flex;
         flex-direction: column;
       }
       .sheet-content {
         display: flex;
         flex-direction: column;
         height: 100%;
         flex: 1;
         min-height: 0;
         box-sizing: border-box;
       }
       .items-container {
         flex: 1;
         min-height: 140px;
         display: flex;
         flex-direction: column;
       }`
    : isA5
    ? `@page { size: A5 portrait; margin: 0; }
       .sheet {
         width: 148mm;
         height: 210mm;
         min-height: 210mm;
         max-height: 210mm;
         box-sizing: border-box;
         overflow: hidden;
         padding: 5mm 6mm;
         font-size: 7.2pt;
         line-height: 1.25;
         display: flex;
         flex-direction: column;
       }
       .sheet-content {
         display: flex;
         flex-direction: column;
         height: 100%;
         flex: 1;
         min-height: 0;
         box-sizing: border-box;
       }
       .items-container {
         flex: 1;
         min-height: 160px;
         display: flex;
         flex-direction: column;
       }`
    : isLetter
    ? `@page { size: letter portrait; margin: 0; }
       .sheet {
         width: 215.9mm;
         min-height: 279.4mm;
         box-sizing: border-box;
         padding: 8mm 8mm;
         font-size: 8.5pt;
         line-height: 1.32;
         display: flex;
         flex-direction: column;
       }
       .sheet-content {
         display: flex;
         flex-direction: column;
         min-height: 250mm;
         flex: 1;
         box-sizing: border-box;
       }
       .items-container {
         flex: 1;
         min-height: 260px;
         display: flex;
         flex-direction: column;
       }`
    : `@page { size: A4 portrait; margin: 0; }
       .sheet {
         width: 210mm;
         min-height: 297mm;
         box-sizing: border-box;
         padding: 8mm 8mm;
         font-size: 8.5pt;
         line-height: 1.32;
         display: flex;
         flex-direction: column;
       }
       .sheet-content {
         display: flex;
         flex-direction: column;
         min-height: 270mm;
         flex: 1;
         box-sizing: border-box;
       }
       .items-container {
         flex: 1;
         min-height: 280px;
         display: flex;
         flex-direction: column;
       }`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(invoice.invoice_no)} — ${escapeHtml(shop.shop_name)}</title>
  <style>
    ${pageSizeStyle}
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: ${previewMode ? '#e2e8f0' : '#ffffff'};
      color: #0f172a;
      font-family: 'Inter', 'Segoe UI', Arial, sans-serif;
    }
    .preview-stage {
      ${previewMode ? 'padding: 12px; display: flex; justify-content: center;' : ''}
    }
    .sheet {
      position: relative;
      background: #ffffff;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      ${previewMode ? 'box-shadow: 0 8px 28px rgba(15, 23, 42, 0.16);' : ''}
    }
    .sheet-content {
      display: flex;
      flex-direction: column;
      height: 100%;
      flex: 1;
      min-height: 0;
      box-sizing: border-box;
    }
    .watermark {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      font-size: 52pt;
      font-weight: 800;
      letter-spacing: 8px;
      color: rgba(220, 38, 38, 0.14);
      transform: rotate(-28deg);
      z-index: 20;
    }
    .header-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: ${isCompact ? '3px' : '6px'};
      flex-shrink: 0;
    }
    .shop-logo {
      max-width: ${isCompact ? '38px' : '50px'};
      max-height: ${isCompact ? '38px' : '50px'};
      object-fit: contain;
      border-radius: 6px;
    }
    .logo-fallback {
      width: ${isCompact ? '34px' : '44px'};
      height: ${isCompact ? '34px' : '44px'};
      border-radius: 50%;
      background: #1e293b;
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: ${isCompact ? '10pt' : '12pt'};
      letter-spacing: 0.5px;
    }
    .inv-title-box {
      text-align: right;
    }
    .inv-tax-label {
      font-size: ${isCompact ? '6.5pt' : '7.5pt'};
      font-weight: 700;
      letter-spacing: 1.4px;
      color: #64748b;
      text-transform: uppercase;
    }
    .inv-no {
      font-size: ${isCompact ? '12pt' : '15pt'};
      font-weight: 800;
      color: #2a5c73;
      line-height: 1.1;
      margin-top: 1px;
    }
    .inv-date {
      font-size: ${isCompact ? '7pt' : '8pt'};
      color: #1e293b;
      margin-top: 2px;
    }
    .accent-bar {
      height: 2.5px;
      background: #2a5c73;
      margin-bottom: ${isCompact ? '4px' : '7px'};
      flex-shrink: 0;
    }
    .parties-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: ${isCompact ? '4px' : '8px'};
      flex-shrink: 0;
    }
    .shop-name {
      font-size: ${isCompact ? '9.5pt' : '11pt'};
      font-weight: 800;
      font-style: italic;
      color: #2a5c73;
      margin-bottom: 2px;
    }
    .bill-to-title {
      font-size: ${isCompact ? '8.5pt' : '10pt'};
      font-weight: 700;
      font-style: italic;
      color: #2a5c73;
      margin-bottom: 2px;
    }
    .customer-name {
      font-weight: 700;
      color: #0f172a;
      text-transform: uppercase;
      margin-bottom: 3px;
    }
    .party-line {
      color: #1e293b;
      white-space: pre-line;
      word-break: break-word;
    }
    .party-strong {
      font-weight: 700;
      color: #0f172a;
    }
    .info-row {
      display: flex;
      align-items: flex-start;
      gap: 4.5px;
      margin-top: 2px;
      line-height: 1.3;
    }
    .info-svg {
      flex-shrink: 0;
      margin-top: 2px;
    }
    .info-content {
      color: #1e293b;
      word-break: break-word;
    }

    /* Items Table */
    .items-container {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
    }
    table.items {
      width: 100%;
      border-collapse: collapse;
      height: 100%;
      flex: 1;
      display: table;
    }
    table.items thead {
      height: 1px;
    }
    table.items thead th {
      border-top: 1.5px solid #2a5c73;
      border-bottom: 1.5px solid #2a5c73;
      color: #2a5c73;
      font-weight: 700;
      font-size: ${isA5 ? '6.5pt' : '7.2pt'};
      letter-spacing: 0.3px;
      padding: ${isA5 ? '3px 3px' : '4px 4px'};
      text-transform: uppercase;
      background: #ffffff;
    }
    table.items tbody {
      height: 100%;
    }
    table.items tbody tr.item-row {
      height: 1px;
    }
    table.items tbody tr.item-row td {
      padding: ${isA5 ? '3px 3px' : '4px 4px'};
      vertical-align: top;
      border-bottom: 1px solid #f1f5f9;
    }
    table.items tbody tr.spacer-row {
      height: 100%;
    }
    table.items tbody tr.spacer-row td {
      border: none;
      padding: 0;
    }
    table.items tfoot {
      height: 1px;
    }
    table.items tfoot tr.total-row td {
      border-top: 1.5px solid #2a5c73;
      border-bottom: 1.5px solid #2a5c73;
      font-weight: 700;
      padding: ${isA5 ? '3px 3px' : '4px 4px'};
      color: #0f172a;
      background: #ffffff;
    }
    table.items .col-alt {
      background: #f8fafc;
    }
    table.items .ctr { text-align: center; }
    table.items .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    table.items .desc { text-align: left; }
    table.items .amt { font-weight: 700; color: #0f172a; }
    .total-label {
      font-weight: 700;
      color: #2a5c73;
    }
    .item-title {
      font-weight: 700;
      color: #0f172a;
      text-transform: uppercase;
    }
    .item-meta {
      font-size: ${isCompact ? '6.2pt' : '7pt'};
      color: #334155;
      font-family: inherit;
      margin-top: 1px;
      text-transform: uppercase;
    }

    /* Bottom Section */
    .bottom-section {
      margin-top: ${isCompact ? '4px' : '6px'};
      flex-shrink: 0;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .bottom-upper-row {
      display: grid;
      grid-template-columns: 1.25fr 1fr;
      gap: 12px;
      align-items: start;
    }
    .bottom-upper-left {
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      padding-top: 2px;
    }
    .words-line {
      font-size: ${isCompact ? '7pt' : '8pt'};
      color: #0f172a;
      margin-bottom: ${isCompact ? '2px' : '4px'};
    }
    .words-label {
      font-weight: 700;
      color: #0f172a;
    }
    .bottom-upper-right {
      display: flex;
      justify-content: flex-end;
    }
    .bottom-divider-line {
      height: 1.5px;
      background: #2a5c73;
      margin: ${isCompact ? '4px 0 5px 0' : '6px 0 7px 0'};
    }
    .bottom-lower-row {
      display: grid;
      grid-template-columns: 1.25fr 1fr;
      gap: 12px;
      align-items: start;
    }
    .terms-block {
      font-size: ${isCompact ? '6.5pt' : '7.5pt'};
      color: #334155;
      line-height: 1.35;
    }
    .note-heading {
      color: #2a5c73;
      font-weight: 700;
      margin-bottom: 2px;
      font-size: ${isCompact ? '7pt' : '8pt'};
    }
    .terms-text {
      white-space: pre-line;
      margin: 0;
    }
    .bottom-lower-right {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      text-align: right;
    }
    .totals-table {
      width: 100%;
      border-collapse: collapse;
      font-size: ${isCompact ? '7pt' : '8.2pt'};
    }
    .totals-table td {
      padding: ${isCompact ? '2px 2px' : '2.8px 2px'};
    }
    .totals-table .lbl {
      text-align: left;
      color: #334155;
      font-weight: 600;
    }
    .totals-table .val {
      text-align: right;
      font-variant-numeric: tabular-nums;
      color: #0f172a;
    }
    .totals-table tr.grand td {
      border-top: 1.5px solid #2a5c73;
      border-bottom: 1.5px solid #2a5c73;
      font-size: ${isCompact ? '8.8pt' : '10.2pt'};
      font-weight: 800;
      color: #0f172a;
      padding: ${isCompact ? '3px 2px' : '4px 2px'};
    }
    .payment-line {
      margin-top: 1px;
      font-size: ${isCompact ? '6.5pt' : '7.5pt'};
      color: #475569;
    }
    .footer-note {
      margin-top: 4px;
      text-align: right;
    }
    .footer-note-sub {
      font-size: ${isCompact ? '6.8pt' : '7.8pt'};
      color: #64748b;
      font-style: italic;
      line-height: 1.2;
    }
    .footer-note-shop {
      font-size: ${isCompact ? '8.8pt' : '10.2pt'};
      font-weight: 800;
      color: #0f172a;
      letter-spacing: 0.3px;
      line-height: 1.25;
      margin-top: 1px;
    }
  </style>
</head>
<body>
  <div class="preview-stage">
    <div class="sheet">
      ${cancelledWatermark}
      <div class="sheet-content">
        <!-- Header -->
        <div class="header-top">
          <div>${logoHtml}</div>
          <div class="inv-title-box">
            <div class="inv-tax-label">TAX INVOICE</div>
            <div class="inv-no">${escapeHtml(invoice.invoice_no)}</div>
            <div class="inv-date"><strong>Date</strong> ${escapeHtml(date)}${time ? ` &bull; ${escapeHtml(time)}` : ''}</div>
          </div>
        </div>

        <div class="accent-bar"></div>

        <!-- Parties Grid -->
        <div class="parties-grid">
          <div>
            <div class="shop-name">${escapeHtml(shop.shop_name)}</div>
            ${shop.shop_address ? `<div class="party-line">${escapeHtml(shop.shop_address)}</div>` : ''}
            ${shop.shop_phone ? `<div class="party-line">Ph: ${escapeHtml(shop.shop_phone)}</div>` : ''}
            <div class="party-line party-strong">GSTIN: ${escapeHtml(shop.gstin)}</div>
          </div>
          <div>
            <div class="bill-to-title">Bill to:</div>
            <div class="customer-name">${escapeHtml(invoice.customer_name || '')}</div>
            <div class="customer-info-list">
              ${addressLines.length > 0 ? `
              <div class="info-row">
                ${houseSvg}
                <div class="info-content">
                  ${addressLines.map((l) => `<div>${escapeHtml(l)}</div>`).join('')}
                </div>
              </div>` : ''}
              ${invoice.customer_phone ? `
              <div class="info-row">
                ${phoneSvg}
                <div class="info-content font-mono">${escapeHtml(invoice.customer_phone)}</div>
              </div>` : ''}
              <div class="info-row">
                ${infoSvg}
                <div class="info-content">Place of Supply: ${escapeHtml(formatPlaceOfSupplyShort(invoice.customer_state || shop.shop_state))}</div>
              </div>
            </div>
          </div>
        </div>

        <!-- Items Table Container -->
        <div class="items-container">
          <table class="items">
            <thead>
              <tr>
                <th class="ctr" style="width: 24px;">NO</th>
                <th class="desc">PRODUCT / SERVICE NAME</th>
                <th class="ctr col-alt" style="width: 58px;">HSN/SAC</th>
                <th class="num" style="width: 44px;">QTY</th>
                <th class="num col-alt" style="width: 68px;">UNIT PRICE</th>
                ${isInter
                  ? `<th class="num col-alt" style="width: 64px;">IGST</th>`
                  : `<th class="num" style="width: 58px;">CGST</th>
                     <th class="num col-alt" style="width: 58px;">SGST</th>`
                }
                <th class="num" style="width: 78px;">AMOUNT</th>
              </tr>
            </thead>
            <tbody>
              ${itemRowsHtml}
              <tr class="spacer-row">
                <td></td>
                <td></td>
                <td class="col-alt"></td>
                <td></td>
                <td class="col-alt"></td>
                ${isInter ? `<td class="col-alt"></td>` : `<td></td><td class="col-alt"></td>`}
                <td></td>
              </tr>
            </tbody>
            <tfoot>
              <tr class="total-row">
                <td></td>
                <td class="num total-label">TOTAL</td>
                <td class="col-alt"></td>
                <td class="num">${totalQty.toFixed(2)}</td>
                <td class="num col-alt">${formatMoney2(invoice.subtotal)}</td>
                ${totalRowTaxCols}
                <td class="num amt">${formatMoney2(summary.rawTotalPaise)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <!-- Bottom Summary & Totals placed directly below the line -->
        <div class="bottom-section">
          <!-- Upper Row: Words on Left, Totals on Right -->
          <div class="bottom-upper-row">
            <div class="bottom-upper-left">
              <div class="words-line"><span class="words-label">Total:</span> &nbsp;${escapeHtml(cleanAmountWords)}</div>
            </div>
            <div class="bottom-upper-right">
              <table class="totals-table">
                <tr>
                  <td class="lbl">TOTAL BEFORE TAX</td>
                  <td class="val">&#8377; ${formatMoney2(invoice.subtotal)}</td>
                </tr>
                <tr>
                  <td class="lbl">TOTAL TAX AMOUNT</td>
                  <td class="val">&#8377; ${formatMoney2(summary.totalTaxPaise)}</td>
                </tr>
                <tr>
                  <td class="lbl">ROUNDED OFF</td>
                  <td class="val">${formatSignedMoney2(invoice.round_off)}</td>
                </tr>
                <tr class="grand">
                  <td class="lbl">TOTAL AMOUNT</td>
                  <td class="val">&#8377; ${formatGrandTotal(invoice.grand_total)}</td>
                </tr>
              </table>
            </div>
          </div>

          <!-- Divider Line matching Sleek Bill format -->
          <div class="bottom-divider-line"></div>

          <!-- Lower Row: Terms / Note on Left, Payment Details & Footer on Right -->
          <div class="bottom-lower-row">
            <div class="terms-block">
              <div class="note-heading">Note:</div>
              <p class="terms-text">${escapeHtml(shop.terms_text || 'Goods Once Sold Will Not Be Taken Back.\nIncase Of Any Complaint Please Contact Authorised Service Centre.')}</p>
              ${invoice.notes ? `<div style="margin-top: 2px;"><strong>Remarks:</strong> ${escapeHtml(invoice.notes)}</div>` : ''}
            </div>
            <div class="bottom-lower-right">
              <div class="payment-line">
                ${formatPaymentModeHtml(invoice.payment_mode, invoice.payment_details)}
              </div>
              ${formatFooterNoteHtml(shop.bill_footer_note, shop.shop_name)}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}
