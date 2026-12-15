import { RotateCcw } from 'lucide-react';
import { formatInr, rupeesToPaise } from '../lib/money';
import type { DownpaymentMode } from '../stores/billingStore';

const PROVIDER_PRESETS = [
  'Bajaj Finserv',
  'TVS Credit',
  'HDB',
  'Home Credit',
  'Samsung Finance+',
  'HDFC'
];

const TENURE_PRESETS = [6, 8, 9, 12];

export interface EmiFormValues {
  provider: string;
  loanRef: string;
  downpaymentText: string;
  downpaymentMode: DownpaymentMode;
  tenureText: string;
  monthlyText: string;
}

export function validateAndBuildEmiDetails(
  values: EmiFormValues,
  grandTotalPaise: number
): { ok: true; json: string } | { ok: false; error: string } {
  const downpaymentNum = values.downpaymentText.trim()
    ? Number.parseFloat(values.downpaymentText)
    : 0;
  if (!Number.isFinite(downpaymentNum) || downpaymentNum < 0) {
    return { ok: false, error: 'Downpayment must be ₹0 or greater.' };
  }
  const downpaymentPaise = rupeesToPaise(downpaymentNum);
  if (downpaymentPaise > grandTotalPaise) {
    return {
      ok: false,
      error: `Downpayment (${formatInr(downpaymentPaise)}) cannot exceed the phone/bill total (${formatInr(grandTotalPaise)}).`
    };
  }

  const tenureMonths = Number.parseInt(values.tenureText.trim(), 10);
  if (!Number.isInteger(tenureMonths) || tenureMonths < 1 || tenureMonths > 120) {
    return { ok: false, error: 'Loan period must be between 1 and 120 months.' };
  }

  const emiNum = Number.parseFloat(values.monthlyText.trim());
  if (!Number.isFinite(emiNum) || emiNum <= 0) {
    return { ok: false, error: 'Monthly EMI amount must be greater than ₹0.' };
  }
  const emiAmountPaise = rupeesToPaise(emiNum);

  return {
    ok: true,
    json: JSON.stringify({
      provider: values.provider.trim() || undefined,
      loanRef: values.loanRef.trim() || undefined,
      downpaymentPaise,
      downpaymentMode: values.downpaymentMode,
      tenureMonths,
      emiAmountPaise
    })
  };
}

interface EmiPaymentFieldsProps {
  grandTotalPaise: number;
  provider: string;
  loanRef: string;
  downpaymentText: string;
  downpaymentMode: DownpaymentMode;
  tenureText: string;
  monthlyText: string;
  onProviderChange: (val: string) => void;
  onLoanRefChange: (val: string) => void;
  onDownpaymentTextChange: (val: string) => void;
  onDownpaymentModeChange: (val: DownpaymentMode) => void;
  onTenureTextChange: (val: string) => void;
  onMonthlyTextChange: (val: string) => void;
  onReset: () => void;
}

export function EmiPaymentFields({
  grandTotalPaise,
  provider,
  loanRef,
  downpaymentText,
  downpaymentMode,
  tenureText,
  monthlyText,
  onProviderChange,
  onLoanRefChange,
  onDownpaymentTextChange,
  onDownpaymentModeChange,
  onTenureTextChange,
  onMonthlyTextChange,
  onReset
}: EmiPaymentFieldsProps) {
  const downpaymentNum = downpaymentText.trim() ? Number.parseFloat(downpaymentText) : 0;
  const downpaymentPaise = Number.isFinite(downpaymentNum) && downpaymentNum >= 0
    ? rupeesToPaise(downpaymentNum)
    : 0;
  const principalPaise = Math.max(0, grandTotalPaise - downpaymentPaise);

  const tenureMonths = Number.parseInt(tenureText.trim(), 10);
  const validTenure = Number.isInteger(tenureMonths) && tenureMonths >= 1 ? tenureMonths : 0;

  const emiNum = monthlyText.trim() ? Number.parseFloat(monthlyText) : 0;
  const emiPaise = Number.isFinite(emiNum) && emiNum > 0 ? rupeesToPaise(emiNum) : 0;

  const totalEmiPayablePaise = validTenure * emiPaise;
  const roundedTotalOutlayPaise = Math.round((downpaymentPaise + totalEmiPayablePaise) / 100) * 100;
  const financeChargePaise = roundedTotalOutlayPaise - grandTotalPaise;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 text-xs">
        <span className="font-semibold text-slate-700">3rd-Party EMI / Finance</span>
        <div className="flex items-center gap-2">
          <span className="font-semibold text-teal-700">
            Bill (GST): {formatInr(grandTotalPaise)}
          </span>
          <button
            type="button"
            onClick={onReset}
            title="Reset all EMI fields"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Finance Provider */}
      <div>
        <label className="mb-1 block text-[11px] font-medium text-slate-700">
          Finance Provider (Optional)
        </label>
        <input
          type="text"
          value={provider}
          onChange={(e) => onProviderChange(e.target.value)}
          placeholder="e.g. Bajaj Finserv, TVS Credit, HDB..."
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-teal-500 focus:outline-none"
        />
        <div className="mt-1.5 flex flex-wrap gap-1">
          {PROVIDER_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onProviderChange(p)}
              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                provider === p
                  ? 'border-teal-600 bg-teal-50 text-teal-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Downpayment & Mode */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-700">
            Downpayment (₹)
          </label>
          <input
            type="text"
            inputMode="decimal"
            value={downpaymentText}
            onChange={(e) => onDownpaymentTextChange(e.target.value)}
            placeholder="0"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-700">
            Downpayment Mode
          </label>
          <div className="grid grid-cols-3 gap-1">
            {(['cash', 'upi', 'card'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onDownpaymentModeChange(m)}
                className={`rounded-lg border py-1.5 text-[11px] font-semibold uppercase transition-colors ${
                  downpaymentMode === m
                    ? 'border-teal-600 bg-teal-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Loan Period & Monthly EMI */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-700">
            Loan Period (Months) <span className="text-rose-500">*</span>
          </label>
          <input
            type="number"
            min={1}
            max={120}
            value={tenureText}
            onChange={(e) => onTenureTextChange(e.target.value)}
            placeholder="12"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm focus:border-teal-500 focus:outline-none"
          />
          <div className="mt-1 flex flex-wrap gap-1">
            {TENURE_PRESETS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onTenureTextChange(String(m))}
                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                  tenureText === String(m)
                    ? 'border-teal-600 bg-teal-50 text-teal-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                {m}m
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-700">
            Monthly EMI (₹/mo) <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            inputMode="decimal"
            value={monthlyText}
            onChange={(e) => onMonthlyTextChange(e.target.value)}
            placeholder="Enter monthly EMI"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Loan / Approval Ref */}
      <div>
        <label className="mb-1 block text-[11px] font-medium text-slate-700">
          Loan / Approval ID (Optional)
        </label>
        <input
          type="text"
          value={loanRef}
          onChange={(e) => onLoanRefChange(e.target.value)}
          placeholder="e.g. BAJAJ-987654 / DO Number"
          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs focus:border-teal-500 focus:outline-none"
        />
      </div>

      {/* Live Breakdown */}
      <div className="space-y-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] text-slate-600">
        <div className="flex justify-between">
          <span>Financed Principal (Bill &minus; Downpayment):</span>
          <span className="font-mono font-semibold text-slate-800">{formatInr(principalPaise)}</span>
        </div>
        {validTenure > 0 && emiPaise > 0 && (
          <>
            <div className="flex justify-between">
              <span>Total EMIs ({validTenure} &times; {formatInr(emiPaise)}):</span>
              <span className="font-mono font-semibold text-slate-800">
                {formatInr(totalEmiPayablePaise)}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-1 font-semibold text-slate-900">
              <span>Total Customer Outlay (Rounded):</span>
              <span className="font-mono">{formatInr(roundedTotalOutlayPaise)}</span>
            </div>
            {financeChargePaise > 0 && (
              <div className="flex justify-between text-[10px] text-amber-700">
                <span>Finance / Interest Charges (3rd-party, non-GST):</span>
                <span className="font-mono font-semibold">+{formatInr(financeChargePaise)}</span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
