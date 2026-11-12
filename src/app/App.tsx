import { useEffect, useState } from 'react';
import { Layout } from './Layout';
import type { NavRoute } from './Sidebar';
import { InventoryPage } from '../modules/inventory/InventoryPage';
import { BillingPage } from '../modules/billing/BillingPage';
import { SalesPage } from '../modules/sales/SalesPage';
import { SettingsPage } from '../modules/settings/SettingsPage';

export default function App() {
  const [route, setRoute] = useState<NavRoute>('inventory');
  const [shopName, setShopName] = useState<string>('Shubham Mobile');
  const [pendingInvoiceId, setPendingInvoiceId] = useState<number | null>(null);

  useEffect(() => {
    window.api.settings
      .getAll()
      .then((settings) => {
        if (settings.shop_name) {
          setShopName(settings.shop_name);
        }
      })
      .catch(() => {
        // Ignore on initial load if settings are not configured yet
      });
  }, []);

  const handleOpenInvoiceFromInventory = (invoiceId: number) => {
    setPendingInvoiceId(invoiceId);
    setRoute('sales');
  };

  return (
    <Layout activeRoute={route} onSelectRoute={setRoute} shopName={shopName}>
      {route === 'inventory' && <InventoryPage onOpenInvoice={handleOpenInvoiceFromInventory} />}
      {route === 'billing' && <BillingPage />}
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

