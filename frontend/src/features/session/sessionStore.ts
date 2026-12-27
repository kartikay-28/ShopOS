import { createStore } from 'zustand/vanilla';
import type { AuthResponse, MeResponse, ShopResponse, UserResponse } from '@/types/api';

export interface Session { token: string; expiresAt: string; user: UserResponse; shop: ShopResponse }
const KEY = 'shopos.session.v1';
export const LOCKED_KEY = 'shopos.locked.v1';

function read(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    return Date.parse(s.expiresAt) > Date.now() ? s : null;
  } catch {
    return null;
  }
}

function readLocked(hasSession: boolean): boolean {
  if (!hasSession) return false;
  try {
    return localStorage.getItem(LOCKED_KEY) === 'true';
  } catch {
    return false;
  }
}

const initialSession = read();

export const sessionStore = createStore<{ session: Session | null; expired: boolean; locked: boolean }>(() => ({
  session: initialSession,
  expired: false,
  locked: readLocked(Boolean(initialSession)),
}));

function save(session: Session | null, expired = false, locked?: boolean): void {
  if (session) {
    localStorage.setItem(KEY, JSON.stringify(session));
  } else {
    localStorage.removeItem(KEY);
    localStorage.removeItem(LOCKED_KEY);
  }
  const nextLocked = session ? (locked ?? sessionStore.getState().locked) : false;
  sessionStore.setState({ session, expired, locked: nextLocked });
}

export const setSession = (auth: AuthResponse): void =>
  save({ token: auth.token, expiresAt: auth.expiresAt, user: auth.user, shop: auth.shop });

export function updateMe(me: MeResponse): void {
  const s = sessionStore.getState().session;
  if (s) save({ ...s, user: me.user, shop: me.shop });
}

export function updateShop(shop: ShopResponse): void {
  const s = sessionStore.getState().session;
  if (s) save({ ...s, shop });
}

export function lockCounter(): void {
  if (!sessionStore.getState().session) return;
  localStorage.setItem(LOCKED_KEY, 'true');
  sessionStore.setState({ locked: true });
}

export function unlockCounter(): void {
  localStorage.removeItem(LOCKED_KEY);
  sessionStore.setState({ locked: false });
}

/** Removes credentials only. The cart lives under its own per-shop key and is not touched. */
export const expireSession = (): void => save(null, true, false);
export const signOut = (): void => save(null, false, false);

// Another tab signed in, switched user, locked/unlocked, or signed out.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      const nextSession = read();
      sessionStore.setState({
        session: nextSession,
        expired: false,
        locked: readLocked(Boolean(nextSession)),
      });
    } else if (e.key === LOCKED_KEY) {
      const hasSession = Boolean(sessionStore.getState().session);
      sessionStore.setState({ locked: readLocked(hasSession) });
    }
  });
}
