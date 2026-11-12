import { useState } from 'react';
import { AlertTriangle, FolderOpen, HardDriveDownload, RefreshCw, ShieldAlert } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { getErrorMessage } from '../lib/errors';
import { formatIndianDateTime } from '../lib/invoiceTemplate';
import { useToastStore } from '../stores/toastStore';
import type { StartupStatus } from '../types/api';

interface RecoveryScreenProps {
  status: StartupStatus;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function RecoveryScreen({ status }: RecoveryScreenProps) {
  const showToast = useToastStore((s) => s.showToast);
  const [confirmRestorePath, setConfirmRestorePath] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleBrowseBackup = async () => {
    if (busy) return;
    try {
      const picked = await window.api.backup.chooseRestoreFile();
      if (picked.canceled || !picked.filePath) return;
      if (!picked.valid) {
        showToast(picked.error || 'Selected file is not a valid Shubham Mobile backup.', 'error');
        return;
      }
      setConfirmRestorePath(picked.filePath);
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleConfirmRestore = async () => {
    if (!confirmRestorePath || busy) return;
    setBusy(true);
    try {
      await window.api.backup.restoreFromFile(confirmRestorePath);
      showToast('Backup restored. Restarting application...', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
      setBusy(false);
      setConfirmRestorePath(null);
    }
  };

  const handleConfirmReset = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await window.api.backup.resetCorruptDb();
      showToast('Archived damaged database. Restarting fresh...', 'info');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
      setBusy(false);
      setConfirmResetOpen(false);
    }
  };

  const latestBackup = status.autoBackups[0] ?? null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 p-6">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-white p-8 shadow-2xl">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Database Recovery Required</h1>
            <p className="mt-1 text-sm text-slate-600">
              The shop database could not be opened cleanly. No bills or stock changes can happen until
              a valid database is restored.
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4" />
            <span>Error Details</span>
          </div>
          <p className="mt-1 font-mono break-all">{status.dbError || 'Database integrity check failed.'}</p>
          <p className="mt-2 text-[11px] text-rose-700">
            Database Path: <span className="font-mono">{status.dbPath}</span>
          </p>
        </div>

        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Available Backups ({status.autoBackups.length})
              </h2>
              <p className="text-xs text-slate-500">
                Folder: <span className="font-mono">{status.autoBackupDir}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBrowseBackup()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <FolderOpen className="h-4 w-4" />
                <span>Choose Backup File...</span>
              </button>

              {latestBackup && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmRestorePath(latestBackup.filePath)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                >
                  <HardDriveDownload className="h-4 w-4" />
                  <span>Restore Latest Backup</span>
                </button>
              )}
            </div>
          </div>

          {status.autoBackups.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-600">
              No automatic backups found in <span className="font-mono">{status.autoBackupDir}</span>.
              Use <strong>Choose Backup File...</strong> if you saved a manual backup elsewhere.
            </div>
          ) : (
            <ul className="max-h-56 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200">
              {status.autoBackups.map((entry) => {
                const { date, time } = formatIndianDateTime(entry.modifiedAt);
                return (
                  <li key={entry.filePath} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-semibold text-slate-900">
                        {entry.fileName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {date} {time} &bull; {formatBytes(entry.sizeBytes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmRestorePath(entry.filePath)}
                      className="shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Restore
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-4">
          <p className="text-xs text-slate-500">
            A safety copy of the current file will be saved before any changes.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmResetOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Start Fresh Empty DB</span>
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmRestorePath)}
        title="Restore Database from Backup?"
        message={`Restore from:\n${confirmRestorePath ?? ''}\n\nA safety copy of the damaged database will be kept automatically before restarting the app.`}
        confirmLabel="Restore & Restart"
        busy={busy}
        onCancel={() => !busy && setConfirmRestorePath(null)}
        onConfirm={() => void handleConfirmRestore()}
      />

      <ConfirmDialog
        open={confirmResetOpen}
        title="Start With Fresh Empty Database?"
        message="This will move the damaged database aside to your Documents/ShopBackups folder and restart the app with an empty shop database. Only do this if you have no backup to restore."
        confirmLabel="Archive & Start Fresh"
        busy={busy}
        onCancel={() => !busy && setConfirmResetOpen(false)}
        onConfirm={() => void handleConfirmReset()}
      />
    </div>
  );
}
