import { createBrowserRouter, Link, Navigate, Outlet } from 'react-router';
import { useStore } from 'zustand';
import { sessionStore } from '@/features/session/sessionStore';
import { AppLayout } from './AppLayout';
import { PublicLayout } from './PublicLayout';
import { RequireRole } from './RequireRole';

function Placeholder({
  title,
  description,
  links,
}: {
  title: string;
  description: string;
  links?: { to: string; label: string }[];
}) {
  return (
    <div className="panel space-y-3 p-6">
      <h2 className="text-xl font-bold text-ink">{title}</h2>
      <p className="text-base text-muted-ink">{description}</p>
      {links && links.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-2">
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="inline-flex min-h-11 items-center rounded-control border border-border-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-muted"
            >
              {l.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function InventoryPlaceholder() {
  const role = useStore(sessionStore, (s) => s.session?.user.role);
  const links = role && role !== 'CASHIER'
    ? [
        { to: '/inventory/movements', label: 'Stock history' },
        { to: '/inventory/import', label: 'Import CSV / JSON' },
      ]
    : undefined;
  return (
    <Placeholder
      title="Stock"
      description="Inventory grid, photos, and barcode labels will be built in Task 9."
      links={links}
    />
  );
}

const lazyPage = <T extends Record<string, unknown>>(load: () => Promise<T>, key: keyof T) => async () => {
  const mod = await load();
  return { Component: mod[key] as React.ComponentType };
};

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      { path: '/', lazy: lazyPage(() => import('@/features/session/LandingPage'), 'LandingPage') },
      { path: '/login', lazy: lazyPage(() => import('@/features/session/LoginPage'), 'LoginPage') },
      { path: '/register', lazy: lazyPage(() => import('@/features/session/RegisterPage'), 'RegisterPage') },
    ],
  },
  {
    path: '/bill/:publicToken',
    element: (
      <main className="mx-auto max-w-md p-4">
        <Placeholder title="Digital bill" description="Public receipt screen will be built in Task 10." />
      </main>
    ),
  },
  {
    path: '/onboarding',
    element: (
      <RequireRole roles={['OWNER']} allowIncompleteOnboarding>
        <div className="min-h-dvh bg-canvas px-4 py-6 lg:py-10">
          <div className="mx-auto max-w-3xl">
            <Outlet />
          </div>
        </div>
      </RequireRole>
    ),
    children: [
      { index: true, lazy: lazyPage(() => import('@/features/onboarding/OnboardingPage'), 'OnboardingPage') },
    ],
  },
  {
    element: (
      <RequireRole>
        <AppLayout />
      </RequireRole>
    ),
    children: [
      {
        path: '/pos',
        element: <Placeholder title="POS" description="Point-of-sale billing will be built in Task 10." />,
      },
      {
        path: '/invoices',
        element: <Placeholder title="Bills" description="Invoice list will be built in Task 10." />,
      },
      {
        path: '/invoices/:id',
        element: <Placeholder title="Bill details" description="Invoice details and returns will be built in Task 10." />,
      },
      {
        path: '/customers',
        element: <Placeholder title="Customers & udhaar" description="Customer list will be built in Task 10." />,
      },
      {
        path: '/customers/:id',
        element: <Placeholder title="Customer ledger" description="Udhaar ledger will be built in Task 10." />,
      },
      {
        path: '/inventory',
        element: <InventoryPlaceholder />,
      },
      {
        path: '/inventory/movements',
        element: (
          <RequireRole roles={['OWNER', 'MANAGER']}>
            <Placeholder title="Stock history" description="Inventory movement ledger will be built in Task 9." />
          </RequireRole>
        ),
      },
      {
        path: '/inventory/import',
        element: (
          <RequireRole roles={['OWNER', 'MANAGER']}>
            <Placeholder title="Import products" description="CSV / JSON import screen will be built in Task 9." />
          </RequireRole>
        ),
      },
      {
        path: '/stock-take',
        element: (
          <RequireRole roles={['OWNER', 'MANAGER']}>
            <Placeholder title="Stock count" description="Barcode stock-take screen will be built in Task 9." />
          </RequireRole>
        ),
      },
      {
        path: '/dashboard',
        element: (
          <RequireRole roles={['OWNER', 'MANAGER']}>
            <Placeholder title="Dashboard" description="Analytics dashboard will be built in Task 10." />
          </RequireRole>
        ),
      },
      {
        path: '/gst',
        element: (
          <RequireRole roles={['OWNER']}>
            <Placeholder title="GSTR-1 working files" description="GSTR-1 CSV export will be built in Task 10." />
          </RequireRole>
        ),
      },
      {
        path: '/settings',
        element: (
          <RequireRole roles={['OWNER']}>
            <Outlet />
          </RequireRole>
        ),
        children: [
          { index: true, lazy: lazyPage(() => import('@/features/settings/ShopSettingsPage'), 'ShopSettingsPage') },
          { path: 'staff', lazy: lazyPage(() => import('@/features/settings/StaffPage'), 'StaffPage') },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
