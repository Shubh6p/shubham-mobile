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
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-800/80 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-slate-100 shadow-xl">
      <div className="flex items-center gap-3 border-b border-slate-800/80 px-5 py-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-950/60 ring-1 ring-white/15">
          <Smartphone className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-white">
            {shopName || 'Shubham Mobile'}
          </p>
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
              className={`group relative flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium transition-all duration-200 ${
                isActive
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-950/50 ring-1 ring-white/15'
                  : 'text-slate-300 hover:translate-x-0.5 hover:bg-slate-800/75 hover:text-white'
              }`}
            >
              <Icon
                className={`h-5 w-5 shrink-0 transition-transform duration-200 ${
                  isActive ? 'scale-105 text-white' : 'text-slate-400 group-hover:text-indigo-300'
                }`}
              />
              <span className="flex-1">{item.label}</span>
              {isActive && <span className="h-1.5 w-1.5 rounded-full bg-white/90 shadow-xs" />}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-800/80 px-5 py-3.5">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          <span>Offline SQLite Ready</span>
        </div>
      </div>
    </aside>
  );
}

