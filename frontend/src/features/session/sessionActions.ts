import { queryClient } from '@/app/queryClient';
import { authApi } from '@/api/endpoints';
import { openCart } from '@/features/cart/cartStore';
import type { AuthResponse, LoginRequest, PinSwitchRequest, RegisterRequest } from '@/types/api';
import type { ShopType } from '@/types/enums';
import { sessionStore, setSession, signOut, unlockCounter } from './sessionStore';

/** Cached data (cost prices above all) must never survive a change of user. The cart does. */
async function adopt(auth: AuthResponse): Promise<AuthResponse> {
  await queryClient.cancelQueries();
  queryClient.clear();
  setSession(auth);
  unlockCounter();
  openCart(auth.shop.id);
  return auth;
}

export const signIn = (b: LoginRequest) => authApi.login(b).then(adopt);
export const register = (b: RegisterRequest) => authApi.register(b).then(adopt);
export const demoSignIn = (shopType: ShopType) => authApi.demoLogin(shopType).then(adopt);
export const switchUser = (b: PinSwitchRequest) => authApi.pinSwitch(b).then(adopt);

export const logout = signOut;

// Sign-out, expiry, or any change of user/shop (including across tabs): drop cached data and sync cart.
sessionStore.subscribe((state, previous) => {
  const prevUserId = previous.session?.user.id ?? null;
  const nextUserId = state.session?.user.id ?? null;
  const prevShopId = previous.session?.shop.id ?? null;
  const nextShopId = state.session?.shop.id ?? null;
  if (prevUserId !== nextUserId || prevShopId !== nextShopId) {
    queryClient.clear();
  }
  if (nextShopId && nextShopId !== prevShopId) {
    openCart(nextShopId);
  }
});
