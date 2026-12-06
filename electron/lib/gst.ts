export interface LineTaxInput {
  unitPricePaise: number; // GST-inclusive selling price per unit
  quantity: number;
  taxPercent: number; // 0 | 5 | 12 | 18 | 28
  isInterState: boolean;
}

export interface LineTaxResult {
  lineTotalPaise: number;
  taxableValuePaise: number;
  taxAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
}

export interface BillLineInput {
  unitPricePaise: number;
  quantity: number;
  taxPercent: number;
}

export interface GstRateBucket {
  taxPercent: number;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
}

export interface BillSummaryResult {
  isInterState: boolean;
  lines: LineTaxResult[];
  rateBreakdown: GstRateBucket[];
  subtotalTaxablePaise: number;
  totalCgstPaise: number;
  totalSgstPaise: number;
  totalIgstPaise: number;
  totalTaxPaise: number;
  rawTotalPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  amountInWords: string;
}

/**
 * Pure GST-inclusive extraction.
 * CGST and SGST are always strictly equal (50/50 split).
 * Any fractional paisa difference is reconciled through the taxable amount and final round-off.
 */
export function calculateLineGst(input: LineTaxInput): LineTaxResult {
  const lineTotalPaise = Math.round(input.unitPricePaise * input.quantity);
  if (input.taxPercent <= 0) {
    return {
      lineTotalPaise,
      taxableValuePaise: lineTotalPaise,
      taxAmountPaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0
    };
  }

  const rawTaxable = Math.round((lineTotalPaise * 100) / (100 + input.taxPercent));
  const rawTax = lineTotalPaise - rawTaxable;

  if (input.isInterState) {
    return {
      lineTotalPaise,
      taxableValuePaise: rawTaxable,
      taxAmountPaise: rawTax,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: rawTax
    };
  }

  // CGST and SGST must always be strictly equal
  const cgstPaise = Math.round(rawTax / 2);
  const sgstPaise = cgstPaise;
  const taxAmountPaise = cgstPaise + sgstPaise;
  const taxableValuePaise = lineTotalPaise - taxAmountPaise;

  return {
    lineTotalPaise,
    taxableValuePaise,
    taxAmountPaise,
    cgstPaise,
    sgstPaise,
    igstPaise: 0
  };
}

export function isInterStateSupply(shopState: string, customerState?: string | null): boolean {
  const cust = (customerState ?? '').trim();
  const shop = shopState.trim();
  if (!cust || !shop) {
    return false;
  }
  return cust.toLowerCase() !== shop.toLowerCase();
}

export function calculateBillSummary(params: {
  lines: BillLineInput[];
  shopState: string;
  customerState?: string | null;
  forceInterState?: boolean;
}): BillSummaryResult {
  const interState =
    params.forceInterState !== undefined
      ? params.forceInterState
      : isInterStateSupply(params.shopState, params.customerState);

  const computedLines = params.lines.map((line) =>
    calculateLineGst({
      unitPricePaise: line.unitPricePaise,
      quantity: line.quantity,
      taxPercent: line.taxPercent,
      isInterState: interState
    })
  );

  const bucketMap = new Map<number, GstRateBucket>();
  let subtotalTaxablePaise = 0;
  let totalCgstPaise = 0;
  let totalSgstPaise = 0;
  let totalIgstPaise = 0;
  let totalTaxPaise = 0;
  let rawTotalPaise = 0;

  params.lines.forEach((lineInput, idx) => {
    const res = computedLines[idx];
    subtotalTaxablePaise += res.taxableValuePaise;
    totalCgstPaise += res.cgstPaise;
    totalSgstPaise += res.sgstPaise;
    totalIgstPaise += res.igstPaise;
    totalTaxPaise += res.taxAmountPaise;
    rawTotalPaise += res.lineTotalPaise;

    const existing = bucketMap.get(lineInput.taxPercent) ?? {
      taxPercent: lineInput.taxPercent,
      taxableValuePaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalTaxPaise: 0
    };
    existing.taxableValuePaise += res.taxableValuePaise;
    existing.cgstPaise += res.cgstPaise;
    existing.sgstPaise += res.sgstPaise;
    existing.igstPaise += res.igstPaise;
    existing.totalTaxPaise += res.taxAmountPaise;
    bucketMap.set(lineInput.taxPercent, existing);
  });

  const grandTotalPaise = Math.round(rawTotalPaise / 100) * 100;
  const roundOffPaise = grandTotalPaise - rawTotalPaise;

  const rateBreakdown = Array.from(bucketMap.values()).sort((a, b) => a.taxPercent - b.taxPercent);

  return {
    isInterState: interState,
    lines: computedLines,
    rateBreakdown,
    subtotalTaxablePaise,
    totalCgstPaise,
    totalSgstPaise,
    totalIgstPaise,
    totalTaxPaise,
    rawTotalPaise,
    roundOffPaise,
    grandTotalPaise,
    amountInWords: amountInWords(grandTotalPaise)
  };
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen'
];

const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const unit = n % 10;
  return unit > 0 ? `${TENS[ten]} ${ONES[unit]}` : TENS[ten];
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';

  const parts: string[] = [];
  const crore = Math.floor(num / 10_000_000);
  const remAfterCrore = num % 10_000_000;
  const lakh = Math.floor(remAfterCrore / 100_000);
  const remAfterLakh = remAfterCrore % 100_000;
  const thousand = Math.floor(remAfterLakh / 1000);
  const remAfterThousand = remAfterLakh % 1000;
  const hundred = Math.floor(remAfterThousand / 100);
  const rest = remAfterThousand % 100;

  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigitsToWords(rest));

  return parts.join(' ');
}

export function amountInWords(paise: number): string {
  const safePaise = Math.max(0, Math.round(paise));
  const rupees = Math.floor(safePaise / 100);
  const remPaise = safePaise % 100;

  if (remPaise === 0) {
    return `₹ ${integerToIndianWords(rupees)} Only`;
  }
  if (rupees === 0) {
    return `₹ ${twoDigitsToWords(remPaise)} Paise Only`;
  }
  return `₹ ${integerToIndianWords(rupees)} and ${twoDigitsToWords(remPaise)} Paise Only`;
}
