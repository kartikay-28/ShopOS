import { PublicLayout } from '@/app/PublicLayout';

/** Delegates to the canonical dark-evening PublicLayout so router.tsx stays unchanged. */
export function PublicRouteLayout() {
  return <PublicLayout />;
}
