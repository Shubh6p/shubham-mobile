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
  lowStockLimit: z.number().int().min(0).max(9999)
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
