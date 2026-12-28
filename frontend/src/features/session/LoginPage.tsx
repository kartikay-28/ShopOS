import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useStore } from 'zustand';
import { isApiError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { AuthActionButton, type AuthButtonState } from './components/AuthActionButton';
import { usePublicStage } from './components/PublicStageContext';
import { demoSignIn, signIn } from './sessionActions';
import { sessionStore } from './sessionStore';
import type { HeroShopType } from './HeroStage3D';

const DEMO_BTNS: { shopType: HeroShopType; label: string; name: string; dot: string }[] = [
  { shopType: 'GROCERY', label: 'Kirana', name: 'Sharma Kirana', dot: 'bg-[#22C98A]' },
  { shopType: 'APPAREL', label: 'Boutique', name: 'Rang Boutique', dot: 'bg-[#F0705A]' },
  { shopType: 'ELECTRONICS', label: 'Volt', name: 'Volt Electronics', dot: 'bg-[#22D3EE]' },
];

export function LoginPage() {
  const navigate = useNavigate();
  const stage = usePublicStage();
  const expired = useStore(sessionStore, (s) => s.expired);

  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [btnState, setBtnState] = useState<AuthButtonState>('idle');
  const [localDemoLoading, setLocalDemoLoading] = useState<HeroShopType | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const phoneRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const slowTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const phoneId = useId();
  const phoneErrId = useId();
  const passwordId = useId();
  const passwordErrId = useId();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (slowTimerRef.current !== null) window.clearTimeout(slowTimerRef.current);
      stage?.stageHandleRef.current?.setLoginFocusGlow(false);
    };
  }, [stage]);

  const demoLoading = stage ? stage.loadingDemo : localDemoLoading;
  const submitting = btnState === 'pending' || btnState === 'slow' || btnState === 'success';
  const busy = submitting || demoLoading !== null;

  const handleFieldFocus = () => stage?.stageHandleRef.current?.setLoginFocusGlow(true);
  const handleFieldBlur = () => {
    window.setTimeout(() => {
      if (document.activeElement !== phoneRef.current && document.activeElement !== passwordRef.current) {
        stage?.stageHandleRef.current?.setLoginFocusGlow(false);
      }
    }, 0);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPhoneError(null);
    setPasswordError(null);
    setFormError(null);

    const cleanedPhone = phone.trim();
    let invalidFirst: HTMLInputElement | null = null;
    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      setPhoneError('Enter a 10-digit mobile number starting with 6–9.');
      invalidFirst = phoneRef.current;
    }
    if (!password) {
      setPasswordError('Enter your password.');
      if (!invalidFirst) invalidFirst = passwordRef.current;
    }
    if (invalidFirst) {
      invalidFirst.focus();
      return;
    }

    setBtnState('pending');
    if (slowTimerRef.current !== null) window.clearTimeout(slowTimerRef.current);
    slowTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setBtnState((s) => (s === 'pending' ? 'slow' : s));
    }, 5000);

    try {
      const auth = await signIn({ phone: cleanedPhone, password });
      if (!mountedRef.current) return;
      setBtnState('success');
      if (auth.user.role === 'OWNER' && !auth.shop.onboardingCompleted) {
        navigate('/onboarding', { replace: true });
      } else {
        navigate('/pos', { replace: true });
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setBtnState('error');
      if (isApiError(err, 'INVALID_CREDENTIALS')) {
        setFormError('Mobile number or password is wrong');
      } else if (isApiError(err, 'RATE_LIMITED')) {
        setFormError('Too many tries. Wait 15 minutes.');
      } else {
        setFormError(messageFor(err));
      }
    } finally {
      if (slowTimerRef.current !== null) {
        window.clearTimeout(slowTimerRef.current);
        slowTimerRef.current = null;
      }
    }
  };

  const handleDemo = async (shopType: HeroShopType) => {
    setFormError(null);
    stage?.setHoveredShop(shopType);
    if (stage) {
      await stage.triggerDemo(shopType);
      return;
    }
    setLocalDemoLoading(shopType);
    try {
      await demoSignIn(shopType);
      if (mountedRef.current) navigate('/pos', { replace: true });
    } catch (err) {
      if (mountedRef.current) setFormError(messageFor(err));
    } finally {
      if (mountedRef.current) setLocalDemoLoading(null);
    }
  };

  const activeDemoErr = demoLoading === null ? Object.values(stage?.demoError ?? {}).find(Boolean) : undefined;
  const shownError = formError ?? activeDemoErr;
  const loadingDemoName = demoLoading ? DEMO_BTNS.find((d) => d.shopType === demoLoading)?.name : null;

  return (
    <div className="grid w-full flex-1 grid-cols-1 lg:grid-cols-[minmax(380px,40%)_1fr]">
      <div
        data-stage-slot="true"
        className="pointer-events-none h-[200px] w-full shrink-0 lg:hidden"
        aria-hidden="true"
      />

      <main
        id="main-content"
        className="public-form-col relative z-20 flex flex-col justify-center bg-[#0b1120] px-6 py-6 lg:border-r lg:border-white/10 lg:px-10"
      >
        <div className="auth-gap mx-auto flex w-full max-w-[400px] flex-col gap-5">
          <div className="space-y-1">
            <h1 className="text-3xl font-bold tracking-[-0.02em] text-[#f8fafc]">Welcome back</h1>
            <p className="text-sm text-[#94a3b8] sm:text-base">Sign in to your counter.</p>
          </div>

          {expired && (
            <p
              role="status"
              className="rounded-xl border border-[#f59e0b]/45 bg-[#1a1406] px-4 py-2.5 text-sm font-medium text-[#fde68a]"
            >
              Your session expired. Sign in again — your cart is saved.
            </p>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="auth-gap flex flex-col gap-4" noValidate>
            <div className="space-y-1.5">
              <label htmlFor={phoneId} className="block text-sm font-semibold text-[#f8fafc] transition-colors">
                Mobile number
              </label>
              <div className="pub-phone-group" data-invalid={phoneError ? 'true' : undefined}>
                <span
                  aria-hidden="true"
                  className="flex shrink-0 select-none items-center border-r border-white/10 bg-white/[0.04] px-3.5 text-sm font-semibold text-[#94a3b8]"
                >
                  +91
                </span>
                <input
                  ref={phoneRef}
                  id={phoneId}
                  type="tel"
                  inputMode="numeric"
                  autoComplete="username"
                  maxLength={10}
                  value={phone}
                  onFocus={handleFieldFocus}
                  onBlur={handleFieldBlur}
                  onChange={(e) => {
                    setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                    if (btnState === 'error') setBtnState('idle');
                  }}
                  placeholder="9876543210"
                  aria-invalid={phoneError ? true : undefined}
                  aria-describedby={phoneError ? phoneErrId : undefined}
                  className="pub-phone-input num"
                />
              </div>
              {phoneError && (
                <p id={phoneErrId} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-300">
                  <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
                  <span>{phoneError}</span>
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor={passwordId} className="block text-sm font-semibold text-[#f8fafc] transition-colors">
                Password
              </label>
              <div className="relative flex items-center">
                <input
                  ref={passwordRef}
                  id={passwordId}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onFocus={handleFieldFocus}
                  onBlur={handleFieldBlur}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (btnState === 'error') setBtnState('idle');
                  }}
                  aria-invalid={passwordError ? true : undefined}
                  aria-describedby={passwordError ? passwordErrId : undefined}
                  className="pub-input pr-12"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-1 flex size-10 min-h-10 items-center justify-center rounded-lg text-[#94a3b8] transition-colors hover:bg-white/10 hover:text-[#f8fafc]"
                >
                  {showPassword ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
                </button>
              </div>
              {passwordError && (
                <p id={passwordErrId} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-300">
                  <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
                  <span>{passwordError}</span>
                </p>
              )}
            </div>

            {shownError && (
              <p
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-red-400/40 bg-red-950/70 px-3.5 py-2.5 text-sm font-semibold text-red-200"
              >
                <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
                <span>{shownError}</span>
              </p>
            )}

            <AuthActionButton
              type="submit"
              state={btnState}
              disabled={demoLoading !== null}
              idleLabel="Sign in"
              pendingLabel="Checking your details…"
              slowLabel="Still checking…"
              successLabel="Opening your counter…"
              errorLabel="Sign in"
              className="w-full bg-[#f59e0b] text-[#060913] hover:bg-[#fbbf24]"
            />
          </form>

          <div className="space-y-1 text-sm text-[#94a3b8]">
            <p>
              New here?{' '}
              <Link to="/register" className="font-semibold text-[#3b82f6] hover:underline">
                Create a shop
              </Link>
            </p>
            <p>Forgot password? Ask the shop owner.</p>
          </div>

          <div className="space-y-2 border-t border-white/10 pt-4">
            <p className="text-xs font-semibold text-[#94a3b8]">
              {loadingDemoName ? `Opening ${loadingDemoName}…` : 'Or look around first'}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {DEMO_BTNS.map((d) => {
                const loading = demoLoading === d.shopType;
                return (
                  <button
                    key={d.shopType}
                    type="button"
                    disabled={busy}
                    aria-busy={loading || undefined}
                    onMouseEnter={() => {
                      stage?.setHoveredShop(d.shopType);
                      stage?.preloadPos();
                    }}
                    onMouseLeave={() => stage?.setHoveredShop(null)}
                    onPointerDown={() => {
                      stage?.setHoveredShop(d.shopType);
                      stage?.preloadPos();
                    }}
                    onFocus={() => {
                      stage?.setHoveredShop(d.shopType);
                      stage?.preloadPos();
                    }}
                    onBlur={() => stage?.setHoveredShop(null)}
                    onClick={() => void handleDemo(d.shopType)}
                    className="inline-flex h-11 min-h-11 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-[#0f172a] px-2 text-xs font-semibold text-[#f8fafc] transition-colors hover:border-white/30 sm:text-sm"
                  >
                    <span className={`size-2 shrink-0 rounded-full ${d.dot}`} aria-hidden="true" />
                    <span>{d.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </main>

      <div className="pointer-events-none hidden lg:block" aria-hidden="true" />
    </div>
  );
}
