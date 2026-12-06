import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { UserCheck } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { getErrorMessage } from '../../lib/errors';
import { INDIAN_STATES } from '../../lib/indianStates';
import { useToastStore } from '../../stores/toastStore';
import type { CustomerItem } from '../../types/api';
import { DistrictAutocomplete } from './DistrictAutocomplete';

const customerSchema = z.object({
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'Mobile number must be 10 digits starting with 6-9'),
  name: z.string().trim().min(1, 'Customer name is required').max(100, 'Max 100 characters'),
  village: z.string().trim().max(150),
  district: z.string().trim().max(100),
  state: z.string().trim().max(100),
  pincode: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[1-9]\d{5}$/.test(v), 'Pincode must be 6 digits and cannot start with 0')
});

type CustomerFormValues = z.infer<typeof customerSchema>;

interface CustomerModalProps {
  open: boolean;
  initialCustomer: CustomerItem | null;
  defaultState: string;
  onClose: () => void;
  onConfirm: (customer: CustomerItem) => void;
}

export function CustomerModal({
  open,
  initialCustomer,
  defaultState,
  onClose,
  onConfirm
}: CustomerModalProps) {
  const showToast = useToastStore((s) => s.showToast);
  const [returningCustomer, setReturningCustomer] = useState<CustomerItem | null>(null);
  const [stateLockedByDistrict, setStateLockedByDistrict] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setValue,
    formState: { errors, isSubmitting }
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      phone: '',
      name: '',
      village: '',
      district: '',
      state: defaultState,
      pincode: ''
    }
  });

  const phoneValue = watch('phone');
  const districtValue = watch('district');

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    setReturningCustomer(null);

    if (initialCustomer) {
      reset({
        phone: initialCustomer.phone,
        name: initialCustomer.name,
        village: initialCustomer.village ?? '',
        district: initialCustomer.district ?? '',
        state: initialCustomer.state ?? defaultState,
        pincode: initialCustomer.pincode ?? ''
      });
      setStateLockedByDistrict(Boolean(initialCustomer.district && initialCustomer.state));
    } else {
      reset({
        phone: '',
        name: '',
        village: '',
        district: '',
        state: defaultState,
        pincode: ''
      });
      setStateLockedByDistrict(false);
    }
  }, [open, initialCustomer, defaultState, reset]);

  useEffect(() => {
    if (!open) return;
    const trimmed = (phoneValue ?? '').trim();
    if (!/^[6-9]\d{9}$/.test(trimmed)) {
      setReturningCustomer(null);
      return;
    }
    if (initialCustomer && initialCustomer.phone === trimmed) {
      setReturningCustomer(null);
      return;
    }

    let cancelled = false;
    window.api.customers.findByPhone(trimmed).then((found) => {
      if (!cancelled) {
        setReturningCustomer(found);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, phoneValue, initialCustomer]);

  const applyReturningCustomer = () => {
    if (!returningCustomer) return;
    setValue('name', returningCustomer.name, { shouldValidate: true });
    setValue('village', returningCustomer.village ?? '');
    setValue('district', returningCustomer.district ?? '');
    setValue('state', returningCustomer.state ?? defaultState);
    setValue('pincode', returningCustomer.pincode ?? '');
    setStateLockedByDistrict(Boolean(returningCustomer.district && returningCustomer.state));
    setReturningCustomer(null);
    showToast(`Auto-filled details for ${returningCustomer.name}`, 'info');
  };

  const onSubmit = async (values: CustomerFormValues) => {
    setServerError(null);
    try {
      const saved = await window.api.customers.upsert({
        name: values.name.trim().toUpperCase(),
        phone: values.phone.trim(),
        village: values.village?.trim() || '',
        district: values.district?.trim() || '',
        state: values.state?.trim() || defaultState,
        pincode: values.pincode?.trim() || ''
      });
      onConfirm(saved);
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  };

  return (
    <Modal open={open} title="Customer Details" onClose={onClose} maxWidthClass="max-w-lg">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {serverError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {serverError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Mobile Number (10 digits) *</label>
            <input
              type="text"
              maxLength={10}
              inputMode="numeric"
              placeholder="e.g. 9934072665"
              {...register('phone')}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-500 focus:outline-none"
            />
            {errors.phone && <p className="mt-1 text-xs text-rose-600">{errors.phone.message}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Customer Name *</label>
            <input
              type="text"
              placeholder="e.g. Customer Name"
              {...register('name', {
                onChange: (e) => {
                  e.target.value = e.target.value.toUpperCase();
                }
              })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase focus:border-teal-500 focus:outline-none"
            />
            {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
          </div>
        </div>

        {returningCustomer && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3">
            <div className="flex items-center gap-2.5 text-sm text-teal-900">
              <UserCheck className="h-4 w-4 shrink-0 text-teal-600" />
              <span>
                Returning customer: <strong>{returningCustomer.name}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={applyReturningCustomer}
              className="shrink-0 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
            >
              Auto-fill
            </button>
          </div>
        )}

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="block text-xs font-medium text-slate-700">Village / Locality</label>
            <span className="text-[11px] text-slate-400">Shift+Enter or Enter for new line</span>
          </div>
          <textarea
            rows={2}
            placeholder="e.g. KUNDAL MADHIYA&#10;HARLAKHI"
            {...register('village')}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">District</label>
            <DistrictAutocomplete
              value={districtValue ?? ''}
              onChange={(d) => setValue('district', d)}
              onSelectEntry={(entry) => {
                setValue('district', entry.district);
                setValue('state', entry.state);
                setStateLockedByDistrict(true);
              }}
              onClearDistrict={() => {
                setStateLockedByDistrict(false);
              }}
              error={errors.district?.message}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              State {stateLockedByDistrict && <span className="text-slate-400">(auto-filled)</span>}
            </label>
            {stateLockedByDistrict ? (
              <input
                type="text"
                readOnly
                {...register('state')}
                className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-700 focus:outline-none"
              />
            ) : (
              <select
                {...register('state')}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
              >
                <option value="">Select state</option>
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="sm:w-1/2">
          <label className="mb-1 block text-xs font-medium text-slate-700">Pincode (6 digits)</label>
          <input
            type="text"
            maxLength={6}
            inputMode="numeric"
            placeholder="e.g. 847225"
            {...register('pincode')}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-500 focus:outline-none"
          />
          {errors.pincode && <p className="mt-1 text-xs text-rose-600">{errors.pincode.message}</p>}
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
            {isSubmitting ? 'Saving...' : 'Confirm Customer'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
