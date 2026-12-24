import { Loader2 } from 'lucide-react';
import { useId, type ComponentProps, type MouseEvent, type ReactNode } from 'react';

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'md' | 'lg';
  loading?: boolean;
  icon?: ReactNode;
  shortcut?: string;
  fullWidth?: boolean;
  disabledReason?: string;
}

const VARIANT: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover border border-transparent',
  secondary: 'bg-surface text-ink border border-border-strong hover:bg-muted',
  danger: 'bg-danger text-on-primary hover:opacity-90 border border-transparent',
  ghost: 'bg-transparent text-primary hover:bg-primary-soft border border-transparent',
};

const SIZE: Record<NonNullable<ButtonProps['size']>, string> = {
  md: 'min-h-11 px-4 text-base',
  lg: 'min-h-14 px-5 text-base font-semibold',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  shortcut,
  fullWidth = false,
  disabledReason,
  disabled,
  type = 'button',
  className = '',
  onClick,
  children,
  'aria-describedby': ariaDescribedBy,
  ...rest
}: ButtonProps) {
  const reasonId = useId();
  const isBlocked = Boolean(disabledReason) || loading;
  const isNativeDisabled = Boolean(disabled) && !disabledReason;
  const describedBy = [ariaDescribedBy, disabledReason ? reasonId : undefined].filter(Boolean).join(' ') || undefined;

  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (isBlocked || isNativeDisabled) {
      e.preventDefault();
      return;
    }
    onClick?.(e);
  };

  const visual = isNativeDisabled
    ? 'bg-muted text-muted-ink border border-border'
    : disabledReason
      ? 'bg-muted text-muted-ink border border-border-strong opacity-80'
      : VARIANT[variant];

  return (
    <div className={fullWidth ? 'w-full' : 'inline-flex flex-col items-start'}>
      <button
        type={type}
        disabled={isNativeDisabled}
        aria-disabled={isBlocked || undefined}
        aria-busy={loading || undefined}
        aria-describedby={describedBy}
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-2 rounded-control font-medium transition-colors ${SIZE[size]} ${visual} ${fullWidth ? 'w-full' : ''} ${className}`}
        {...rest}
      >
        {loading ? <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" /> : icon}
        <span>{children}</span>
        {shortcut && !loading && <span className="keycap ml-1">{shortcut}</span>}
      </button>
      {disabledReason && (
        <p id={reasonId} className="mt-1 text-sm text-muted-ink">
          {disabledReason}
        </p>
      )}
    </div>
  );
}
