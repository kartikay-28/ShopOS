import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  ClipboardCheck,
  Delete,
  FileSpreadsheet,
  KeyRound,
  Lock,
  LogOut,
  Menu,
  Package,
  ReceiptText,
  Settings,
  ShoppingBag,
  UserRound,
  UserRoundCheck,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useStore } from 'zustand';
import { authApi, staffApi } from '@/api/endpoints';
import { isApiError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Dialog } from '@/components/Dialog';
import { Field } from '@/components/Field';
import { toast } from '@/components/Toast';
import { unlockAudio } from '@/features/scan/audio';
import { useHardwareBarcodeScanner } from '@/features/scan/useHardwareBarcodeScanner';
import { logout, switchUser } from '@/features/session/sessionActions';
import { lockCounter, sessionStore, unlockCounter, updateMe, type Session } from '@/features/session/sessionStore';
import { PinSwitchDialog } from '@/features/session/PinSwitchDialog';
import { MyPinDialog } from '@/features/settings/MyPinDialog';
import type { Role } from '@/types/enums';

interface NavItem {
  label: string;
  mobileLabel?: string;
  to: string;
  icon: ReactNode;
  roles: readonly Role[];
  mobilePrimary?: boolean;
}

const ALL_ROLES: readonly Role[] = ['OWNER', 'MANAGER', 'CASHIER'];
const MANAGERS: readonly Role[] = ['OWNER', 'MANAGER'];
const OWNERS: readonly Role[] = ['OWNER'];

const NAV_ITEMS: NavItem[] = [
  { label: 'Sell', to: '/pos', icon: <ShoppingBag className="size-5 shrink-0" aria-hidden="true" />, roles: ALL_ROLES, mobilePrimary: true },
  { label: 'Bills', to: '/invoices', icon: <ReceiptText className="size-5 shrink-0" aria-hidden="true" />, roles: ALL_ROLES, mobilePrimary: true },
  { label: 'Customers', mobileLabel: 'Udhaar', to: '/customers', icon: <Users className="size-5 shrink-0" aria-hidden="true" />, roles: ALL_ROLES, mobilePrimary: true },
  { label: 'Stock', to: '/inventory', icon: <Package className="size-5 shrink-0" aria-hidden="true" />, roles: ALL_ROLES, mobilePrimary: true },
  { label: 'Count', to: '/stock-take', icon: <ClipboardCheck className="size-5 shrink-0" aria-hidden="true" />, roles: MANAGERS },
  { label: 'Dashboard', to: '/dashboard', icon: <BarChart3 className="size-5 shrink-0" aria-hidden="true" />, roles: MANAGERS },
  { label: 'GST', to: '/gst', icon: <FileSpreadsheet className="size-5 shrink-0" aria-hidden="true" />, roles: OWNERS },
  { label: 'Settings', to: '/settings', icon: <Settings className="size-5 shrink-0" aria-hidden="true" />, roles: OWNERS },
];

const TITLES: [string, string][] = [
  ['/pos', 'Sell'],
  ['/invoices', 'Bills'],
  ['/customers', 'Customers'],
  ['/inventory/movements', 'Stock history'],
  ['/inventory/import', 'Import products'],
  ['/inventory', 'Stock'],
  ['/stock-take', 'Stock count'],
  ['/dashboard', 'Dashboard'],
  ['/gst', 'GSTR-1 export'],
  ['/settings/staff', 'Staff'],
  ['/settings', 'Settings'],
];

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

function pageTitle(pathname: string): string {
  return TITLES.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? 'ShopOS';
}

function CounterLockScreen({
  session,
  onUnlocked,
  onSignOut,
}: {
  session: Session;
  onUnlocked: (role: Role) => void;
  onSignOut: () => void;
}) {
  const [selectedUserId, setSelectedUserId] = useState<string>(session.user.id);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lockedUntilByUser, setLockedUntilByUser] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);

  const switchable = useQuery({
    queryKey: ['staff', 'lock-switchable', session.shop.id],
    queryFn: () => staffApi.switchable(),
  });

  useEffect(() => {
    if (!switchable.data?.length) return;
    if (!switchable.data.some((u) => u.id === selectedUserId)) {
      setSelectedUserId(switchable.data[0]!.id);
    }
  }, [switchable.data, selectedUserId]);

  const activeLockedUntil = selectedUserId ? lockedUntilByUser[selectedUserId] : undefined;
  const remainingSeconds = activeLockedUntil ? Math.max(0, Math.ceil((activeLockedUntil - now) / 1000)) : 0;
  const isUserLocked = remainingSeconds > 0;

  useEffect(() => {
    if (!isUserLocked) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [isUserLocked]);

  const submitPin = useCallback(async (candidatePin: string) => {
    if (!selectedUserId || candidatePin.length !== 4 || busy || isUserLocked) return;
    const targetUserId = selectedUserId;
    setBusy(true);
    setError(null);
    try {
      const auth = await switchUser({ userId: targetUserId, pin: candidatePin });
      unlockCounter();
      toast.success(`Unlocked as ${auth.user.fullName}`);
      onUnlocked(auth.user.role);
    } catch (err) {
      setPin('');
      if (isApiError(err, 'INVALID_PIN')) {
        setError('Incorrect PIN.');
      } else if (isApiError(err, 'PIN_LOCKED')) {
        const until = err.problem.lockedUntil ? Date.parse(err.problem.lockedUntil) : Date.now() + 5 * 60_000;
        setLockedUntilByUser((prev) => ({ ...prev, [targetUserId]: until }));
        setNow(Date.now());
        setError('Too many wrong PINs. Try again after the countdown.');
      } else {
        setError(messageFor(err));
      }
    } finally {
      setBusy(false);
    }
  }, [selectedUserId, busy, isUserLocked, onUnlocked]);

  const appendDigit = useCallback((d: string) => {
    if (busy || isUserLocked || pin.length >= 4) return;
    setError(null);
    const next = pin + d;
    setPin(next);
    if (next.length === 4) {
      void submitPin(next);
    }
  }, [busy, isUserLocked, pin, submitPin]);

  const backspace = useCallback(() => {
    if (busy || isUserLocked) return;
    setPin((prev) => prev.slice(0, -1));
  }, [busy, isUserLocked]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
      } else if (e.key === 'Enter' && pin.length === 4) {
        e.preventDefault();
        void submitPin(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendDigit, backspace, pin, submitPin]);

  return (
    <div className="flex min-h-dvh w-full flex-col items-center justify-center bg-canvas px-4 py-8 text-ink">
      <div className="panel w-full max-w-sm space-y-5 p-6 shadow-dialog">
        <header className="space-y-2 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-tally text-tally-accent">
            <Lock className="size-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-ink">Counter locked</h1>
          <p className="text-sm text-muted-ink">{session.shop.name} · Enter PIN to continue</p>
        </header>

        {switchable.isLoading ? (
          <div className="space-y-2">
            <div className="h-11 animate-pulse rounded-control bg-muted" />
            <div className="h-11 animate-pulse rounded-control bg-muted" />
          </div>
        ) : switchable.isError ? (
          <div className="space-y-2 rounded-control border border-danger bg-expired-soft p-3 text-center text-sm text-expired" role="alert">
            <p>{messageFor(switchable.error)}</p>
            <Button onClick={() => void switchable.refetch()}>Retry</Button>
          </div>
        ) : (
          <div className="space-y-2" role="radiogroup" aria-label="Choose staff member">
            {(switchable.data ?? []).map((u) => {
              const selected = u.id === selectedUserId;
              return (
                <button
                  key={u.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setSelectedUserId(u.id);
                    setPin('');
                    setError(null);
                  }}
                  className={`flex min-h-11 w-full items-center justify-between rounded-control border px-3 text-left ${
                    selected
                      ? 'border-primary bg-primary-soft font-semibold text-primary'
                      : 'border-border-strong bg-surface text-ink hover:bg-muted'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <UserRoundCheck className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{u.fullName}</span>
                  </span>
                  <span className="shrink-0 text-sm text-muted-ink">{u.role}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-center gap-4 py-1" aria-label={`PIN entered: ${pin.length} of 4 digits`}>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`size-4 rounded-full border-2 ${
                i < pin.length ? 'border-primary bg-primary' : 'border-border-strong bg-surface'
              }`}
            />
          ))}
        </div>

        {error && (
          <p className="text-center text-sm font-semibold text-danger" role="alert">
            {error}
            {isUserLocked && ` (${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, '0')})`}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2">
          {DIGITS.map((d) => (
            <button
              key={d}
              type="button"
              disabled={busy || isUserLocked}
              onClick={() => appendDigit(d)}
              className="num min-h-14 rounded-control border border-border-strong bg-surface text-xl font-bold text-ink hover:bg-muted disabled:bg-muted disabled:text-muted-ink"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            aria-label="Backspace"
            disabled={busy || isUserLocked || pin.length === 0}
            onClick={backspace}
            className="flex min-h-14 items-center justify-center rounded-control border border-border-strong bg-surface text-ink hover:bg-muted disabled:bg-muted disabled:text-muted-ink"
          >
            <Delete className="size-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={busy || isUserLocked}
            onClick={() => appendDigit('0')}
            className="num min-h-14 rounded-control border border-border-strong bg-surface text-xl font-bold text-ink hover:bg-muted disabled:bg-muted disabled:text-muted-ink"
          >
            0
          </button>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            loading={busy}
            disabled={isUserLocked || pin.length !== 4 || !selectedUserId}
            onClick={() => void submitPin(pin)}
          >
            Unlock
          </Button>
        </div>

        {session.shop.isDemo && (
          <p className="rounded-control bg-muted p-2 text-center text-sm text-muted-ink">
            Demo PINs: Owner <strong>1111</strong> · Manager <strong>2222</strong> · Cashier <strong>3333</strong>
          </p>
        )}

        <button
          type="button"
          onClick={onSignOut}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-control text-sm font-medium text-muted-ink hover:bg-muted hover:text-ink"
        >
          <LogOut className="size-4" aria-hidden="true" />
          <span>Sign out to login screen</span>
        </button>
      </div>
    </div>
  );
}

function OwnerPinSetupDialog({
  open,
  session,
  onClose,
}: {
  open: boolean;
  session: Session;
  onClose: () => void;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSave = async () => {
    if (!/^\d{4}$/.test(pin)) {
      setError('Enter exactly 4 digits.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.updateOwnPin({ pin });
      updateMe({ user: { ...session.user, hasPin: true }, shop: session.shop });
      toast.success('Counter PIN saved');
      setPin('');
      onClose();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      title="Create your 4-digit Counter PIN"
      onClose={onClose}
      size="sm"
      dismissible={!busy}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>Later</Button>
          <Button variant="primary" loading={busy} onClick={() => void handleSave()}>
            Save PIN
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-muted-ink">
          Set a quick 4-digit PIN so you can lock the counter and switch back from staff accounts without re-typing your password.
        </p>
        <Field label="4-digit Counter PIN" required error={error ?? undefined}>
          {(a) => (
            <input
              {...a}
              data-autofocus=""
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                setError(null);
              }}
              placeholder="••••"
              className="control num text-center tracking-widest"
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}

export function AppLayout() {
  const session = useStore(sessionStore, (s) => s.session);
  const locked = useStore(sessionStore, (s) => s.locked);
  const location = useLocation();
  const navigate = useNavigate();

  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [pinSwitchOpen, setPinSwitchOpen] = useState(false);
  const [myPinOpen, setMyPinOpen] = useState(false);
  const [pinPromptDismissed, setPinPromptDismissed] = useState(false);

  // Mount hardware barcode scanner exactly once in the authenticated layout (disabled while locked).
  useHardwareBarcodeScanner(Boolean(session) && !locked);

  // Unlock Web Audio on the first user gesture anywhere in the shell.
  useEffect(() => {
    const unlock = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  if (!session) return null;

  const { user, shop } = session;

  const handleSignOut = () => {
    setMenuOpen(false);
    setMoreOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  const handleLockCounter = () => {
    setMenuOpen(false);
    setMoreOpen(false);
    lockCounter();
  };

  if (locked) {
    return (
      <CounterLockScreen
        session={session}
        onUnlocked={(nextRole) => {
          if (nextRole === 'CASHIER') {
            navigate('/pos', { replace: true });
          }
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const primaryMobile = visibleNav.filter((item) => item.mobilePrimary);
  const extraMobile = visibleNav.filter((item) => !item.mobilePrimary);
  const title = pageTitle(location.pathname);

  const showOwnerPinSetup =
    !shop.isDemo && user.role === 'OWNER' && user.hasPin === false && !pinPromptDismissed;

  return (
    <div className="flex min-h-dvh w-full max-w-full overflow-x-clip bg-canvas text-ink">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 z-(--z-nav) hidden h-dvh w-56 shrink-0 flex-col border-r border-border bg-surface lg:flex">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <img src="/favicon.svg" alt="" className="size-8 rounded-control" />
          <span className="text-lg font-bold text-ink">ShopOS</span>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-2" aria-label="Main navigation">
          {visibleNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-control px-3 text-base font-medium transition-colors ${
                  isActive
                    ? 'bg-primary-soft font-semibold text-primary'
                    : 'text-ink hover:bg-muted'
                }`
              }
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <header className="sticky top-0 z-(--z-nav) flex min-h-14 min-w-0 items-center justify-between gap-2 border-b border-border bg-surface px-3 lg:px-6">
          <h1 className="min-w-0 truncate text-lg font-bold lg:text-2xl">{title}</h1>

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden items-center gap-2 text-sm text-muted-ink sm:flex">
              <span className="max-w-44 truncate font-medium text-ink">{shop.name}</span>
              {shop.isDemo && (
                <span className="rounded-full bg-low-soft px-2.5 py-0.5 text-xs font-bold text-low">
                  Demo shop
                </span>
              )}
            </div>

            <button
              type="button"
              aria-label="Lock counter"
              title="Lock counter"
              onClick={handleLockCounter}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control border border-border-strong bg-surface px-2.5 text-sm font-semibold text-ink hover:bg-muted sm:px-3"
            >
              <Lock className="size-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Lock</span>
            </button>

            <div className="relative">
              <button
                type="button"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((o) => !o)}
                className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border-strong bg-surface px-2.5 text-sm font-semibold text-ink hover:bg-muted sm:px-3"
              >
                <UserRound className="size-4 shrink-0" aria-hidden="true" />
                <span className="max-w-20 truncate sm:max-w-28">{user.fullName}</span>
              </button>

              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-(--z-nav)" onClick={() => setMenuOpen(false)} />
                  <div
                    role="menu"
                    className="panel absolute right-0 z-(--z-banner) mt-1 w-56 overflow-hidden p-1 shadow-dialog"
                  >
                    <div className="border-b border-border px-3 py-2 text-sm">
                      <p className="truncate font-semibold text-ink">{user.fullName}</p>
                      <p className="text-muted-ink">{user.role}</p>
                      {shop.isDemo && (
                        <span className="mt-1 inline-block rounded-full bg-low-soft px-2 py-0.5 text-xs font-bold text-low sm:hidden">
                          Demo shop
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex min-h-11 w-full items-center gap-2 rounded-control px-3 text-left text-sm font-medium hover:bg-muted"
                      onClick={handleLockCounter}
                    >
                      <Lock className="size-4 shrink-0" aria-hidden="true" />
                      <span>Lock counter</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex min-h-11 w-full items-center gap-2 rounded-control px-3 text-left text-sm font-medium hover:bg-muted"
                      onClick={() => { setMenuOpen(false); setPinSwitchOpen(true); }}
                    >
                      <Users className="size-4 shrink-0" aria-hidden="true" />
                      <span>Switch user</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex min-h-11 w-full items-center gap-2 rounded-control px-3 text-left text-sm font-medium hover:bg-muted"
                      onClick={() => { setMenuOpen(false); setMyPinOpen(true); }}
                    >
                      <KeyRound className="size-4 shrink-0" aria-hidden="true" />
                      <span>My PIN</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="flex min-h-11 w-full items-center gap-2 rounded-control px-3 text-left text-sm font-medium text-danger hover:bg-expired-soft"
                      onClick={handleSignOut}
                    >
                      <LogOut className="size-4 shrink-0" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="min-w-0 w-full flex-1 overflow-x-clip p-3 pb-24 lg:p-6 lg:pb-6">
          <Outlet />
        </main>

        {/* Mobile bottom navigation */}
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-(--z-nav) flex border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          {primaryMobile.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                  isActive ? 'text-primary' : 'text-muted-ink'
                }`
              }
            >
              {item.icon}
              <span>{item.mobileLabel ?? item.label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            aria-label="More navigation"
            onClick={() => setMoreOpen(true)}
            className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold text-muted-ink"
          >
            <Menu className="size-5 shrink-0" aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>
      </div>

      {/* Mobile "More" sheet */}
      <Dialog open={moreOpen} title="More" onClose={() => setMoreOpen(false)} size="sm">
        <div className="space-y-1">
          {extraMobile.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMoreOpen(false)}
              className="flex min-h-11 items-center gap-3 rounded-control px-3 text-base font-medium text-ink hover:bg-muted"
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
          {user.role !== 'CASHIER' && (
            <NavLink
              to="/inventory/movements"
              onClick={() => setMoreOpen(false)}
              className="flex min-h-11 items-center gap-3 rounded-control px-3 text-base font-medium text-ink hover:bg-muted"
            >
              <Package className="size-5 shrink-0" aria-hidden="true" />
              <span>Stock history</span>
            </NavLink>
          )}
          <div className="mt-2 border-t border-border pt-2">
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-base font-medium hover:bg-muted"
              onClick={handleLockCounter}
            >
              <Lock className="size-5 shrink-0" aria-hidden="true" />
              <span>Lock counter</span>
            </button>
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-base font-medium hover:bg-muted"
              onClick={() => { setMoreOpen(false); setPinSwitchOpen(true); }}
            >
              <Users className="size-5 shrink-0" aria-hidden="true" />
              <span>Switch user</span>
            </button>
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-base font-medium hover:bg-muted"
              onClick={() => { setMoreOpen(false); setMyPinOpen(true); }}
            >
              <KeyRound className="size-5 shrink-0" aria-hidden="true" />
              <span>My PIN</span>
            </button>
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-base font-medium text-danger hover:bg-expired-soft"
              onClick={handleSignOut}
            >
              <LogOut className="size-5 shrink-0" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </Dialog>

      <PinSwitchDialog open={pinSwitchOpen} onClose={() => setPinSwitchOpen(false)} />
      <MyPinDialog open={myPinOpen} onClose={() => setMyPinOpen(false)} />
      <OwnerPinSetupDialog
        open={showOwnerPinSetup}
        session={session}
        onClose={() => setPinPromptDismissed(true)}
      />
    </div>
  );
}
