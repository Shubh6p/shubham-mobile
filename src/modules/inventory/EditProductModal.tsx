import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Modal } from '../../components/Modal';
import { getErrorMessage } from '../../lib/errors';
import { paiseToRupees, rupeesToPaise } from '../../lib/money';
import { useToastStore } from '../../stores/toastStore';
import type { ProductItem } from '../../types/api';

const TAX_OPTIONS = [0, 5, 12, 18, 28];

const schema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100, 'Max 100 characters'),
  colour: z.string().trim().max(100).optional(),
  ram: z.string().trim().max(50).optional(),
  storage: z.string().trim().max(50).optional(),
  priceRupees: z
    .string()
    .trim()
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && Number.parseFloat(v) > 0, 'Enter a valid price (> 0)'),
  taxPercent: z.number().refine((v) => TAX_OPTIONS.includes(v), 'Select valid GST %'),
  lowStockLimit: z.number().int().min(0, 'Must be >= 0').max(9999),
  quantity: z.number().int().min(0, 'Must be >= 0').max(100000).optional(),
  trackBySerial: z.boolean().optional()
});

type FormValues = z.infer<typeof schema>;

interface EditProductModalProps {
  open: boolean;
  product: ProductItem | null;
  onClose: () => void;
  onUpdated: () => void;
}

export function EditProductModal({ open, product, onClose, onUpdated }: EditProductModalProps) {
  const showToast = useToastStore((s) => s.showToast);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({
    resolver: zodResolver(schema)
  });

  const trackBySerial = watch('trackBySerial');

  useEffect(() => {
    if (open && product) {
      setServerError(null);
      reset({
        name: product.name,
        colour: product.colour ?? '',
        ram: product.ram ?? '',
        storage: product.storage ?? '',
        priceRupees: String(paiseToRupees(product.price)),
        taxPercent: product.tax_percent,
        lowStockLimit: product.low_stock_limit,
        quantity: product.track_mode === 'quantity' ? product.quantity : undefined,
        trackBySerial: product.track_mode === 'unit'
      });
    }
  }, [open, product, reset]);

  if (!product) return null;

  const isPhoneStyle = product.category_type === 'phone';

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    const previousSnapshot = {
      id: product.id,
      name: product.name,
      colour: product.colour ?? undefined,
      ram: isPhoneStyle ? product.ram ?? undefined : undefined,
      storage: isPhoneStyle ? product.storage ?? undefined : undefined,
      pricePaise: product.price,
      taxPercent: product.tax_percent,
      lowStockLimit: product.low_stock_limit,
      quantity: product.track_mode === 'quantity' ? product.quantity : undefined
    };
    try {
      await window.api.products.update({
        id: product.id,
        name: values.name.trim().toUpperCase(),
        colour: values.colour?.trim() || undefined,
        ram: isPhoneStyle ? values.ram?.trim() || undefined : undefined,
        storage: isPhoneStyle ? values.storage?.trim() || undefined : undefined,
        pricePaise: rupeesToPaise(Number.parseFloat(values.priceRupees)),
        taxPercent: values.taxPercent,
        lowStockLimit: values.lowStockLimit,
        quantity: product.track_mode === 'quantity' && !values.trackBySerial ? values.quantity : undefined,
        trackMode: product.track_mode === 'quantity' && values.trackBySerial ? 'unit' : undefined
      });
      onUpdated();
      onClose();
      showToast('Product updated for future bills', 'success', {
        durationMs: 5000,
        actionLabel: 'Undo',
        onAction: async () => {
          await window.api.products.update(previousSnapshot);
          onUpdated();
          showToast('Product changes reverted', 'info');
        }
      });
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  };

  return (
    <Modal open={open} title={`Edit ${product.name}`} onClose={onClose} maxWidthClass="max-w-lg">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Changes apply to <strong>future</strong> bills only. Existing saved invoices stay unchanged.
        </p>

        {serverError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {serverError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Name *</label>
            <input
              type="text"
              {...register('name', {
                onChange: (e) => {
                  e.target.value = e.target.value.toUpperCase();
                }
              })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase focus:border-teal-500 focus:outline-none"
            />
            {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Colour</label>
            <input
              type="text"
              {...register('colour')}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
        </div>

        {isPhoneStyle && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">RAM</label>
              <input
                type="text"
                {...register('ram')}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Storage</label>
              <input
                type="text"
                {...register('storage')}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Price (₹ incl. GST) *</label>
            <input
              type="text"
              inputMode="decimal"
              {...register('priceRupees')}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
            {errors.priceRupees && <p className="mt-1 text-xs text-rose-600">{errors.priceRupees.message}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Default GST %</label>
            <select
              {...register('taxPercent', { valueAsNumber: true })}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            >
              {TAX_OPTIONS.map((rate) => (
                <option key={rate} value={rate}>
                  {rate}%
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Low Stock Limit</label>
            <input
              type="number"
              min={0}
              {...register('lowStockLimit', { valueAsNumber: true })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
        </div>

        {product.track_mode === 'quantity' && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            {!isPhoneStyle && (
              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  {...register('trackBySerial')}
                  className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                <span>Track each item by serial number</span>
              </label>
            )}

            {trackBySerial ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <strong>Warning:</strong> If you track this by serial number now, your stock quantity (
                <strong>{product.quantity}</strong>) for this product will be set to <strong>0</strong>, and
                you will have to add a serial number for each stock unit using <strong>+ Unit</strong>.
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Stock Quantity</label>
                <input
                  type="number"
                  min={0}
                  {...register('quantity', { valueAsNumber: true })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                />
                {errors.quantity && <p className="mt-1 text-xs text-rose-600">{errors.quantity.message}</p>}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-xl bg-teal-600 px-5 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {isSubmitting ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

