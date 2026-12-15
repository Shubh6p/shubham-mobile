import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Plus } from 'lucide-react';
import { Modal } from './Modal';
import { isValidImei } from '../lib/validators';
import { paiseToRupees, rupeesToPaise } from '../lib/money';
import { getErrorMessage } from '../lib/errors';
import { useToastStore } from '../stores/toastStore';
import type { BrandItem, CategoryItem, ProductItem, SaveProductResult } from '../types/api';
import { AddCategoryModal } from '../modules/inventory/AddCategoryModal';
import { AddBrandModal } from '../modules/inventory/AddBrandModal';

const RAM_OPTIONS = ['2 GB', '3 GB', '4 GB', '6 GB', '8 GB', '12 GB', '16 GB'];
const STORAGE_OPTIONS = ['32 GB', '64 GB', '128 GB', '256 GB', '512 GB', '1 TB'];
const TAX_OPTIONS = [0, 5, 12, 18, 28];

const formSchema = z.object({
  categoryId: z.number().int().positive('Select a category'),
  brandId: z.number().int().nullable().optional(),
  name: z.string().trim().min(1, 'Product name is required').max(100, 'Max 100 characters'),
  colour: z.string().trim().max(100).optional(),
  ram: z.string().trim().max(50).optional(),
  storage: z.string().trim().max(50).optional(),
  priceRupees: z
    .string()
    .trim()
    .min(1, 'Price is required')
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v) && Number.parseFloat(v) > 0, 'Enter a valid price (> 0, max 2 decimals)'),
  taxPercent: z.number().refine((v) => TAX_OPTIONS.includes(v), 'Select valid GST %'),
  trackBySerial: z.boolean(),
  imei1: z.string().trim().optional(),
  imei2: z.string().trim().optional(),
  serialNo: z.string().trim().max(100).optional(),
  quantity: z.string().trim().optional()
});

type FormValues = z.infer<typeof formSchema>;

interface ProductFormProps {
  open: boolean;
  onClose: () => void;
  onSaved: (result: SaveProductResult) => void;
  categories: CategoryItem[];
  onCategoryCreated?: (newCategory: CategoryItem) => void;
  initialCategoryId?: number;
  initialBrandId?: number | null;
  lockCategoryAndBrand?: boolean;
  initialProduct?: ProductItem | null;
  defaultTaxPercent?: number;
}

export function ProductForm({
  open,
  onClose,
  onSaved,
  categories,
  onCategoryCreated,
  initialCategoryId,
  initialBrandId,
  lockCategoryAndBrand = false,
  initialProduct = null,
  defaultTaxPercent = 18
}: ProductFormProps) {
  const showToast = useToastStore((s) => s.showToast);
  const [internalCategories, setInternalCategories] = useState<CategoryItem[]>(categories);
  const [brands, setBrands] = useState<BrandItem[]>([]);
  const [showAddCategoryModal, setShowAddCategoryModal] = useState(false);
  const [showAddBrandModal, setShowAddBrandModal] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setInternalCategories(categories);
  }, [categories]);

  const fallbackCatId = initialProduct?.category_id ?? initialCategoryId ?? internalCategories[0]?.id ?? 0;

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    setFocus,
    setValue,
    formState: { errors }
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      categoryId: fallbackCatId,
      brandId: initialProduct?.brand_id ?? initialBrandId ?? null,
      name: initialProduct?.name ?? '',
      colour: initialProduct?.colour ?? '',
      ram: initialProduct?.ram ?? '',
      storage: initialProduct?.storage ?? '',
      priceRupees: initialProduct ? String(paiseToRupees(initialProduct.price)) : '',
      taxPercent: initialProduct?.tax_percent ?? defaultTaxPercent,
      trackBySerial: initialProduct ? initialProduct.track_mode === 'unit' : false,
      imei1: '',
      imei2: '',
      serialNo: '',
      quantity: '1'
    }
  });

  const selectedCategoryId = watch('categoryId');
  const selectedBrandIdValue = watch('brandId');
  const trackBySerial = watch('trackBySerial');
  const selectedCategory = internalCategories.find((c) => c.id === selectedCategoryId);
  const isPhoneStyle = selectedCategory?.type === 'phone';
  const isPhoneType = selectedCategory?.type === 'phone';

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    const catId = initialProduct?.category_id ?? initialCategoryId ?? internalCategories[0]?.id ?? 0;
    reset({
      categoryId: catId,
      brandId: initialProduct?.brand_id ?? initialBrandId ?? null,
      name: initialProduct?.name ?? '',
      colour: initialProduct?.colour ?? '',
      ram: initialProduct?.ram ?? '',
      storage: initialProduct?.storage ?? '',
      priceRupees: initialProduct ? String(paiseToRupees(initialProduct.price)) : '',
      taxPercent: initialProduct?.tax_percent ?? defaultTaxPercent,
      trackBySerial: initialProduct ? initialProduct.track_mode === 'unit' : false,
      imei1: '',
      imei2: '',
      serialNo: '',
      quantity: '1'
    });
  }, [open, initialCategoryId, initialBrandId, initialProduct, defaultTaxPercent, internalCategories, reset]);

  useEffect(() => {
    if (!open || !selectedCategory || selectedCategory.has_brands !== 1) {
      setBrands([]);
      return;
    }

    let cancelled = false;
    window.api.brands.listByCategory(selectedCategory.id).then((list) => {
      if (cancelled) return;
      setBrands(list);
    });
    return () => {
      cancelled = true;
    };
  }, [open, selectedCategory]);

  // Sync <select> DOM value after brand <option> elements mount
  useEffect(() => {
    if (!open || !selectedCategory || selectedCategory.has_brands !== 1 || brands.length === 0) {
      return;
    }
    const currentBrand = watch('brandId');
    if (currentBrand && brands.some((b) => b.id === currentBrand)) {
      setValue('brandId', currentBrand);
      return;
    }
    const preferred =
      (initialProduct?.brand_id && brands.some((b) => b.id === initialProduct.brand_id)
        ? initialProduct.brand_id
        : null) ??
      (initialBrandId && brands.some((b) => b.id === initialBrandId) ? initialBrandId : null) ??
      null;
    setValue('brandId', preferred);
  }, [open, selectedCategory, brands, initialProduct, initialBrandId, setValue, watch]);

  const submitWithMode = async (values: FormValues, addAnother: boolean) => {
    setServerError(null);

    if (selectedCategory?.has_brands === 1 && !values.brandId) {
      setError('brandId', { message: 'Select a brand' });
      return;
    }

    if (isPhoneType && (!values.colour || values.colour.trim().length === 0)) {
      setError('colour', { message: 'Colour is required for mobile phones' });
      return;
    }

    if (isPhoneStyle) {
      const imei1 = (values.imei1 ?? '').trim();
      const imei2 = (values.imei2 ?? '').trim();
      if (!isValidImei(imei1)) {
        setError('imei1', { message: 'IMEI 1 must be 15 digits and pass Luhn check' });
        return;
      }
      if (imei2.length > 0 && !isValidImei(imei2)) {
        setError('imei2', { message: 'IMEI 2 must be 15 digits and pass Luhn check' });
        return;
      }
      if (imei2.length > 0 && imei1 === imei2) {
        setError('imei2', { message: 'IMEI 2 must be different from IMEI 1' });
        return;
      }
    } else if (values.trackBySerial) {
      if (!values.serialNo || values.serialNo.trim().length === 0) {
        setError('serialNo', { message: 'Serial number (S/N) is required' });
        return;
      }
    } else {
      const qty = Number.parseInt(values.quantity ?? '', 10);
      if (!Number.isInteger(qty) || qty < 1) {
        setError('quantity', { message: 'Quantity must be a whole number >= 1' });
        return;
      }
    }

    try {
      setSubmitting(true);
      if (initialProduct && initialProduct.track_mode === 'quantity' && values.trackBySerial) {
        await window.api.products.update({
          id: initialProduct.id,
          name: values.name.trim().toUpperCase(),
          colour: values.colour?.trim() || undefined,
          pricePaise: rupeesToPaise(Number.parseFloat(values.priceRupees)),
          taxPercent: values.taxPercent,
          lowStockLimit: initialProduct.low_stock_limit,
          trackMode: 'unit'
        });
      }

      const result = await window.api.products.save({
        categoryId: values.categoryId,
        brandId: selectedCategory?.has_brands === 1 ? (values.brandId ?? null) : null,
        name: values.name.trim().toUpperCase(),
        colour: values.colour?.trim() || undefined,
        ram: isPhoneStyle ? values.ram?.trim() || undefined : undefined,
        storage: isPhoneStyle ? values.storage?.trim() || undefined : undefined,
        pricePaise: rupeesToPaise(Number.parseFloat(values.priceRupees)),
        taxPercent: values.taxPercent,
        trackMode: isPhoneStyle || values.trackBySerial ? 'unit' : 'quantity',
        imei1: isPhoneStyle ? values.imei1?.trim() : undefined,
        imei2: isPhoneStyle && values.imei2?.trim() ? values.imei2.trim() : undefined,
        serialNo: !isPhoneStyle && values.trackBySerial ? values.serialNo?.trim() : undefined,
        quantity: !isPhoneStyle && !values.trackBySerial ? Number.parseInt(values.quantity ?? '1', 10) : undefined
      });

      onSaved(result);
      showToast(
        result.mergedExisting
          ? `Added stock to ${result.product.name}`
          : `Saved ${result.product.name}`,
        'success'
      );

      if (addAnother) {
        setValue('imei1', '');
        setValue('imei2', '');
        setValue('serialNo', '');
        window.setTimeout(() => {
          if (isPhoneStyle) {
            setFocus('imei1');
          } else if (values.trackBySerial) {
            setFocus('serialNo');
          } else {
            setFocus('name');
          }
        }, 20);
      } else {
        onClose();
      }
    } catch (err) {
      const msg = getErrorMessage(err);
      setServerError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCategoryCreated = (created?: CategoryItem) => {
    if (created) {
      setInternalCategories((prev) => {
        if (prev.some((c) => c.id === created.id)) return prev;
        return [...prev, created];
      });
      setValue('categoryId', created.id, { shouldValidate: true });
      setValue('brandId', null);
      onCategoryCreated?.(created);
    }
  };

  const handleBrandCreated = async (created?: BrandItem) => {
    if (selectedCategory) {
      const refreshed = await window.api.brands.listByCategory(selectedCategory.id);
      setBrands(refreshed);
      if (created) {
        setValue('brandId', created.id, { shouldValidate: true });
      }
    }
  };

  const title = initialProduct
    ? `Add Stock: ${initialProduct.name}`
    : isPhoneType
      ? 'Add Mobile Phone'
      : `Add ${selectedCategory?.name ?? 'Product'}`;

  return (
    <>
      <Modal open={open} title={title} onClose={onClose} maxWidthClass="max-w-xl">
        <form
          onSubmit={handleSubmit((vals) => submitWithMode(vals, false))}
          className="space-y-4"
        >
          {serverError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {serverError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-700">Category *</label>
                {!lockCategoryAndBrand && !initialProduct && (
                  <button
                    type="button"
                    onClick={() => setShowAddCategoryModal(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600 hover:text-teal-700 hover:underline"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add New Category</span>
                  </button>
                )}
              </div>
              <select
                disabled={lockCategoryAndBrand || Boolean(initialProduct)}
                value={selectedCategoryId ?? ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '__add_new__') {
                    setShowAddCategoryModal(true);
                    return;
                  }
                  const num = Number(raw);
                  setValue('categoryId', num, { shouldValidate: true });
                  setValue('brandId', null);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none disabled:bg-slate-100"
              >
                {internalCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
                {!lockCategoryAndBrand && !initialProduct && (
                  <option value="__add_new__">+ Add New Category...</option>
                )}
              </select>
              {errors.categoryId && <p className="mt-1 text-xs text-rose-600">{errors.categoryId.message}</p>}
            </div>

            {selectedCategory?.has_brands === 1 && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700">Brand *</label>
                  {!lockCategoryAndBrand && !initialProduct && (
                    <button
                      type="button"
                      onClick={() => setShowAddBrandModal(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600 hover:text-teal-700 hover:underline"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add New Brand</span>
                    </button>
                  )}
                </div>
                <select
                  disabled={lockCategoryAndBrand || Boolean(initialProduct)}
                  value={selectedBrandIdValue ?? ''}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '__add_new__') {
                      setShowAddBrandModal(true);
                      return;
                    }
                    setValue('brandId', raw === '' ? null : Number(raw), { shouldValidate: true });
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none disabled:bg-slate-100"
                >
                  <option value="">Select brand</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                  {!lockCategoryAndBrand && !initialProduct && (
                    <option value="__add_new__">+ Add New Brand...</option>
                  )}
                </select>
                {errors.brandId && <p className="mt-1 text-xs text-rose-600">{errors.brandId.message}</p>}
              </div>
            )}
          </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {isPhoneType ? 'Mobile Phone Name *' : 'Product Name *'}
            </label>
            <input
              type="text"
              placeholder={isPhoneType ? 'e.g. REALME NARZO 60' : 'e.g. 33W SUPERVOOC CHARGER'}
              {...register('name', {
                onChange: (e) => {
                  e.target.value = e.target.value.toUpperCase();
                }
              })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase text-slate-900 focus:border-teal-500 focus:outline-none"
            />
            {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Colour {isPhoneType ? '*' : '(Optional)'}
            </label>
            <input
              type="text"
              placeholder="e.g. Dark Purple"
              {...register('colour')}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
            />
            {errors.colour && <p className="mt-1 text-xs text-rose-600">{errors.colour.message}</p>}
          </div>
        </div>

        {isPhoneStyle && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">RAM</label>
              <input
                type="text"
                list="ram-presets"
                placeholder="e.g. 8 GB"
                {...register('ram')}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
              />
              <datalist id="ram-presets">
                {RAM_OPTIONS.map((opt) => (
                  <option key={opt} value={opt} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Storage</label>
              <input
                type="text"
                list="storage-presets"
                placeholder="e.g. 128 GB"
                {...register('storage')}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
              />
              <datalist id="storage-presets">
                {STORAGE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt} />
                ))}
              </datalist>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Selling Price (₹ incl. GST) *
            </label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="e.g. 12999"
              {...register('priceRupees')}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
            />
            {errors.priceRupees && <p className="mt-1 text-xs text-rose-600">{errors.priceRupees.message}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Default GST % *</label>
            <select
              {...register('taxPercent', { valueAsNumber: true })}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
            >
              {TAX_OPTIONS.map((rate) => (
                <option key={rate} value={rate}>
                  {rate}% GST
                </option>
              ))}
            </select>
          </div>
        </div>

        {isPhoneStyle ? (
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">IMEI 1 (15 digits) *</label>
              <input
                type="text"
                maxLength={15}
                placeholder="Scan or type 15-digit IMEI"
                {...register('imei1')}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
              />
              {errors.imei1 && <p className="mt-1 text-xs text-rose-600">{errors.imei1.message}</p>}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">IMEI 2 (Optional)</label>
              <input
                type="text"
                maxLength={15}
                placeholder="Optional dual-SIM IMEI"
                {...register('imei2')}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
              />
              {errors.imei2 && <p className="mt-1 text-xs text-rose-600">{errors.imei2.message}</p>}
            </div>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800">
              <input
                type="checkbox"
                disabled={Boolean(initialProduct && initialProduct.track_mode === 'unit')}
                {...register('trackBySerial')}
                className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>Track each item by serial number</span>
            </label>

            {initialProduct && initialProduct.track_mode === 'quantity' && trackBySerial && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <strong>Warning:</strong> If you track this by serial number now, your existing stock quantity (
                <strong>{initialProduct.stock_count}</strong>) for this product will be set to{' '}
                <strong>0</strong>, and you will have to add a serial number for each stock unit.
              </div>
            )}

            {trackBySerial ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Serial Number (S/N) *</label>
                <input
                  type="text"
                  placeholder="Scan or type serial number"
                  {...register('serialNo')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
                />
                {errors.serialNo && <p className="mt-1 text-xs text-rose-600">{errors.serialNo.message}</p>}
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Quantity to Add *</label>
                <input
                  type="number"
                  min={1}
                  {...register('quantity')}
                  className="w-36 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
                />
                {errors.quantity && <p className="mt-1 text-xs text-rose-600">{errors.quantity.message}</p>}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>

          {(isPhoneStyle || trackBySerial) && (
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit((vals) => submitWithMode(vals, true))}
              className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-medium text-teal-700 hover:bg-teal-100 disabled:opacity-50"
            >
              Save &amp; Add Another
            </button>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-teal-600 px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-teal-700 disabled:opacity-50"
          >
            {submitting ? 'Saving...' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>

    {showAddCategoryModal && (
      <AddCategoryModal
        open={showAddCategoryModal}
        onClose={() => setShowAddCategoryModal(false)}
        onCreated={handleCategoryCreated}
        zIndexClass="z-60"
      />
    )}

    {showAddBrandModal && selectedCategory && (
      <AddBrandModal
        open={showAddBrandModal}
        categoryId={selectedCategory.id}
        categoryName={selectedCategory.name}
        onClose={() => setShowAddBrandModal(false)}
        onCreated={(created) => void handleBrandCreated(created)}
        zIndexClass="z-60"
      />
    )}
  </>
  );
}

