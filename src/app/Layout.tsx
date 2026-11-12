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
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 text-slate-900">
      <Sidebar activeRoute={activeRoute} onSelect={onSelectRoute} shopName={shopName} />
      <main className="flex-1 overflow-y-auto p-6">{children}</main>
      <ToastContainer />
    </div>
  );
}

