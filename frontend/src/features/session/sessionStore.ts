import { createStore } from 'zustand/vanilla';
import type { AuthResponse, MeResponse, ShopResponse, UserResponse } from '@/types/api';

export interface Session { token: string; expiresAt: string; user: UserResponse; shop: ShopResponse }
const KEY = 'shopos.session.v1';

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

export const sessionStore = createStore<{ session: Session | null; expired: boolean }>(() => ({
  session: read(),
  expired: false,
}));

function save(session: Session | null, expired = false): void {
  if (session) localStorage.setItem(KEY, JSON.stringify(session));
  else localStorage.removeItem(KEY);
  sessionStore.setState({ session, expired });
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

/** Removes credentials only. The cart lives under its own per-shop key and is not touched. */
export const expireSession = (): void => save(null, true);
export const signOut = (): void => save(null);

// Another tab signed in, switched user or signed out.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) sessionStore.setState({ session: read(), expired: false });
  });
}
