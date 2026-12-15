import { z } from 'zod';

export function isValidImei(imei: string): boolean {
  if (!/^\d{15}$/.test(imei)) {
    return false;
  }

  let sum = 0;
  for (let i = 0; i < 15; i += 1) {
    let digit = Number.parseInt(imei[i], 10);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

export const ALLOWED_TAX_RATES = [0, 5, 12, 18, 28] as const;

export const trimmedNameSchema = z
  .string()
  .trim()
  .min(1, 'Name is required')
  .max(100, 'Name must be 100 characters or fewer');

export const categoryInputSchema = z.object({
  name: trimmedNameSchema,
  type: z.enum(['accessory', 'other']).default('accessory'),
  hasBrands: z.boolean().default(false)
});

export const brandInputSchema = z.object({
  categoryId: z.number().int().positive(),
  name: trimmedNameSchema
});

export const imeiSchema = z
  .string()
  .trim()
  .refine((val) => isValidImei(val), 'IMEI must be 15 digits and pass the Luhn check');

export const optionalImeiSchema = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined))
  .refine((val) => val === undefined || isValidImei(val), 'IMEI 2 must be 15 digits and pass the Luhn check');

export const saveProductInputSchema = z
  .object({
    categoryId: z.number().int().positive(),
    brandId: z.number().int().positive().nullable().optional(),
    name: trimmedNameSchema,
    colour: z.string().trim().max(100).optional(),
    ram: z.string().trim().max(50).optional(),
    storage: z.string().trim().max(50).optional(),
    pricePaise: z.number().int().positive('Price must be greater than 0'),
    taxPercent: z
      .number()
      .refine((val) => (ALLOWED_TAX_RATES as readonly number[]).includes(val), 'Tax % must be 0, 5, 12, 18, or 28'),
    trackMode: z.enum(['unit', 'quantity']),
    imei1: z.string().trim().optional(),
    imei2: optionalImeiSchema,
    serialNo: z.string().trim().max(100).optional(),
    quantity: z.number().int().min(1, 'Quantity must be at least 1').optional(),
    lowStockLimit: z.number().int().min(0).max(9999).optional()
  })
  .superRefine((data, ctx) => {
    if (data.imei1 && !isValidImei(data.imei1)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['imei1'],
        message: 'IMEI 1 must be 15 digits and pass the Luhn check'
      });
    }
    if (data.imei1 && data.imei2 && data.imei1 === data.imei2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['imei2'],
        message: 'IMEI 2 must be different from IMEI 1'
      });
    }
  });

export const updateProductInputSchema = z.object({
  id: z.number().int().positive(),
  name: trimmedNameSchema,
  colour: z.string().trim().max(100).optional(),
  ram: z.string().trim().max(50).optional(),
  storage: z.string().trim().max(50).optional(),
  pricePaise: z.number().int().positive('Price must be greater than 0'),
  taxPercent: z
    .number()
    .refine((val) => (ALLOWED_TAX_RATES as readonly number[]).includes(val), 'Tax % must be 0, 5, 12, 18, or 28'),
  lowStockLimit: z.number().int().min(0).max(9999),
  quantity: z.number().int().min(0).max(100000).optional(),
  trackMode: z.enum(['unit', 'quantity']).optional()
});

export const updateStockItemInputSchema = z
  .object({
    id: z.number().int().positive(),
    imei1: z.string().trim().optional(),
    imei2: optionalImeiSchema,
    serialNo: z.string().trim().max(100).optional()
  })
  .superRefine((data, ctx) => {
    if (data.imei1 && !isValidImei(data.imei1)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['imei1'],
        message: 'IMEI 1 must be 15 digits and pass the Luhn check'
      });
    }
    if (data.imei1 && data.imei2 && data.imei1 === data.imei2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['imei2'],
        message: 'IMEI 2 must be different from IMEI 1'
      });
    }
  });

export const settingsUpdateSchema = z.object({
  shop_name: trimmedNameSchema,
  shop_address: z.string().trim().min(1, 'Shop address is required').max(300, 'Address max 300 characters'),
  shop_phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'Phone must be 10 digits starting with 6-9'),
  shop_state: z.string().trim().min(1, 'Shop state is required').max(100),
  gstin: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine(
      (v) => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v),
      'GSTIN must be 15 valid characters (e.g. 10BDSPP7152G1ZF)'
    ),
  invoice_prefix: z
    .string()
    .trim()
    .min(1, 'Invoice prefix is required')
    .max(15, 'Max 15 characters')
    .regex(/^[A-Za-z0-9-]+$/, 'Only letters, numbers, and hyphens allowed'),
  start_invoice_number: z
    .union([z.string(), z.number()])
    .optional()
    .transform((v) => (v === undefined || v === '' ? undefined : Number(v)))
    .refine(
      (v) => v === undefined || (Number.isInteger(v) && v >= 1 && v <= 999999),
      'Start invoice number must be a number between 1 and 999999'
    )
    .transform((v) => (v !== undefined ? String(v) : undefined)),
  default_tax_percent: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => (ALLOWED_TAX_RATES as readonly number[]).includes(v), 'Tax % must be 0, 5, 12, 18, or 28')
    .transform((v) => String(v)),
  default_payment_mode: z.enum(['cash', 'upi', 'card', 'mixed', 'emi']),
  low_stock_default: z
    .union([z.string(), z.number()])
    .transform((v) => Number(v))
    .refine((v) => Number.isInteger(v) && v >= 0 && v <= 999, 'Low stock limit must be 0 to 999')
    .transform((v) => String(v)),
  terms_text: z.string().trim().max(500).default(''),
  bill_footer_note: z.string().trim().max(250).default('')
});

export const customerUpsertSchema = z.object({
  name: trimmedNameSchema,
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'Mobile number must be 10 digits starting with 6-9'),
  village: z.string().trim().max(150).optional().default(''),
  district: z.string().trim().max(100).optional().default(''),
  state: z.string().trim().max(100).optional().default(''),
  pincode: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine((v) => v === '' || /^[1-9]\d{5}$/.test(v), 'Pincode must be 6 digits and cannot start with 0')
});

export const invoiceLineInputSchema = z.object({
  productId: z.number().int().positive('Invalid product'),
  stockItemId: z.number().int().positive().nullable().optional().default(null),
  unitPricePaise: z.number().int().positive('Selling price must be greater than ₹0'),
  taxPercent: z
    .number()
    .refine((v) => ALLOWED_TAX_RATES.includes(v as 0 | 5 | 12 | 18 | 28), 'GST % must be 0, 5, 12, 18, or 28'),
  quantity: z.number().int().positive('Quantity must be at least 1')
});

export const issueInvoiceSchema = z.object({
  customer: customerUpsertSchema,
  lines: z.array(invoiceLineInputSchema).min(1, 'Add at least one item to issue an invoice'),
  paymentMode: z.enum(['cash', 'upi', 'card', 'mixed', 'emi']),
  paymentDetails: z.string().trim().max(2000).optional().nullable().default(null),
  notes: z.string().trim().max(500).optional().default('')
});

export const updateInvoiceLineSchema = z.object({
  id: z.number().int().positive().optional(),
  productId: z.number().int().positive().optional(),
  stockItemId: z.number().int().positive().nullable().optional().default(null),
  description: z.string().trim().optional(),
  imeiOrSerial: z.string().trim().nullable().optional().default(null),
  quantity: z.number().int().positive().optional(),
  unitPricePaise: z.number().int().positive('Selling price must be greater than ₹0'),
  taxPercent: z.number().optional()
});

export const updateInvoiceSchema = z.object({
  invoiceId: z.number().int().positive('Invalid invoice ID'),
  customer: customerUpsertSchema,
  paymentMode: z.enum(['cash', 'upi', 'card', 'mixed', 'emi']),
  paymentDetails: z.string().trim().max(2000).optional().nullable().default(null),
  notes: z.string().trim().max(500).optional().default(''),
  lines: z.array(updateInvoiceLineSchema).min(1, 'Invoice must have at least one item').optional()
});

export const cancelInvoiceSchema = z.object({
  invoiceId: z.number().int().positive('Invalid invoice'),
  reason: z.string().trim().min(3, 'Please provide a cancellation reason (at least 3 characters)').max(300)
});

export const salesFilterSchema = z.object({
  fromDate: z.string().trim().optional().default(''),
  toDate: z.string().trim().optional().default(''),
  paymentMode: z.enum(['all', 'cash', 'upi', 'card', 'mixed', 'emi']).optional().default('all'),
  status: z.enum(['all', 'active', 'cancelled']).optional().default('all'),
  search: z.string().trim().max(100).optional().default(''),
  page: z.number().int().positive().optional().default(1),
  pageSize: z.number().int().positive().max(200).optional().default(50)
});



