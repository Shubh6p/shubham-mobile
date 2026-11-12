import { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { Modal } from '../../components/Modal';
import type { ProductItem, StockItem } from '../../types/api';

interface UnitPickerModalProps {
  open: boolean;
  product: ProductItem | null;
  units: StockItem[];
  onClose: () => void;
  onSelectUnit: (unit: StockItem) => void;
}

export function UnitPickerModal({ open, product, units, onClose, onSelectUnit }: UnitPickerModalProps) {
  const [filter, setFilter] = useState('');

  useEffect(() => {
    if (open) setFilter('');
  }, [open]);

  if (!product) return null;

  const filtered = units.filter((u) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.imei1 ?? '').toLowerCase().includes(q) ||
      (u.imei2 ?? '').toLowerCase().includes(q) ||
      (u.serial_no ?? '').toLowerCase().includes(q)
    );
  });

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && filtered.length === 1) {
      e.preventDefault();
      onSelectUnit(filtered[0]);
      onClose();
    }
  };

  return (
    <Modal open={open} title={`Pick Unit — ${product.name}`} onClose={onClose} maxWidthClass="max-w-md">
      <div className="space-y-3">
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Filter by IMEI or S/N (scan or type)..."
          className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none"
        />

        {filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No available units match your filter.</p>
        ) : (
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
            {filtered.map((unit) => (
              <li key={unit.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectUnit(unit);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-indigo-50"
                >
                  <div className="flex items-center gap-2.5">
                    <Smartphone className="h-4 w-4 text-indigo-600" />
                    <div>
                      <p className="font-mono text-sm font-medium text-slate-900">
                        {unit.imei1 ?? unit.serial_no}
                      </p>
                      {unit.imei2 && (
                        <p className="font-mono text-xs text-slate-500">IMEI 2: {unit.imei2}</p>
                      )}
                    </div>
                  </div>
                  <span className="rounded-lg bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                    Select
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

