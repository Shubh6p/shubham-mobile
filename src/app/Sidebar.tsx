import { BarChart3, Boxes, FileText, Receipt, Settings, Smartphone, Users } from 'lucide-react';

export type NavRoute = 'inventory' | 'billing' | 'invoices' | 'customers' | 'sales' | 'settings';

interface SidebarProps {
  activeRoute: NavRoute;
  onSelect: (route: NavRoute) => void;
  shopName: string;
}

const NAV_ITEMS: Array<{ id: NavRoute; label: string; icon: typeof Boxes }> = [
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'billing', label: 'Sleek Bill', icon: Receipt },
  { id: 'invoices', label: 'Invoices', icon: FileText },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'sales', label: 'Sales', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings }
];

export function Sidebar({ activeRoute, onSelect, shopName }: SidebarProps) {
  return (
    <aside className="flex w-64 shrink-0 flex-col bg-slate-900 text-slate-100">
      <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
          <Smartphone className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">{shopName || 'Shubham Mobile'}</p>
          <p className="text-xs text-slate-400">Offline GST &amp; Stock</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1.5 px-3 py-4" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 px-5 py-3 text-xs text-slate-400">
        Offline SQLite Mode
      </div>
    </aside>
  );
}

