import { useEffect, useState } from 'react';
import { Layout } from './Layout';
import { RecoveryScreen } from './RecoveryScreen';
import type { NavRoute } from './Sidebar';
import { ToastContainer } from '../components/ToastContainer';
import { InventoryPage } from '../modules/inventory/InventoryPage';
import { BillingPage } from '../modules/billing/BillingPage';
import { CustomersPage } from '../modules/customers/CustomersPage';
import { InvoicesPage } from '../modules/invoices/InvoicesPage';
import { SalesPage } from '../modules/sales/SalesPage';
import { SettingsPage } from '../modules/settings/SettingsPage';
import type { StartupStatus } from '../types/api';

export default function App() {
  const [startupStatus, setStartupStatus] = useState<StartupStatus | null>(null);
  const [route, setRoute] = useState<NavRoute>('inventory');
  const [shopName, setShopName] = useState<string>('Shubham Mobile');
  const [pendingInvoiceId, setPendingInvoiceId] = useState<number | null>(null);

  useEffect(() => {
    window.api.system
      .getStartupStatus()
      .then((status) => {
        setStartupStatus(status);
        if (status.dbHealthy) {
          return window.api.settings.getAll().then((settings) => {
            if (settings.shop_name) {
              setShopName(settings.shop_name);
            }
          });
        }
        return undefined;
      })
      .catch(() => {
        setStartupStatus({
          dbHealthy: true,
          dbError: null,
          dbPath: '',
          autoBackupDir: '',
          autoBackups: []
        });
      });
  }, []);

  if (!startupStatus) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-900 text-sm text-slate-300">
        Initializing Shubham Mobile...
      </div>
    );
  }

  if (!startupStatus.dbHealthy) {
    return (
      <>
        <RecoveryScreen status={startupStatus} />
        <ToastContainer />
      </>
    );
  }

  const handleOpenInvoiceFromInventory = (invoiceId: number) => {
    setPendingInvoiceId(invoiceId);
    setRoute('invoices');
  };

  return (
    <Layout activeRoute={route} onSelectRoute={setRoute} shopName={shopName}>
      {route === 'inventory' && <InventoryPage onOpenInvoice={handleOpenInvoiceFromInventory} />}
      {route === 'billing' && <BillingPage />}
      {route === 'invoices' && (
        <InvoicesPage
          externalInvoiceId={pendingInvoiceId}
          onClearExternalInvoice={() => setPendingInvoiceId(null)}
        />
      )}
      {route === 'customers' && <CustomersPage />}
      {route === 'sales' && (
        <SalesPage
          initialInvoiceId={pendingInvoiceId}
          onInitialInvoiceHandled={() => setPendingInvoiceId(null)}
        />
      )}
      {route === 'settings' && <SettingsPage onShopNameUpdated={(name) => setShopName(name)} />}
    </Layout>
  );
}
