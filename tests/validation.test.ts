import { describe, expect, it } from 'vitest';
import {
  ALLOWED_TAX_RATES,
  customerUpsertSchema,
  invoiceLineInputSchema,
  isValidImei,
  saveProductInputSchema,
  settingsUpdateSchema
} from '../electron/lib/validators';

describe('Phase 8 Validation Sweep (Section 11)', () => {
  it('enforces 15-digit Luhn IMEI validation', () => {
    expect(isValidImei('354928590167742')).toBe(true);
    expect(isValidImei('354928590167743')).toBe(false); // bad Luhn check digit
    expect(isValidImei('35492859016774')).toBe(false); // 14 digits
    expect(isValidImei('35492859016774a')).toBe(false); // non-digit
  });

  it('enforces 10-digit phone starting 6-9, 6-digit pincode not starting with 0, and trimmed names <= 100 chars', () => {
    expect(
      customerUpsertSchema.safeParse({
        name: '  Suresh Yadav  ',
        phone: '9934072665',
        pincode: '847225'
      }).success
    ).toBe(true);

    expect(
      customerUpsertSchema.safeParse({
        name: 'Test',
        phone: '5934072665' // starts with 5
      }).success
    ).toBe(false);

    expect(
      customerUpsertSchema.safeParse({
        name: 'Test',
        phone: '9934072665',
        pincode: '047225' // starts with 0
      }).success
    ).toBe(false);

    expect(
      customerUpsertSchema.safeParse({
        name: 'A'.repeat(101),
        phone: '9934072665'
      }).success
    ).toBe(false);
  });

  it('enforces positive price, allowed GST rates (0,5,12,18,28), and GSTIN format', () => {
    expect(ALLOWED_TAX_RATES).toEqual([0, 5, 12, 18, 28]);

    expect(
      invoiceLineInputSchema.safeParse({
        productId: 1,
        unitPricePaise: 0,
        taxPercent: 18,
        quantity: 1
      }).success
    ).toBe(false);

    expect(
      invoiceLineInputSchema.safeParse({
        productId: 1,
        unitPricePaise: 100000,
        taxPercent: 14, // invalid GST rate
        quantity: 1
      }).success
    ).toBe(false);

    expect(
      saveProductInputSchema.safeParse({
        categoryId: 2,
        name: 'Charger',
        pricePaise: -100,
        taxPercent: 18,
        trackMode: 'quantity',
        quantity: 1
      }).success
    ).toBe(false);

    expect(
      settingsUpdateSchema.safeParse({
        shop_name: 'SHUBHAM MOBILE',
        shop_address: 'Basopatti',
        shop_phone: '9934072665',
        shop_state: 'Bihar',
        gstin: 'INVALID_GSTIN',
        invoice_prefix: 'INV',
        default_tax_percent: 18,
        default_payment_mode: 'cash',
        low_stock_default: 2
      }).success
    ).toBe(false);
  });
});

