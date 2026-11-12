import { useEffect, useState } from 'react';
import { Modal } from '../../components/Modal';
import { getErrorMessage } from '../../lib/errors';
import { isValidImei } from '../../lib/validators';
import { useToastStore } from '../../stores/toastStore';
import type { StockItem } from '../../types/api';

interface EditStockItemModalProps {
  open: boolean;
  item: StockItem | null;
  isPhone: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

export function EditStockItemModal({ open, item, isPhone, onClose, onUpdated }: EditStockItemModalProps) {
  const showToast = useToastStore((s) => s.showToast);
  const [imei1, setImei1] = useState('');
  const [imei2, setImei2] = useState('');
  const [serialNo, setSerialNo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && item) {
      setImei1(item.imei1 ?? '');
      setImei2(item.imei2 ?? '');
      setSerialNo(item.serial_no ?? '');
      setError(null);
    }
  }, [open, item]);

  if (!item) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isPhone) {
      if (!isValidImei(imei1.trim())) {
        setError('IMEI 1 must be 15 digits and pass Luhn check.');
        return;
      }
      if (imei2.trim().length > 0 && !isValidImei(imei2.trim())) {
        setError('IMEI 2 must be 15 digits and pass Luhn check.');
        return;
      }
      if (imei2.trim().length > 0 && imei1.trim() === imei2.trim()) {
        setError('IMEI 2 must be different from IMEI 1.');
        return;
      }
    } else if (serialNo.trim().length === 0) {
      setError('Serial number (S/N) is required.');
      return;
    }

    const previousSnapshot = {
      id: item.id,
      imei1: item.imei1 ?? undefined,
      imei2: item.imei2 ?? undefined,
      serialNo: item.serial_no ?? undefined
    };

    try {
      setSaving(true);
      await window.api.stock.update({
        id: item.id,
        imei1: isPhone ? imei1.trim() : undefined,
        imei2: isPhone && imei2.trim().length > 0 ? imei2.trim() : undefined,
        serialNo: !isPhone ? serialNo.trim() : undefined
      });
      onUpdated();
      onClose();
      showToast('Unit identifier updated', 'success', {
        durationMs: 5000,
        actionLabel: 'Undo',
        onAction: async () => {
          await window.api.stock.update(previousSnapshot);
          onUpdated();
          showToast('Unit identifier reverted', 'info');
        }
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title={isPhone ? 'Edit Phone IMEI' : 'Edit Serial Number'} onClose={onClose} maxWidthClass="max-w-md">
      <form onSubmit={handleSave} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        {isPhone ? (
          <>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">IMEI 1 (15 digits) *</label>
              <input
                type="text"
                maxLength={15}
                value={imei1}
                onChange={(e) => setImei1(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">IMEI 2 (Optional)</label>
              <input
                type="text"
                maxLength={15}
                value={imei2}
                onChange={(e) => setImei2(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </>
        ) : (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Serial Number (S/N) *</label>
            <input
              type="text"
              value={serialNo}
              onChange={(e) => setSerialNo(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none"
            />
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
            disabled={saving}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Update'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

