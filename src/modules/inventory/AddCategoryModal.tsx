import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Modal } from '../../components/Modal';
import { getErrorMessage } from '../../lib/errors';
import { useToastStore } from '../../stores/toastStore';

import type { CategoryItem } from '../../types/api';

const schema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(100, 'Max 100 characters'),
  type: z.enum(['accessory', 'other']),
  hasBrands: z.boolean()
});

type FormValues = z.infer<typeof schema>;

interface AddCategoryModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (created?: CategoryItem) => void;
  zIndexClass?: string;
}

export function AddCategoryModal({ open, onClose, onCreated, zIndexClass }: AddCategoryModalProps) {
  const showToast = useToastStore((s) => s.showToast);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting }
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      type: 'accessory',
      hasBrands: false
    }
  });

  useEffect(() => {
    if (open) {
      setServerError(null);
      reset({ name: '', type: 'accessory', hasBrands: false });
    }
  }, [open, reset]);

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      const catName = values.name.trim().toUpperCase();
      const created = await window.api.categories.create({
        name: catName,
        type: values.type,
        hasBrands: values.hasBrands
      });
      showToast(`Category "${catName}" created`, 'success');
      onCreated(created);
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  };

  return (
    <Modal open={open} title="Add New Category" onClose={onClose} maxWidthClass="max-w-md" zIndexClass={zIndexClass}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {serverError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {serverError}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Category Name *</label>
          <input
            type="text"
            placeholder="e.g. EARBUDS, TEMPERED GLASS"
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
          <label className="mb-1 block text-xs font-medium text-slate-700">Type</label>
          <select
            {...register('type')}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
          >
            <option value="accessory">Accessory-style</option>
            <option value="other">Other</option>
          </select>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm font-medium text-slate-800">
          <input
            type="checkbox"
            {...register('hasBrands')}
            className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
          />
          <span>Has brands (follows Brand → Model flow)</span>
        </label>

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
            {isSubmitting ? 'Saving...' : 'Create Category'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

