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

  return (
    <Layout activeRoute={route} onSelectRoute={setRoute} shopName={shopName}>
      {route === 'inventory' && <InventoryPage />}
      {route === 'billing' && <BillingPage />}
      {route === 'sales' && <SalesPage />}
      {route === 'settings' && <SettingsPage onShopNameUpdated={(name) => setShopName(name)} />}
    </Layout>
  );
}

