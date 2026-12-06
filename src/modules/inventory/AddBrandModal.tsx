import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Modal } from '../../components/Modal';
import { getErrorMessage } from '../../lib/errors';
import { useToastStore } from '../../stores/toastStore';

import type { BrandItem } from '../../types/api';

const schema = z.object({
  name: z.string().trim().min(1, 'Brand name is required').max(100, 'Max 100 characters')
});

type FormValues = z.infer<typeof schema>;

interface AddBrandModalProps {
  open: boolean;
  categoryId: number;
  categoryName: string;
  onClose: () => void;
  onCreated: (created?: BrandItem) => void;
  zIndexClass?: string;
}

export function AddBrandModal({ open, categoryId, categoryName, onClose, onCreated, zIndexClass }: AddBrandModalProps) {
  const showToast = useToastStore((s) => s.showToast);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '' }
  });

  useEffect(() => {
    if (open) {
      setServerError(null);
      reset({ name: '' });
    }
  }, [open, reset]);

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      const brandName = values.name.trim().toUpperCase();
      const created = await window.api.brands.create({ categoryId, name: brandName });
      showToast(`Brand "${brandName}" added`, 'success');
      onCreated(created);
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  };

  return (
    <Modal open={open} title={`Add Brand to ${categoryName}`} onClose={onClose} maxWidthClass="max-w-md" zIndexClass={zIndexClass}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {serverError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {serverError}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Brand Name *</label>
          <input
            type="text"
            placeholder="e.g. NOTHING, GOOGLE PIXEL"
            {...register('name', {
              onChange: (e) => {
                e.target.value = e.target.value.toUpperCase();
              }
            })}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase text-slate-900 focus:border-teal-500 focus:outline-none"
          />
          {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
        </div>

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
            {isSubmitting ? 'Saving...' : 'Add Brand'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

