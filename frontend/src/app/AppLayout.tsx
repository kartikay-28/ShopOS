import {
  BarChart3,
  ClipboardCheck,
  FileSpreadsheet,
  KeyRound,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  Settings,
  ShoppingBag,
  UserRound,
  Users,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useStore } from 'zustand';
import { Dialog } from '@/components/Dialog';
import { unlockAudio } from '@/features/scan/audio';
import { useHardwareBarcodeScanner } from '@/features/scan/useHardwareBarcodeScanner';
import { logout } from '@/features/session/sessionActions';
import { sessionStore } from '@/features/session/sessionStore';
import { PinSwitchDialog } from '@/features/session/PinSwitchDialog';
import { MyPinDialog } from '@/features/settings/MyPinDialog';
import type { Role } from '@/types/enums';

interface NavItem {
  label: string;
  mobileLabel?: string;
  to: string;
  icon: ReactNode;
  roles: readonly Role[];
  mobilePrimary?: boolean;
}

const ALL_ROLES: readonly Role[] = ['OWNER', 'MANAGER', 'CASHIER'];
const MANAGERS: readonly Role[] = ['OWNER', 'MANAGER'];
const OWNERS: readonly Role[] = ['OWNER'];

const NAV_ITEMS: NavItem[] = [
  { label: 'Sell', to: '/pos', icon: <ShoppingBag className="size-5 shrink-0" aria-hidden="true" />, roles: ALL_ROLES, mobilePrimary: true },
  { label: 'Bills', to: '/invoices', icon: <ReceiptText className="size-5 shrink-0" aria-hidden="true" />, roles: ALL_ROLES, mobilePrimary: true },
  { label: 'Customers', mobileLabel: 'Udhaar', to: '/customers', icon: <Users className="size-5 shrink-0" aria-hidden="true" />, roles: ALL_ROLES, mobilePrimary: true },
  { label: 'Stock', to: '/inventory', icon: <Package className="size-5 shrink-0" aria-hidden="true" />, roles: ALL_ROLES, mobilePrimary: true },
  { label: 'Count', to: '/stock-take', icon: <ClipboardCheck className="size-5 shrink-0" aria-hidden="true" />, roles: MANAGERS },
  { label: 'Dashboard', to: '/dashboard', icon: <BarChart3 className="size-5 shrink-0" aria-hidden="true" />, roles: MANAGERS },
  { label: 'GST', to: '/gst', icon: <FileSpreadsheet className="size-5 shrink-0" aria-hidden="true" />, roles: OWNERS },
  { label: 'Settings', to: '/settings', icon: <Settings className="size-5 shrink-0" aria-hidden="true" />, roles: OWNERS },
];

const TITLES: [string, string][] = [
  ['/pos', 'Sell'],
  ['/invoices', 'Bills'],
  ['/customers', 'Customers'],
  ['/inventory/movements', 'Stock history'],
  ['/inventory/import', 'Import products'],
  ['/inventory', 'Stock'],
  ['/stock-take', 'Stock count'],
  ['/dashboard', 'Dashboard'],
  ['/gst', 'GSTR-1 export'],
  ['/settings/staff', 'Staff'],
  ['/settings', 'Settings'],
];

function pageTitle(pathname: string): string {
  return TITLES.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? 'ShopOS';
}

export function AppLayout() {
  const session = useStore(sessionStore, (s) => s.session);
  const location = useLocation();
  const navigate = useNavigate();

  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [pinSwitchOpen, setPinSwitchOpen] = useState(false);
  const [myPinOpen, setMyPinOpen] = useState(false);

  // Mount hardware barcode scanner exactly once in the authenticated layout.
  useHardwareBarcodeScanner(Boolean(session));

  // Unlock Web Audio on the first user gesture anywhere in the shell.
  useEffect(() => {
    const unlock = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  if (!session) return null;

  const { user, shop } = session;
  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const primaryMobile = visibleNav.filter((item) => item.mobilePrimary);
  const extraMobile = visibleNav.filter((item) => !item.mobilePrimary);
  const title = pageTitle(location.pathname);

  const handleSignOut = () => {
    setMenuOpen(false);
    setMoreOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-dvh bg-canvas text-ink">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 z-(--z-nav) hidden h-dvh w-56 shrink-0 flex-col border-r border-border bg-surface lg:flex">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <img src="/favicon.svg" alt="" className="size-8 rounded-control" />
          <span className="text-lg font-bold text-ink">ShopOS</span>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-2" aria-label="Main navigation">
          {visibleNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-control px-3 text-base font-medium transition-colors ${
                  isActive
                    ? 'bg-primary-soft font-semibold text-primary'
                    : 'text-ink hover:bg-muted'
                }`
              }
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-(--z-nav) flex min-h-14 items-center justify-between gap-2 border-b border-border bg-surface px-3 lg:px-6">
          <h1 className="truncate text-lg font-bold lg:text-2xl">{title}</h1>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 text-sm text-muted-ink sm:flex">
              <span className="max-w-44 truncate font-medium text-ink">{shop.name}</span>
              {shop.isDemo && (
                <span className="rounded-full bg-low-soft px-2.5 py-0.5 text-xs font-bold text-low">
                  Demo shop
                </span>
              )}
            </div>
            <div className="relative">
              <button
                type="button"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((o) => !o)}
                className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-muted"
              >
                <UserRound className="size-4 shrink-0" aria-hidden="true" />
                <span className="max-w-28 truncate">{user.fullName}</span>
              </button>

              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-(--z-nav)" onClick={() => setMenuOpen(false)} />
                  <div
                    role="menu"
                    className="panel absolute right-0 z-(--z-banner) mt-1 w-56 overflow-hidden p-1 shadow-dialog"
                  >
                    <div className="border-b border-border px-3 py-2 text-sm">
                      <p className="truncate font-semibold text-ink">{user.fullName}</p>
                      <p className="text-muted-ink">{user.role}</p>
                      {shop.isDemo && (
                        <span className="mt-1 inline-block rounded-full bg-low-soft px-2 py-0.5 text-xs font-bold text-low sm:hidden">
                          Demo shop
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex min-h-11 w-full items-center gap-2 rounded-control px-3 text-left text-sm font-medium hover:bg-muted"
                      onClick={() => { setMenuOpen(false); setPinSwitchOpen(true); }}
                    >
                      <Users className="size-4 shrink-0" aria-hidden="true" />
                      <span>Switch user</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex min-h-11 w-full items-center gap-2 rounded-control px-3 text-left text-sm font-medium hover:bg-muted"
                      onClick={() => { setMenuOpen(false); setMyPinOpen(true); }}
                    >
                      <KeyRound className="size-4 shrink-0" aria-hidden="true" />
                      <span>My PIN</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex min-h-11 w-full items-center gap-2 rounded-control px-3 text-left text-sm font-medium text-danger hover:bg-expired-soft"
                      onClick={handleSignOut}
                    >
                      <LogOut className="size-4 shrink-0" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 p-3 pb-24 lg:p-6 lg:pb-6">
          <Outlet />
        </main>

        {/* Mobile bottom navigation */}
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-(--z-nav) flex border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          {primaryMobile.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                  isActive ? 'text-primary' : 'text-muted-ink'
                }`
              }
            >
              {item.icon}
              <span>{item.mobileLabel ?? item.label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            aria-label="More navigation"
            onClick={() => setMoreOpen(true)}
            className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold text-muted-ink"
          >
            <Menu className="size-5 shrink-0" aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>
      </div>

      {/* Mobile "More" sheet */}
      <Dialog open={moreOpen} title="More" onClose={() => setMoreOpen(false)} size="sm">
        <div className="space-y-1">
          {extraMobile.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMoreOpen(false)}
              className="flex min-h-11 items-center gap-3 rounded-control px-3 text-base font-medium text-ink hover:bg-muted"
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
          {user.role !== 'CASHIER' && (
            <NavLink
              to="/inventory/movements"
              onClick={() => setMoreOpen(false)}
              className="flex min-h-11 items-center gap-3 rounded-control px-3 text-base font-medium text-ink hover:bg-muted"
            >
              <Package className="size-5 shrink-0" aria-hidden="true" />
              <span>Stock history</span>
            </NavLink>
          )}
          <div className="mt-2 border-t border-border pt-2">
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-base font-medium hover:bg-muted"
              onClick={() => { setMoreOpen(false); setPinSwitchOpen(true); }}
            >
              <Users className="size-5 shrink-0" aria-hidden="true" />
              <span>Switch user</span>
            </button>
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-base font-medium hover:bg-muted"
              onClick={() => { setMoreOpen(false); setMyPinOpen(true); }}
            >
              <KeyRound className="size-5 shrink-0" aria-hidden="true" />
              <span>My PIN</span>
            </button>
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-base font-medium text-danger hover:bg-expired-soft"
              onClick={handleSignOut}
            >
              <LogOut className="size-5 shrink-0" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </Dialog>

      <PinSwitchDialog open={pinSwitchOpen} onClose={() => setPinSwitchOpen(false)} />
      <MyPinDialog open={myPinOpen} onClose={() => setMyPinOpen(false)} />
    </div>
  );
}
