import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { RouterProvider } from 'react-router';
import { authApi } from '@/api/endpoints';
import { ensureAwake } from '@/api/wake';
import { Toaster } from '@/components/Toast';
import { openCart } from '@/features/cart/cartStore';
import { sessionStore, updateMe } from '@/features/session/sessionStore';
import { queryClient } from './queryClient';
import { router } from './router';
import { WakingBanner } from './WakingBanner';

export function App() {
  useEffect(() => {
    const base = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
    void ensureAwake(base).catch(() => {});

    // Never touch auth/me or open a cart on public digital bill pages.
    if (window.location.pathname.startsWith('/bill/')) return;

    const session = sessionStore.getState().session;
    if (!session) return;

    openCart(session.shop.id);
    authApi
      .me()
      .then((me) => updateMe(me))
      .catch(() => {
        // 401 UNAUTHENTICATED is handled centrally by api/client.ts while keeping the cart.
      });
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <WakingBanner />
      <RouterProvider router={router} />
      <Toaster />
    </QueryClientProvider>
  );
}
