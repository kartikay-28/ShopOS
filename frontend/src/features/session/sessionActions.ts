import { queryClient } from '@/app/queryClient';
import { authApi } from '@/api/endpoints';
import { openCart } from '@/features/cart/cartStore';
import type { AuthResponse, LoginRequest, PinSwitchRequest, RegisterRequest } from '@/types/api';
import type { ShopType } from '@/types/enums';
import { sessionStore, setSession, signOut } from './sessionStore';

/** Cached data (cost prices above all) must never survive a change of user. The cart does. */
async function adopt(auth: AuthResponse): Promise<AuthResponse> {
  await queryClient.cancelQueries();
  queryClient.clear();
  setSession(auth);
  openCart(auth.shop.id);
  return auth;
}

export const signIn = (b: LoginRequest) => authApi.login(b).then(adopt);
export const register = (b: RegisterRequest) => authApi.register(b).then(adopt);
export const demoSignIn = (shopType: ShopType) => authApi.demoLogin(shopType).then(adopt);
export const switchUser = (b: PinSwitchRequest) => authApi.pinSwitch(b).then(adopt);

export const logout = signOut;

// Sign-out, expiry, or sign-out in another tab: drop every cached response.
sessionStore.subscribe((state, previous) => {
  if (previous.session && !state.session) queryClient.clear();
});
