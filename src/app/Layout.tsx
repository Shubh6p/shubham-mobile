import type { ReactNode } from 'react';
import { Sidebar, type NavRoute } from './Sidebar';
import { ToastContainer } from '../components/ToastContainer';

interface LayoutProps {
  activeRoute: NavRoute;
  onSelectRoute: (route: NavRoute) => void;
  shopName: string;
  children: ReactNode;
}

export function Layout({ activeRoute, onSelectRoute, shopName, children }: LayoutProps) {
  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-teal-50/80 via-slate-50 to-emerald-50/50 text-slate-900">
      <Sidebar activeRoute={activeRoute} onSelect={onSelectRoute} shopName={shopName} />
      <main className="flex-1 overflow-y-auto p-6">
        <div key={activeRoute} className="animate-page-enter mx-auto max-w-[1440px]">
          {children}
        </div>
      </main>
      <ToastContainer />
    </div>
  );
}

