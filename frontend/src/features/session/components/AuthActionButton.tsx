import { Check, CircleAlert, Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';

export type AuthButtonState = 'idle' | 'pending' | 'slow' | 'success' | 'error';

export interface AuthActionButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  state: AuthButtonState;
  idleLabel: string;
  pendingLabel: string;
  slowLabel?: string;
  successLabel?: string;
  errorLabel?: string;
}

/**
 * Shared loading button for Sign in, Create shop, and Demo launches.
 * - Preserves size across states (no layout jump).
 * - Uses transform-only indeterminate shimmer while pending/slow.
 * - Reflects real request states only; waking notice stays with WakingBanner.
 */
export function AuthActionButton({
  state,
  idleLabel,
  pendingLabel,
  slowLabel,
  successLabel,
  errorLabel,
  className = '',
  disabled = false,
  type = 'button',
  ...rest
}: AuthActionButtonProps) {
  const isBusy = state === 'pending' || state === 'slow';
  const label =
    state === 'pending'
      ? pendingLabel
      : state === 'slow'
        ? (slowLabel ?? pendingLabel)
        : state === 'success'
          ? (successLabel ?? pendingLabel)
          : state === 'error'
            ? (errorLabel ?? idleLabel)
            : idleLabel;

  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || isBusy}
      aria-busy={isBusy || undefined}
      data-state={state}
      className={`relative inline-flex h-12 min-h-12 items-center justify-center gap-2 overflow-hidden rounded-full px-6 text-[0.9375rem] font-semibold transition-colors ${className}`}
    >
      {isBusy && (
        <span
          aria-hidden="true"
          className="auth-btn-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent"
        />
      )}
      {isBusy && <Loader2 className="relative z-10 size-4 shrink-0 animate-spin" aria-hidden="true" />}
      {state === 'success' && <Check className="relative z-10 size-4 shrink-0" aria-hidden="true" />}
      {state === 'error' && <CircleAlert className="relative z-10 size-4 shrink-0" aria-hidden="true" />}
      <span className="relative z-10 whitespace-nowrap">{label}</span>
    </button>
  );
}
