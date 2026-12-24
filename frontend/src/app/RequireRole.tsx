import { Navigate, useLocation } from 'react-router';
import { useStore } from 'zustand';
import { sessionStore } from '@/features/session/sessionStore';
import type { Role } from '@/types/enums';
import type { ReactNode } from 'react';

export interface RequireRoleProps {
  roles?: readonly Role[];
  allowIncompleteOnboarding?: boolean;
  children: ReactNode;
}

export function RequireRole({
  roles,
  allowIncompleteOnboarding = false,
  children,
}: RequireRoleProps) {
  const session = useStore(sessionStore, (s) => s.session);
  const location = useLocation();

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (
    !allowIncompleteOnboarding &&
    session.user.role === 'OWNER' &&
    !session.shop.onboardingCompleted
  ) {
    return <Navigate to="/onboarding" replace />;
  }

  if (roles && !roles.includes(session.user.role)) {
    return <Navigate to="/pos" replace />;
  }

  return <>{children}</>;
}
