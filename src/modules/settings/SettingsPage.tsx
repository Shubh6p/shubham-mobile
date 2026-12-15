import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  Building2,
  Database,
  FileCheck2,
  FolderOpen,
  HardDriveDownload,
  HardDriveUpload,
  ImagePlus,
  Save,
  Settings,
  ShieldCheck,
  Trash2
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { INDIAN_STATES } from '../../lib/indianStates';
import { getErrorMessage } from '../../lib/errors';
import { formatIndianDateTime } from '../../lib/invoiceTemplate';
import { useToastStore } from '../../stores/toastStore';
import type { AppInfo, AutoBackupEntry } from '../../types/api';

const TAX_OPTIONS = [0, 5, 12, 18, 28];

const settingsSchema = z.object({
  shop_name: z.string().trim().min(1, 'Shop name is required').max(100, 'Max 100 characters'),
  shop_address: z.string().trim().min(1, 'Shop address is required').max(300, 'Max 300 characters'),
  shop_phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'Phone must be 10 digits starting with 6-9'),
  shop_state: z.string().trim().min(1, 'Shop state is required'),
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
    .regex(/^[A-Za-z0-9-]+$/, 'Letters, numbers, and hyphens only'),
  start_invoice_number: z
    .number({ invalid_type_error: 'Enter a valid number' })
    .int('Must be a whole number')
    .min(1, 'Minimum starting bill number is 1')
    .max(999999, 'Max 999,999'),
  default_tax_percent: z.number().refine((v) => TAX_OPTIONS.includes(v), 'Select valid GST %'),
  default_payment_mode: z.enum(['cash', 'upi', 'card', 'mixed', 'emi']),
  low_stock_default: z.number().int().min(0, 'Must be >= 0').max(999, 'Max 999'),
  terms_text: z.string().trim().max(500, 'Max 500 characters'),
  bill_footer_note: z.string().trim().max(250, 'Max 250 characters')
});

type SettingsFormValues = z.infer<typeof settingsSchema>;

interface SettingsPageProps {
  onShopNameUpdated?: (shopName: string) => void;
}

export function SettingsPage({ onShopNameUpdated }: SettingsPageProps) {
  const showToast = useToastStore((s) => s.showToast);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [autoBackupDir, setAutoBackupDir] = useState<string>('');
  const [autoBackups, setAutoBackups] = useState<AutoBackupEntry[]>([]);
  const [lastAutoBackupTime, setLastAutoBackupTime] = useState<string | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{ filePath: string; schemaVersion: number } | null>(
    null
  );
  const [restoring, setRestoring] = useState(false);
  const [loading, setLoading] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting, isDirty }
  } = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      shop_name: 'SHUBHAM MOBILE',
      shop_address: 'Bus Stand, Basopatti\nMadhubani, PIN Code 847225, India',
      shop_phone: '9934072665',
      shop_state: 'Bihar',
      gstin: '10BDSPP7152G1ZF',
      invoice_prefix: 'SM',
      start_invoice_number: 1,
      default_tax_percent: 18,
      default_payment_mode: 'cash',
      low_stock_default: 2,
      terms_text:
        'Goods Once Sold Will Not Be Taken Back.\nProducts under warranty will be covered from authorised service centre.\nThis is a computer generated bill signature is not required.',
      bill_footer_note: 'Thankyou for shopping with\nSHUBHAM MOBILE!'
    }
  });

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        const [info, all, logo, backupOverview] = await Promise.all([
          window.api.system.getAppInfo(),
          window.api.settings.getAll(),
          window.api.settings.getLogoDataUrl(),
          window.api.backup.getOverview()
        ]);
        setAppInfo(info);
        setLogoDataUrl(logo);
        setAutoBackupDir(backupOverview.autoBackupDir);
        setAutoBackups(backupOverview.autoBackups);
        setLastAutoBackupTime(backupOverview.lastAutoBackupTime ?? null);

        const paymentMode =
          all.default_payment_mode === 'upi' ||
          all.default_payment_mode === 'card' ||
          all.default_payment_mode === 'mixed' ||
          all.default_payment_mode === 'emi'
            ? all.default_payment_mode
            : 'cash';

        reset({
          shop_name: all.shop_name || 'SHUBHAM MOBILE',
          shop_address: all.shop_address || 'Bus Stand, Basopatti\nMadhubani, PIN Code 847225, India',
          shop_phone: all.shop_phone || '9934072665',
          shop_state: all.shop_state || 'Bihar',
          gstin: all.gstin || '10BDSPP7152G1ZF',
          invoice_prefix: all.invoice_prefix || 'SM',
          start_invoice_number: Number.parseInt(all.start_invoice_number || '1', 10) || 1,
          default_tax_percent: Number.parseInt(all.default_tax_percent || '18', 10) || 18,
          default_payment_mode: paymentMode,
          low_stock_default: Number.parseInt(all.low_stock_default || '2', 10) || 2,
          terms_text:
            all.terms_text ??
            'Goods Once Sold Will Not Be Taken Back.\nProducts under warranty will be covered from authorised service centre.\nThis is a computer generated bill signature is not required.',
          bill_footer_note: all.bill_footer_note ?? 'Thankyou for shopping with\nSHUBHAM MOBILE!'
        });
      } catch (err) {
        showToast(getErrorMessage(err), 'error');
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [reset, showToast]);

  const previewValues = watch();

  const onSubmit = async (values: SettingsFormValues) => {
    setServerError(null);
    try {
      const saved = await window.api.settings.save({
        ...values,
        gstin: values.gstin.toUpperCase()
      });
      reset({
        ...values,
        gstin: saved.gstin
      });
      onShopNameUpdated?.(saved.shop_name);
      showToast('Settings saved successfully', 'success');
    } catch (err) {
      const msg = getErrorMessage(err);
      setServerError(msg);
      showToast(msg, 'error');
    }
  };

  const handleUploadLogo = async () => {
    try {
      const url = await window.api.settings.uploadLogo();
      if (url) {
        setLogoDataUrl(url);
        showToast('Shop logo updated', 'success');
      }
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleRemoveLogo = async () => {
    try {
      await window.api.settings.removeLogo();
      setLogoDataUrl(null);
      showToast('Shop logo removed', 'info');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Loading settings...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
            <Settings className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Settings</h1>
            <p className="text-sm text-slate-500">
              Shop profile, GST details, billing defaults, and invoice header preview.
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {serverError && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {serverError}
            </div>
          )}

          {/* Shop Profile */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-5 flex items-center gap-2 border-b border-slate-100 pb-3">
              <Building2 className="h-4 w-4 text-teal-600" />
              <h2 className="text-base font-semibold text-slate-900">Shop Profile</h2>
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {logoDataUrl ? (
                    <img src={logoDataUrl} alt="Shop logo" className="h-full w-full object-contain" />
                  ) : (
                    <span className="text-xs font-medium text-slate-400">No Logo</span>
                  )}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-slate-800">Shop Logo (Optional)</p>
                  <p className="text-xs text-slate-500">Displayed in the top-left corner of printed A4 bills.</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleUploadLogo()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <ImagePlus className="h-4 w-4" />
                    <span>{logoDataUrl ? 'Change Logo' : 'Upload Logo'}</span>
                  </button>
                  {logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveLogo()}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Shop Name *</label>
                  <input
                    type="text"
                    {...register('shop_name')}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                  />
                  {errors.shop_name && <p className="mt-1 text-xs text-rose-600">{errors.shop_name.message}</p>}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Phone (10 digits) *</label>
                  <input
                    type="text"
                    maxLength={10}
                    {...register('shop_phone')}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-500 focus:outline-none"
                  />
                  {errors.shop_phone && <p className="mt-1 text-xs text-rose-600">{errors.shop_phone.message}</p>}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">GSTIN *</label>
                  <input
                    type="text"
                    maxLength={15}
                    {...register('gstin')}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-teal-500 focus:outline-none"
                  />
                  {errors.gstin && <p className="mt-1 text-xs text-rose-600">{errors.gstin.message}</p>}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Shop State * (Drives CGST/SGST vs IGST)</label>
                  <select
                    {...register('shop_state')}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  {errors.shop_state && <p className="mt-1 text-xs text-rose-600">{errors.shop_state.message}</p>}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Shop Address *</label>
                <textarea
                  rows={3}
                  {...register('shop_address')}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                />
                {errors.shop_address && <p className="mt-1 text-xs text-rose-600">{errors.shop_address.message}</p>}
              </div>
            </div>
          </section>

          {/* Billing & Inventory Defaults */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-5 flex items-center gap-2 border-b border-slate-100 pb-3">
              <FileCheck2 className="h-4 w-4 text-teal-600" />
              <h2 className="text-base font-semibold text-slate-900">Billing &amp; Inventory Defaults</h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Invoice Prefix *</label>
                <input
                  type="text"
                  maxLength={15}
                  {...register('invoice_prefix')}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-teal-500 focus:outline-none"
                />
                {errors.invoice_prefix && (
                  <p className="mt-1 text-xs text-rose-600">{errors.invoice_prefix.message}</p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Start Bill No. From *</label>
                <input
                  type="number"
                  min={1}
                  max={999999}
                  placeholder="e.g. 1 or 500"
                  {...register('start_invoice_number', { valueAsNumber: true })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-500 focus:outline-none"
                />
                {errors.start_invoice_number && (
                  <p className="mt-1 text-xs text-rose-600">{errors.start_invoice_number.message}</p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Default GST %</label>
                <select
                  {...register('default_tax_percent', { valueAsNumber: true })}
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
                <label className="mb-1 block text-xs font-medium text-slate-700">Default Payment</label>
                <select
                  {...register('default_payment_mode')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="mixed">Mixed</option>
                  <option value="emi">EMI</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Low Stock Limit</label>
                <input
                  type="number"
                  min={0}
                  max={999}
                  {...register('low_stock_default', { valueAsNumber: true })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                />
                {errors.low_stock_default && (
                  <p className="mt-1 text-xs text-rose-600">{errors.low_stock_default.message}</p>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Terms &amp; Warranty Note</label>
                <textarea
                  rows={3}
                  {...register('terms_text')}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Bill Footer Message</label>
                <textarea
                  rows={3}
                  {...register('bill_footer_note')}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
              {isDirty && <span className="text-xs font-medium text-amber-600">Unsaved changes</span>}
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-teal-700 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{isSubmitting ? 'Saving...' : 'Save Settings'}</span>
              </button>
            </div>
          </section>
        </div>

        {/* Right Column: Test Bill Header Preview + About */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
              Test Bill Header Preview
            </h2>
            <div className="rounded-xl border border-slate-300 bg-white p-4 text-xs text-slate-800">
              <div className="flex items-start justify-between gap-3 border-b-2 border-slate-700 pb-3">
                <div className="flex items-start gap-3">
                  {logoDataUrl && (
                    <img src={logoDataUrl} alt="Logo" className="h-10 w-10 shrink-0 object-contain" />
                  )}
                  <div>
                    <p className="text-sm font-bold tracking-wide text-slate-900 uppercase">
                      {previewValues.shop_name || 'SHUBHAM MOBILE'}
                    </p>
                    <p className="mt-0.5 whitespace-pre-line text-[11px] text-slate-600">
                      {previewValues.shop_address}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-700">
                      State: {previewValues.shop_state} | Phone: {previewValues.shop_phone}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] font-semibold text-slate-900">
                      GSTIN: {(previewValues.gstin || '').toUpperCase()}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs font-bold text-slate-900">TAX INVOICE</p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                    {(previewValues.invoice_prefix || 'SM').toUpperCase()}-2026-27-{String(previewValues.start_invoice_number || 1).padStart(5, '0')}
                  </p>
                </div>
              </div>
              {previewValues.terms_text && (
                <p className="mt-3 whitespace-pre-line border-t border-dashed border-slate-200 pt-2 text-[10px] text-slate-500">
                  Note: {previewValues.terms_text}
                </p>
              )}
            </div>
            <p className="mt-2.5 text-xs text-slate-500">
              A4 portrait half-sheet layout, GST-inclusive pricing.
            </p>
          </section>

          {appInfo && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-800">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>Data Safety &amp; Backups</span>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={backingUp}
                    onClick={async () => {
                      setBackingUp(true);
                      try {
                        const res = await window.api.backup.backupNow();
                        if (!res.canceled && res.filePath) {
                          const overview = await window.api.backup.getOverview();
                          setAutoBackups(overview.autoBackups);
                          setLastAutoBackupTime(overview.lastAutoBackupTime ?? null);
                          showToast(`Backup saved to ${res.filePath}`, 'success');
                        }
                      } catch (err) {
                        showToast(getErrorMessage(err), 'error');
                      } finally {
                        setBackingUp(false);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-700 disabled:opacity-60"
                  >
                    <HardDriveUpload className="h-4 w-4" />
                    <span>{backingUp ? 'Backing up...' : 'Backup Now'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={restoring}
                    onClick={async () => {
                      try {
                        const picked = await window.api.backup.chooseRestoreFile();
                        if (picked.canceled || !picked.filePath) return;
                        if (!picked.valid) {
                          showToast(picked.error || 'Selected file is not a valid backup.', 'error');
                          return;
                        }
                        setPendingRestore({
                          filePath: picked.filePath,
                          schemaVersion: picked.schemaVersion
                        });
                      } catch (err) {
                        showToast(getErrorMessage(err), 'error');
                      }
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <HardDriveDownload className="h-4 w-4" />
                    <span>Restore Backup</span>
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-800">
                      Daily Auto-Backup: Active (last 30 kept)
                    </p>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await window.api.backup.selectDirectory();
                          if (!res.canceled && res.dirPath) {
                            setAutoBackupDir(res.dirPath);
                            const overview = await window.api.backup.getOverview();
                            setAutoBackups(overview.autoBackups);
                            setLastAutoBackupTime(overview.lastAutoBackupTime ?? null);
                            showToast(`Backup folder changed to: ${res.dirPath}`, 'success');
                          }
                        } catch (err) {
                          showToast(getErrorMessage(err), 'error');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-700 shadow-xs hover:bg-slate-100"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-teal-600" />
                      <span>Change Folder</span>
                    </button>
                  </div>
                  {autoBackupDir && (
                    <p className="mt-1.5 break-all font-mono text-[11px] text-slate-700">
                      Folder: {autoBackupDir}
                    </p>
                  )}
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    {autoBackups.length === 0
                      ? 'No auto-backups recorded yet.'
                      : `Latest File: ${autoBackups[0].fileName} • ${autoBackups.length} file(s) kept`}
                  </p>
                  {lastAutoBackupTime && (
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      <span>
                        Auto-backed up till:{' '}
                        {(() => {
                          const dt = formatIndianDateTime(lastAutoBackupTime);
                          return `${dt.date} ${dt.time}`;
                        })()}
                      </span>
                    </p>
                  )}
                </div>
              </div>
            </section>
          )}

          {appInfo && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Database className="h-4 w-4 text-teal-600" />
                <span>About &amp; Data Folder</span>
              </div>
              <dl className="space-y-3 text-xs">
                <div>
                  <dt className="text-slate-500">App Version</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">v{appInfo.appVersion}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Database Schema Version</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">v{appInfo.schemaVersion}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">SQLite Database</dt>
                  <dd className="mt-0.5 break-all font-mono text-[11px] text-slate-700">{appInfo.dbPath}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">User Data Folder</dt>
                  <dd className="mt-0.5 break-all font-mono text-[11px] text-slate-700">{appInfo.userDataPath}</dd>
                </div>
              </dl>
            </section>
          )}
        </div>
      </form>

      <ConfirmDialog
        open={Boolean(pendingRestore)}
        title="Restore Database from Backup?"
        message={`Restore from:\n${pendingRestore?.filePath ?? ''} (schema v${pendingRestore?.schemaVersion ?? '?'})\n\nA safety copy of your current database will be saved automatically, and Shubham Mobile will restart.`}
        confirmLabel="Restore & Restart"
        busy={restoring}
        onCancel={() => !restoring && setPendingRestore(null)}
        onConfirm={async () => {
          if (!pendingRestore || restoring) return;
          setRestoring(true);
          try {
            await window.api.backup.restoreFromFile(pendingRestore.filePath);
            showToast('Backup restored! Restarting app...', 'success');
          } catch (err) {
            showToast(getErrorMessage(err), 'error');
            setRestoring(false);
            setPendingRestore(null);
          }
        }}
      />
    </div>
  );
}
