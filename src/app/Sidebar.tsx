import { BarChart3, Boxes, FileText, Receipt, Settings, ShieldCheck, Smartphone, Users } from 'lucide-react';

export type NavRoute = 'inventory' | 'billing' | 'invoices' | 'customers' | 'sales' | 'settings';

interface SidebarProps {
  activeRoute: NavRoute;
  onSelect: (route: NavRoute) => void;
  shopName: string;
}

const NAV_ITEMS: Array<{ id: NavRoute; label: string; icon: typeof Boxes; shortcut?: string }> = [
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'billing', label: 'Billing', icon: Receipt, shortcut: 'F2' },
  { id: 'invoices', label: 'Invoices', icon: FileText },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'sales', label: 'Sales & Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings }
];

export function Sidebar({ activeRoute, onSelect, shopName }: SidebarProps) {
  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-zinc-800/80 bg-gradient-to-b from-zinc-950 via-zinc-900 to-zinc-950 text-zinc-100 shadow-xl">
      <div className="flex items-center gap-3 border-b border-zinc-800/80 px-5 py-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-950/60 ring-1 ring-white/20">
          <Smartphone className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold tracking-tight text-white">
            {shopName || 'Shubham Mobile'}
          </p>
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <p className="text-[11px] font-medium text-teal-400">Mobile Store POS</p>
          </div>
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
                  ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-md shadow-teal-950/50 ring-1 ring-white/15'
                  : 'text-zinc-300 hover:translate-x-0.5 hover:bg-zinc-800/75 hover:text-white'
              }`}
            >
              <Icon
                className={`h-5 w-5 shrink-0 transition-transform duration-200 ${
                  isActive ? 'scale-105 text-white' : 'text-zinc-400 group-hover:text-teal-300'
                }`}
              />
              <span className="flex-1">{item.label}</span>
              {item.shortcut && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-semibold transition-colors ${
                    isActive ? 'bg-white/20 text-white' : 'bg-zinc-800 text-zinc-400 group-hover:text-zinc-200'
                  }`}
                >
                  {item.shortcut}
                </span>
              )}
              {isActive && <span className="h-1.5 w-1.5 rounded-full bg-white/90 shadow-xs ml-1" />}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-zinc-800/80 p-3">
        <div className="flex items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5 text-xs">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-zinc-200 leading-tight">100% Offline Ready</p>
            <p className="text-[10px] text-zinc-500 leading-tight">Encrypted Local SQLite</p>
          </div>
        </div>
      </div>
    </aside>
  );
}

