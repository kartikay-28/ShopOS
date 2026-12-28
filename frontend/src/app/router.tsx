import { createBrowserRouter, Navigate, Outlet } from 'react-router';
import { AppLayout } from './AppLayout';
import { RequireRole } from './RequireRole';
import { PublicRouteLayout } from '@/features/session/components/PublicRouteLayout';

const lazyPage = <T extends Record<string, unknown>>(load: () => Promise<T>, key: keyof T) => async () => {
  const mod = await load();
  return { Component: mod[key] as React.ComponentType };
};

export const router = createBrowserRouter([
  {
    element: <PublicRouteLayout />,
    children: [
      { path: '/', lazy: lazyPage(() => import('@/features/session/LandingPage'), 'LandingPage') },
      { path: '/login', lazy: lazyPage(() => import('@/features/session/LoginPage'), 'LoginPage') },
      { path: '/register', lazy: lazyPage(() => import('@/features/session/RegisterPage'), 'RegisterPage') },
    ],
  },
  {
    path: '/bill/:publicToken',
    lazy: lazyPage(() => import('@/features/bill/PublicBillPage'), 'PublicBillPage'),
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
        lazy: lazyPage(() => import('@/features/pos/PosPage'), 'PosPage'),
      },
      {
        path: '/invoices',
        lazy: lazyPage(() => import('@/features/invoices/InvoiceListPage'), 'InvoiceListPage'),
      },
      {
        path: '/invoices/:id',
        lazy: lazyPage(() => import('@/features/invoices/InvoiceDetailPage'), 'InvoiceDetailPage'),
      },
      {
        path: '/customers',
        lazy: lazyPage(() => import('@/features/customers/CustomerListPage'), 'CustomerListPage'),
      },
      {
        path: '/customers/:id',
        lazy: lazyPage(() => import('@/features/customers/CustomerDetailPage'), 'CustomerDetailPage'),
      },
      {
        path: '/inventory',
        lazy: lazyPage(() => import('@/features/inventory/InventoryPage'), 'InventoryPage'),
      },
      {
        path: '/inventory/movements',
        element: (
          <RequireRole roles={['OWNER', 'MANAGER']}>
            <Outlet />
          </RequireRole>
        ),
        children: [
          { index: true, lazy: lazyPage(() => import('@/features/inventory/MovementsPage'), 'MovementsPage') },
        ],
      },
      {
        path: '/inventory/import',
        element: (
          <RequireRole roles={['OWNER', 'MANAGER']}>
            <Outlet />
          </RequireRole>
        ),
        children: [
          { index: true, lazy: lazyPage(() => import('@/features/import/ImportPage'), 'ImportPage') },
        ],
      },
      {
        path: '/stock-take',
        element: (
          <RequireRole roles={['OWNER', 'MANAGER']}>
            <Outlet />
          </RequireRole>
        ),
        children: [
          { index: true, lazy: lazyPage(() => import('@/features/stocktake/StockTakePage'), 'StockTakePage') },
        ],
      },
      {
        path: '/dashboard',
        element: (
          <RequireRole roles={['OWNER', 'MANAGER']}>
            <Outlet />
          </RequireRole>
        ),
        children: [
          { index: true, lazy: lazyPage(() => import('@/features/analytics/DashboardPage'), 'DashboardPage') },
        ],
      },
      {
        path: '/gst',
        element: (
          <RequireRole roles={['OWNER']}>
            <Outlet />
          </RequireRole>
        ),
        children: [
          { index: true, lazy: lazyPage(() => import('@/features/analytics/GstExportPage'), 'GstExportPage') },
        ],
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
