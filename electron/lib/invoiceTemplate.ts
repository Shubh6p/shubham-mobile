import type { InvoiceDetail } from '../db/repositories/invoices';
import { formatPlaceOfSupply } from './indianStates';

export type InvoiceLayoutMode = 'half-a4' | 'full-a4' | 'multi-page-a4';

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
  // Phones store 15-digit IMEIs (optionally "imei1 / imei2"); accessories store S/N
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
  } catch {
    return `Payment Mode: <strong>${escapeHtml(modeUpper)}</strong> &bull; ${escapeHtml(paymentDetailsJson)}`;
  }

  return `Payment Mode: <strong>${escapeHtml(modeUpper)}</strong>`;
}

export function buildInvoiceHtml(
  detail: InvoiceDetail,
  logoDataUrl: string | null,
  options?: { previewMode?: boolean }
): string {
  const { invoice, items, summary, shop } = detail;
  const layoutMode = getInvoiceLayoutMode(items.length);
  const previewMode = Boolean(options?.previewMode);
  const isHalf = layoutMode === 'half-a4';
  const isInter = summary.isInterState;
  const { date, time } = formatIndianDateTime(invoice.invoice_date);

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

  const itemRowsHtml = items
    .map((item, idx) => {
      const lineTax = summary.lines[idx];
      const taxablePerUnit = Math.round(item.taxable_value / Math.max(1, item.quantity));
      const subLine = item.imei_or_serial
        ? `<div class="item-sub">${escapeHtml(formatIdentifierLabel(item.imei_or_serial))}</div>`
        : '';

      const taxCols = isInter
        ? `<td class="num col-alt">${formatMoney2(lineTax?.igstPaise ?? 0)}</td>`
        : `<td class="num col-alt">${formatMoney2(lineTax?.cgstPaise ?? 0)}</td>
           <td class="num">${formatMoney2(lineTax?.sgstPaise ?? 0)}</td>`;

      return `
        <tr>
          <td class="ctr">${idx + 1}</td>
          <td class="desc col-alt">
            <div class="item-title">${escapeHtml(item.description)}</div>
            ${subLine}
          </td>
          <td class="num">${item.quantity}</td>
          <td class="num col-alt">${formatMoney2(taxablePerUnit)}</td>
          <td class="num">${formatMoney2(item.taxable_value)}</td>
          <td class="ctr col-alt">${item.tax_percent}%</td>
          ${taxCols}
          <td class="num amt">${formatMoney2(item.line_total)}</td>
        </tr>
      `;
    })
    .join('');

  const totalRowTaxCols = isInter
    ? `<td class="num col-alt">${formatMoney2(invoice.igst)}</td>`
    : `<td class="num col-alt">${formatMoney2(invoice.cgst)}</td>
       <td class="num">${formatMoney2(invoice.sgst)}</td>`;

  const gstBreakdownRows = summary.rateBreakdown
    .map((b) => {
      if (isInter) {
        return `
          <tr>
            <td>${b.taxPercent}%</td>
            <td class="num">${formatMoney2(b.taxableValuePaise)}</td>
            <td class="num">${formatMoney2(b.igstPaise)}</td>
            <td class="num">${formatMoney2(b.totalTaxPaise)}</td>
          </tr>
        `;
      }
      return `
        <tr>
          <td>${b.taxPercent}%</td>
          <td class="num">${formatMoney2(b.taxableValuePaise)}</td>
          <td class="num">${formatMoney2(b.cgstPaise)}</td>
          <td class="num">${formatMoney2(b.sgstPaise)}</td>
          <td class="num">${formatMoney2(b.totalTaxPaise)}</td>
        </tr>
      `;
    })
    .join('');

  const sheetClass =
    layoutMode === 'half-a4'
      ? 'sheet half-a4'
      : layoutMode === 'full-a4'
        ? 'sheet full-a4'
        : 'sheet multi-page-a4';

  const cancelledWatermark =
    invoice.status === 'cancelled'
      ? `<div class="watermark">CANCELLED</div>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(invoice.invoice_no)} — ${escapeHtml(shop.shop_name)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }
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
      width: 210mm;
      background: #ffffff;
      padding: ${isHalf ? '6.5mm 8mm' : '9mm 8mm'};
      font-size: ${isHalf ? '7.8pt' : '8.5pt'};
      line-height: ${isHalf ? '1.26' : '1.35'};
      ${previewMode ? 'box-shadow: 0 8px 28px rgba(15, 23, 42, 0.16);' : ''}
    }
    .sheet.half-a4 {
      height: 148.5mm;
      max-height: 148.5mm;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .sheet.full-a4 {
      min-height: 297mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .sheet.multi-page-a4 {
      min-height: 297mm;
    }
    .watermark {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      font-size: 56pt;
      font-weight: 800;
      letter-spacing: 8px;
      color: rgba(220, 38, 38, 0.16);
      transform: rotate(-28deg);
      z-index: 20;
    }
    .header-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: ${isHalf ? '4px' : '8px'};
    }
    .shop-logo {
      max-width: ${isHalf ? '42px' : '52px'};
      max-height: ${isHalf ? '42px' : '52px'};
      object-fit: contain;
      border-radius: 6px;
    }
    .logo-fallback {
      width: ${isHalf ? '38px' : '46px'};
      height: ${isHalf ? '38px' : '46px'};
      border-radius: 50%;
      background: #1e293b;
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: ${isHalf ? '11pt' : '13pt'};
      letter-spacing: 0.5px;
    }
    .inv-title-box {
      text-align: right;
    }
    .inv-tax-label {
      font-size: ${isHalf ? '6.8pt' : '7.5pt'};
      font-weight: 700;
      letter-spacing: 1.4px;
      color: #64748b;
      text-transform: uppercase;
    }
    .inv-no {
      font-size: ${isHalf ? '13.5pt' : '16pt'};
      font-weight: 800;
      color: #2a5c73;
      line-height: 1.1;
      margin-top: 1px;
    }
    .inv-date {
      font-size: ${isHalf ? '7.6pt' : '8.5pt'};
      color: #1e293b;
      margin-top: 2px;
    }
    .inv-date strong {
      font-weight: 700;
    }
    .accent-bar {
      height: 3px;
      background: #2a5c73;
      margin-bottom: ${isHalf ? '5px' : '8px'};
    }
    .parties-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: ${isHalf ? '5px' : '9px'};
    }
    .shop-name {
      font-size: ${isHalf ? '10pt' : '11.5pt'};
      font-weight: 800;
      font-style: italic;
      color: #2a5c73;
      margin-bottom: 2px;
    }
    .bill-to-title {
      font-size: ${isHalf ? '9pt' : '10pt'};
      font-weight: 700;
      font-style: italic;
      color: #2a5c73;
      margin-bottom: 2px;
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
    table.items {
      width: 100%;
      border-collapse: collapse;
      border-top: 1.2px solid #334155;
      border-bottom: 1.2px solid #334155;
      font-size: ${isHalf ? '7.5pt' : '8.2pt'};
    }
    table.items thead {
      display: table-header-group;
    }
    table.items th {
      padding: ${isHalf ? '3px 4px' : '5px 5px'};
      border-bottom: 1px solid #475569;
      font-weight: 700;
      font-size: ${isHalf ? '6.8pt' : '7.4pt'};
      letter-spacing: 0.3px;
      color: #0f172a;
      text-transform: uppercase;
      background: #ffffff;
    }
    table.items td {
      padding: ${isHalf ? '2.5px 4px' : '4.5px 5px'};
      vertical-align: top;
      border-bottom: 1px solid #f1f5f9;
    }
    table.items tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    table.items .col-alt {
      background: #f8fafc;
    }
    table.items .ctr { text-align: center; }
    table.items .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    table.items .desc { text-align: left; }
    table.items .amt { font-weight: 700; color: #0f172a; }
    .item-title {
      font-weight: 600;
      color: #0f172a;
    }
    .item-sub {
      font-size: ${isHalf ? '6.8pt' : '7.4pt'};
      color: #475569;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      margin-top: 1px;
    }
    table.items tr.total-row td {
      border-top: 1.2px solid #334155;
      border-bottom: none;
      font-weight: 700;
      padding: ${isHalf ? '3px 4px' : '5px 5px'};
      background: #ffffff;
    }
    .bottom-section {
      display: grid;
      grid-template-columns: 1.45fr 1fr;
      gap: 12px;
      margin-top: ${isHalf ? '5px' : '10px'};
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .words-line {
      font-size: ${isHalf ? '7.5pt' : '8.3pt'};
      font-weight: 600;
      color: #0f172a;
      margin-bottom: ${isHalf ? '3px' : '6px'};
    }
    table.gst-summary {
      width: 100%;
      border-collapse: collapse;
      font-size: ${isHalf ? '6.6pt' : '7.3pt'};
      margin-bottom: ${isHalf ? '4px' : '6px'};
    }
    table.gst-summary th,
    table.gst-summary td {
      border: 1px solid #cbd5e1;
      padding: ${isHalf ? '1.5px 4px' : '2.5px 5px'};
    }
    table.gst-summary th {
      background: #f1f5f9;
      font-weight: 700;
      text-align: left;
    }
    table.gst-summary .num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .terms-block {
      font-size: ${isHalf ? '6.8pt' : '7.5pt'};
      color: #334155;
    }
    .note-heading {
      color: #2a5c73;
      font-weight: 700;
      margin-bottom: 1px;
    }
    .terms-text {
      white-space: pre-line;
      margin: 0;
    }
    .totals-table {
      width: 100%;
      border-collapse: collapse;
      font-size: ${isHalf ? '7.5pt' : '8.4pt'};
    }
    .totals-table td {
      padding: ${isHalf ? '1.5px 2px' : '3px 2px'};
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
      font-size: ${isHalf ? '9pt' : '10.2pt'};
      font-weight: 800;
      color: #0f172a;
      padding: ${isHalf ? '3px 2px' : '4px 2px'};
    }
    .payment-line {
      margin-top: 4px;
      text-align: right;
      font-size: ${isHalf ? '7pt' : '7.8pt'};
      color: #475569;
    }
    .footer-sign-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-top: ${isHalf ? '6px' : '16px'};
      padding-top: 3px;
      border-top: 1px dashed #cbd5e1;
      font-size: ${isHalf ? '6.8pt' : '7.5pt'};
      color: #475569;
    }
    .sign-label {
      color: #2a5c73;
      font-weight: 700;
      letter-spacing: 0.4px;
    }
    .footer-note {
      font-style: italic;
      color: #64748b;
      text-align: right;
    }
  </style>
</head>
<body>
  <div class="preview-stage">
    <div class="${sheetClass}">
      ${cancelledWatermark}
      <div>
        <div class="header-top">
          <div>${logoHtml}</div>
          <div class="inv-title-box">
            <div class="inv-tax-label">TAX INVOICE</div>
            <div class="inv-no">${escapeHtml(invoice.invoice_no)}</div>
            <div class="inv-date"><strong>Date</strong> ${escapeHtml(date)}${time ? ` &bull; ${escapeHtml(time)}` : ''}</div>
          </div>
        </div>

        <div class="accent-bar"></div>

        <div class="parties-grid">
          <div>
            <div class="shop-name">${escapeHtml(shop.shop_name)}</div>
            ${shop.shop_address ? `<div class="party-line">${escapeHtml(shop.shop_address)}</div>` : ''}
            ${shop.shop_phone ? `<div class="party-line">Ph: ${escapeHtml(shop.shop_phone)}</div>` : ''}
            <div class="party-line party-strong">GSTIN: ${escapeHtml(shop.gstin)}</div>
          </div>
          <div>
            <div class="bill-to-title">Bill to:</div>
            <div class="party-line party-strong">${escapeHtml(invoice.customer_name || '')}</div>
            ${invoice.customer_address ? `<div class="party-line">${escapeHtml(invoice.customer_address)}</div>` : ''}
            ${invoice.customer_phone ? `<div class="party-line">Ph: ${escapeHtml(invoice.customer_phone)}</div>` : ''}
            <div class="party-line">Place of Supply: ${escapeHtml(formatPlaceOfSupply(invoice.customer_state || shop.shop_state))}</div>
          </div>
        </div>

        <table class="items">
          <thead>
            <tr>
              <th class="ctr" style="width: 22px;">No</th>
              <th class="desc">Product / Description</th>
              <th class="num" style="width: 28px;">Qty</th>
              <th class="num" style="width: 58px;">Rate</th>
              <th class="num" style="width: 60px;">Taxable</th>
              <th class="ctr" style="width: 34px;">GST</th>
              ${isInter ? '<th class="num" style="width: 56px;">IGST</th>' : '<th class="num" style="width: 50px;">CGST</th><th class="num" style="width: 50px;">SGST</th>'}
              <th class="num" style="width: 64px;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
            <tr class="total-row">
              <td></td>
              <td class="num">TOTAL</td>
              <td class="num">${totalQty}</td>
              <td class="col-alt"></td>
              <td class="num">${formatMoney2(invoice.subtotal)}</td>
              <td class="col-alt"></td>
              ${totalRowTaxCols}
              <td class="num amt">${formatMoney2(summary.rawTotalPaise)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div>
        <div class="bottom-section">
          <div>
            <div class="words-line">Total: ${escapeHtml(summary.amountInWords)}</div>
            <table class="gst-summary">
              <thead>
                <tr>
                  <th>GST %</th>
                  <th class="num">Taxable</th>
                  ${isInter ? '<th class="num">IGST</th>' : '<th class="num">CGST</th><th class="num">SGST</th>'}
                  <th class="num">Total Tax</th>
                </tr>
              </thead>
              <tbody>
                ${gstBreakdownRows}
              </tbody>
            </table>
            <div class="terms-block">
              <div class="note-heading">Note:</div>
              <p class="terms-text">${escapeHtml(shop.terms_text || 'Goods Once Sold Will Not Be Taken Back.\nProducts under warranty will be covered from authorised service centre.\nThis is a computer generated bill signature is not required.')}</p>
              ${invoice.notes ? `<div style="margin-top: 2px;"><strong>Remarks:</strong> ${escapeHtml(invoice.notes)}</div>` : ''}
            </div>
          </div>

          <div>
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
            <div class="payment-line">
              ${formatPaymentModeHtml(invoice.payment_mode, invoice.payment_details)}
            </div>
          </div>
        </div>

        <div class="footer-sign-row">
          <div class="sign-label">AUTHORIZED SIGNATORY &mdash; ${escapeHtml(shop.shop_name)}</div>
          <div class="footer-note">${escapeHtml(shop.bill_footer_note || 'Thank you for your business!')}</div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

