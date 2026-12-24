import { createStore } from 'zustand/vanilla';
import { NetworkError } from './errors';

export type ServerStatus = 'unknown' | 'up' | 'waking' | 'unreachable';
export const serverStatus = createStore<{ status: ServerStatus }>(() => ({ status: 'unknown' }));

const BANNER_AFTER_MS = 3_000;
const GIVE_UP_AFTER_MS = 180_000;
const PING_TIMEOUT_MS = 10_000;
const BACKOFF_MS = [1_000, 2_000, 3_000, 5_000, 8_000, 10_000];
/** Render sleeps after 15 idle minutes; re-check a little earlier. */
const STALE_AFTER_MS = 14 * 60_000;

let lastContact = 0;
let inFlight: Promise<void> | null = null;

export function markContact(): void {
  lastContact = Date.now();
  if (serverStatus.getState().status !== 'up') serverStatus.setState({ status: 'up' });
}

async function ping(base: string): Promise<boolean> {
  try {
    const res = await fetch(`${base}/actuator/health/liveness`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { status?: string }; // an HTML holding page throws here
    return body.status === 'UP';
  } catch {
    return false;
  }
}

async function wake(base: string): Promise<void> {
  const started = Date.now();
  const banner = setTimeout(() => serverStatus.setState({ status: 'waking' }), BANNER_AFTER_MS);
  try {
    for (let attempt = 0; Date.now() - started < GIVE_UP_AFTER_MS; attempt++) {
      if (await ping(base)) {
        markContact();
        return;
      }
      const pause = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)]!;
      await new Promise((r) => setTimeout(r, pause));
    }
    serverStatus.setState({ status: 'unreachable' });
    throw new NetworkError('The server did not wake up in 3 minutes');
  } finally {
    clearTimeout(banner);
  }
}

/** Single flight: every caller waits on the same wake-up. */
export function ensureAwake(base: string, force = false): Promise<void> {
  if (!force && Date.now() - lastContact < STALE_AFTER_MS) return Promise.resolve();
  inFlight ??= wake(base).finally(() => { inFlight = null; });
  return inFlight;
}
