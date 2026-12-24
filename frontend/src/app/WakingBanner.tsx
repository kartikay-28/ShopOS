import { useStore } from 'zustand';
import { ensureAwake, serverStatus } from '@/api/wake';

export function WakingBanner() {
  const status = useStore(serverStatus, (s) => s.status);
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
