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

/**
 * Pure GST-inclusive extraction per Section 6.4.
 * When GST has an odd paisa on intra-state split, the extra paisa goes to SGST.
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

  const taxableValuePaise = Math.round((lineTotalPaise * 100) / (100 + input.taxPercent));
  const taxAmountPaise = lineTotalPaise - taxableValuePaise;

  if (input.isInterState) {
    return {
      lineTotalPaise,
      taxableValuePaise,
      taxAmountPaise,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: taxAmountPaise
    };
  }

  const cgstPaise = Math.floor(taxAmountPaise / 2);
  const sgstPaise = taxAmountPaise - cgstPaise;

  return {
    lineTotalPaise,
    taxableValuePaise,
    taxAmountPaise,
    cgstPaise,
    sgstPaise,
    igstPaise: 0
  };
}

