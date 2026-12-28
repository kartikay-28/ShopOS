import { useEffect } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { ensureAwake, serverStatus } from '@/api/wake';

// Tracks whether PublicShell is currently rendering its own sticky dark banner
// so the root WakingBanner in App.tsx never duplicates it on /, /login, or /register.
const publicBannerStore = createStore<{ count: number }>(() => ({ count: 0 }));

export function useClaimPublicBanner(): void {
  useEffect(() => {
    publicBannerStore.setState((s) => ({ count: s.count + 1 }));
    return () => {
      publicBannerStore.setState((s) => ({ count: Math.max(0, s.count - 1) }));
    };
  }, []);
}

export interface WakingBannerProps {
  variant?: 'default' | 'public';
}

export function WakingBanner({ variant = 'default' }: WakingBannerProps) {
  const status = useStore(serverStatus, (s) => s.status);
  const publicCount = useStore(publicBannerStore, (s) => s.count);

  // Suppress root banner whenever PublicShell owns the sticky dark banner.
  if (variant === 'default' && publicCount > 0) return null;

  if (variant === 'public') {
    if (status === 'waking') {
      return (
        <div role="status" className="pub-wake-banner">
          <span className="pub-wake-dot" aria-hidden="true" />
          <span>Waking the server. This can take up to 3 minutes.</span>
        </div>
      );
    }
    if (status === 'unreachable') {
      return (
        <div role="alert" className="pub-wake-banner pub-wake-banner-error">
          <span>The server is not responding right now.</span>
          <button
            type="button"
            onClick={() => void ensureAwake(import.meta.env.VITE_API_BASE_URL, true).catch(() => {})}
            className="pub-wake-retry"
          >
            Try again
          </button>
        </div>
      );
    }
    return null;
  }

  // Default light banner for internal routes (unchanged)
  if (status === 'waking') {
    return <div role="status" className="banner">Waking the server, your cart is safe. This can take up to 3 minutes.</div>;
  }
  if (status === 'unreachable') {
    return (
      <div role="alert" className="banner">
        The server is not responding. Your cart is saved on this device.
        <button type="button" onClick={() => void ensureAwake(import.meta.env.VITE_API_BASE_URL, true).catch(() => {})}>
          Try again
        </button>
      </div>
    );
  }
  return null;
}
