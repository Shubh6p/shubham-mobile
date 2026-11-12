import { useEffect, useState } from 'react';
import { Database, Settings } from 'lucide-react';
import type { AppInfo } from '../../types/api';

export function SettingsPage() {
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [settings, setSettings] = useState<Record<string, string>>({});

  useEffect(() => {
    void Promise.all([window.api.system.getAppInfo(), window.api.settings.getAll()]).then(
      ([info, allSettings]) => {
        setAppInfo(info);
        setSettings(allSettings);
      }
    );
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
          <Settings className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Settings</h1>
          <p className="text-sm text-slate-500">
            Shop profile editor will be implemented in Phase 3. Current database status is shown below.
          </p>
        </div>
      </div>

      {appInfo && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Database className="h-4 w-4 text-indigo-600" />
            <span>Database &amp; Environment Info</span>
          </div>
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">SQLite Database Path</dt>
              <dd className="mt-0.5 break-all font-mono text-xs text-slate-800">{appInfo.dbPath}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Schema Version</dt>
              <dd className="mt-0.5 font-medium text-slate-800">v{appInfo.schemaVersion}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Default Tax %</dt>
              <dd className="mt-0.5 font-medium text-slate-800">{settings.default_tax_percent ?? '18'}%</dd>
            </div>
            <div>
              <dt className="text-slate-500">Invoice Prefix</dt>
              <dd className="mt-0.5 font-medium text-slate-800">{settings.invoice_prefix ?? 'INV'}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}

