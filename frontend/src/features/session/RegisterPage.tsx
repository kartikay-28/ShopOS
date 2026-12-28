import { Check, ChevronDown, CircleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { isApiError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { AuthActionButton, type AuthButtonState } from './components/AuthActionButton';
import { usePublicStage } from './components/PublicStageContext';
import { register } from './sessionActions';

export const GST_STATE_CODES: readonly { code: string; name: string }[] = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
  { code: '97', name: 'Other Territory' },
];

export function RegisterPage() {
  const navigate = useNavigate();
  const stage = usePublicStage();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [stateCode, setStateCode] = useState('27'); // default kept unchanged
  const [btnState, setBtnState] = useState<AuthButtonState>('idle');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const nameRef = useRef<HTMLInputElement | null>(null);
  const phoneRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const shopNameRef = useRef<HTMLInputElement | null>(null);
  const stateRef = useRef<HTMLSelectElement | null>(null);
  const lastWavedNameRef = useRef('');
  const prevReadyRef = useRef({ phone: false, password: false });
  const slowTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const nameId = useId();
  const phoneId = useId();
  const passwordId = useId();
  const shopNameId = useId();
  const stateId = useId();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (slowTimerRef.current !== null) window.clearTimeout(slowTimerRef.current);
      stage?.stageHandleRef.current?.setAuthPending(false);
    };
  }, [stage]);

  useEffect(() => {
    stage?.setRegisterShopName(shopName);
  }, [stage, shopName]);

  const phoneDigits = phone.replace(/\D/g, '').slice(0, 10);
  const phoneValid = /^[6-9]\d{9}$/.test(phoneDigits);
  const passwordLenOk = password.length >= 8 && password.length <= 72;
  const remainingPw = Math.max(0, 8 - password.length);
  const nameReady = fullName.trim().length > 0;
  const shopReady = shopName.trim().length > 0;

  // Announce state transitions politely (never every keystroke)
  useEffect(() => {
    if (phoneValid && !prevReadyRef.current.phone) {
      setAnnouncement('Mobile number ready.');
    } else if (passwordLenOk && !prevReadyRef.current.password) {
      setAnnouncement('Password length is fine.');
    }
    prevReadyRef.current = { phone: phoneValid, password: passwordLenOk };
  }, [phoneValid, passwordLenOk]);

  const validateField = (field: string, val: string): string | undefined => {
    if (field === 'fullName' && !val.trim()) return 'Enter your full name.';
    if (field === 'phone' && !/^[6-9]\d{9}$/.test(val.trim())) {
      return 'Enter a 10-digit mobile number starting with 6–9.';
    }
    if (field === 'password' && (val.length < 8 || val.length > 72)) {
      return 'Use 8 to 72 characters.';
    }
    if (field === 'shopName' && !val.trim()) return 'Enter the name shown on your shop sign.';
    if (field === 'stateCode' && !val) return 'Choose your GST state.';
    return undefined;
  };

  const onBlurField = (field: string, val: string) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateField(field, val);
    setErrors((prev) => {
      const next = { ...prev };
      if (err) next[field] = err;
      else delete next[field];
      return next;
    });
    if (field === 'fullName' && val.trim() && val.trim() !== lastWavedNameRef.current) {
      lastWavedNameRef.current = val.trim();
      stage?.stageHandleRef.current?.waveKeeper('blur');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setTouched({ fullName: true, phone: true, password: true, shopName: true, stateCode: true });

    const nextErrors: Record<string, string> = {};
    let firstInvalid: HTMLElement | null = null;

    const checks: [string, string, HTMLElement | null][] = [
      ['fullName', fullName, nameRef.current],
      ['phone', phoneDigits, phoneRef.current],
      ['password', password, passwordRef.current],
      ['shopName', shopName, shopNameRef.current],
      ['stateCode', stateCode, stateRef.current],
    ];
    for (const [k, v, refEl] of checks) {
      const msg = validateField(k, v);
      if (msg) {
        nextErrors[k] = msg;
        if (!firstInvalid) firstInvalid = refEl;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      firstInvalid?.focus();
      return;
    }

    setErrors({});
    setBtnState('pending');
    stage?.stageHandleRef.current?.setAuthPending(true);
    if (slowTimerRef.current !== null) window.clearTimeout(slowTimerRef.current);
    slowTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setBtnState((s) => (s === 'pending' ? 'slow' : s));
    }, 5000);

    try {
      await register({
        fullName: fullName.trim(),
        phone: phoneDigits,
        password,
        shopName: shopName.trim(),
        stateCode,
      });
      if (mountedRef.current) {
        setBtnState('success');
        navigate('/onboarding', { replace: true });
      }
    } catch (err) {
      if (!mountedRef.current) return;
      stage?.stageHandleRef.current?.setAuthPending(false);
      setBtnState('error');
      if (isApiError(err, 'DUPLICATE_PHONE')) {
        setErrors({ phone: 'This mobile number is already registered. Sign in instead.' });
        phoneRef.current?.focus();
      } else if (isApiError(err, 'VALIDATION_FAILED') && err.problem.errors?.length) {
        const mapped: Record<string, string> = {};
        for (const fe of err.problem.errors) mapped[fe.field] = fe.message;
        setErrors(mapped);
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
        <div className="auth-gap mx-auto flex w-full max-w-[440px] flex-col gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-bold tracking-[-0.02em] text-[#f8fafc]">Open your shop</h1>
            <p className="text-sm text-[#94a3b8]">
              All fields required. You pick Kirana, Apparel, Electronics or General in the next step.
            </p>
          </div>

          <span className="sr-only" aria-live="polite">
            {announcement}
          </span>

          <form onSubmit={(e) => void handleSubmit(e)} className="auth-gap flex flex-col gap-3.5" noValidate>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={nameId} className="block text-sm font-semibold text-[#f8fafc] transition-colors">
                    Your name
                  </label>
                  {nameReady && (
                    <Check className="size-4 shrink-0 text-[#22C98A]" aria-hidden="true" />
                  )}
                </div>
                <input
                  ref={nameRef}
                  id={nameId}
                  type="text"
                  maxLength={80}
                  autoComplete="name"
                  value={fullName}
                  onBlur={(e) => onBlurField('fullName', e.target.value)}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (fullName.length === 0 && next.length > 0) {
                      stage?.stageHandleRef.current?.waveKeeper('name');
                    }
                    setFullName(next);
                    if (btnState === 'error') setBtnState('idle');
                  }}
                  aria-invalid={touched.fullName && errors.fullName ? true : undefined}
                  aria-describedby={touched.fullName && errors.fullName ? `${nameId}-err` : undefined}
                  className="pub-input"
                />
                {touched.fullName && errors.fullName && (
                  <p id={`${nameId}-err`} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-300">
                    <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{errors.fullName}</span>
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={phoneId} className="block text-sm font-semibold text-[#f8fafc] transition-colors">
                    Mobile number
                  </label>
                  <span className="num text-xs font-semibold text-[#94a3b8]">
                    {phoneValid ? (
                      <Check className="size-4 text-[#22C98A]" aria-hidden="true" />
                    ) : (
                      `${phoneDigits.length}/10`
                    )}
                  </span>
                </div>
                <div
                  className="pub-phone-group"
                  data-invalid={touched.phone && errors.phone ? 'true' : undefined}
                >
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
                    onBlur={(e) => onBlurField('phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
                    onChange={(e) => {
                      // Never block paste or autofill: strip non-digits safely
                      setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                      if (btnState === 'error') setBtnState('idle');
                    }}
                    placeholder="9876543210"
                    aria-invalid={touched.phone && errors.phone ? true : undefined}
                    aria-describedby={touched.phone && errors.phone ? `${phoneId}-err` : undefined}
                    className="pub-phone-input num"
                  />
                </div>
                {touched.phone && errors.phone && (
                  <p id={`${phoneId}-err`} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-300">
                    <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{errors.phone}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={passwordId} className="block text-sm font-semibold text-[#f8fafc] transition-colors">
                  Password (8+ characters)
                </label>
                <span className={`text-xs font-medium ${passwordLenOk ? 'text-[#22C98A]' : 'text-[#94a3b8]'}`}>
                  {password.length === 0
                    ? '0/8'
                    : passwordLenOk
                      ? 'Length is fine'
                      : `${remainingPw} more character${remainingPw === 1 ? '' : 's'}`}
                </span>
              </div>
              <input
                ref={passwordRef}
                id={passwordId}
                type="password"
                autoComplete="new-password"
                value={password}
                onBlur={(e) => onBlurField('password', e.target.value)}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (btnState === 'error') setBtnState('idle');
                }}
                aria-invalid={touched.password && errors.password ? true : undefined}
                aria-describedby={touched.password && errors.password ? `${passwordId}-err` : undefined}
                className="pub-input"
              />
              {/* Length progress bar only (not a strength score) */}
              <div className="h-1 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                <div
                  className={`h-full origin-left transition-transform duration-150 ${passwordLenOk ? 'bg-[#22C98A]' : 'bg-[#f59e0b]'}`}
                  style={{ transform: `scaleX(${Math.min(1, password.length / 8)})` }}
                />
              </div>
              {touched.password && errors.password && (
                <p id={`${passwordId}-err`} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-300">
                  <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{errors.password}</span>
                </p>
              )}
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={shopNameId} className="block text-sm font-semibold text-[#f8fafc] transition-colors">
                    Shop name
                  </label>
                  {shopReady && (
                    <Check className="size-4 shrink-0 text-[#22C98A]" aria-hidden="true" />
                  )}
                </div>
                <input
                  ref={shopNameRef}
                  id={shopNameId}
                  type="text"
                  maxLength={120}
                  value={shopName}
                  onBlur={(e) => onBlurField('shopName', e.target.value)}
                  onChange={(e) => {
                    setShopName(e.target.value);
                    stage?.triggerSignPulse();
                    if (btnState === 'error') setBtnState('idle');
                  }}
                  placeholder="Your Shop"
                  aria-invalid={touched.shopName && errors.shopName ? true : undefined}
                  aria-describedby={touched.shopName && errors.shopName ? `${shopNameId}-err` : undefined}
                  className="pub-input"
                />
                {touched.shopName && errors.shopName && (
                  <p id={`${shopNameId}-err`} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-300">
                    <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{errors.shopName}</span>
                  </p>
                )}
                <div aria-hidden="true" className="pointer-events-none select-none pt-1 lg:hidden">
                  <p className="mb-1 text-xs font-medium text-[#94a3b8]">Sign preview</p>
                  <div className="flex items-center justify-center rounded-xl border border-[#f59e0b]/70 bg-[#060913] px-3 py-2 text-center">
                    <span className="truncate text-sm font-bold tracking-tight text-[#f8fafc]">
                      {shopName.trim() || 'Your Shop'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor={stateId} className="block text-sm font-semibold text-[#f8fafc] transition-colors">
                  State
                </label>
                <div className="relative">
                  <select
                    ref={stateRef}
                    id={stateId}
                    value={stateCode}
                    onBlur={(e) => onBlurField('stateCode', e.target.value)}
                    onChange={(e) => {
                      const nextCode = e.target.value;
                      setStateCode(nextCode);
                      stage?.stageHandleRef.current?.setStateCodeBadge(nextCode);
                    }}
                    aria-invalid={touched.stateCode && errors.stateCode ? true : undefined}
                    aria-describedby={touched.stateCode && errors.stateCode ? `${stateId}-err` : undefined}
                    className="pub-input appearance-none pr-10"
                  >
                    {GST_STATE_CODES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#94a3b8]"
                  />
                </div>
                {touched.stateCode && errors.stateCode && (
                  <p id={`${stateId}-err`} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-300">
                    <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{errors.stateCode}</span>
                  </p>
                )}
              </div>
            </div>

            {formError && (
              <p
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-red-400/40 bg-red-950/70 px-3.5 py-2.5 text-sm font-semibold text-red-200"
              >
                <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </p>
            )}

            <AuthActionButton
              type="submit"
              state={btnState}
              idleLabel="Create shop"
              pendingLabel="Creating your shop…"
              slowLabel="Still creating your shop…"
              successLabel="Opening your counter…"
              errorLabel="Create shop"
              className="w-full bg-[#f59e0b] text-[#060913] hover:bg-[#fbbf24]"
            />
          </form>

          <p className="text-sm text-[#94a3b8]">
            Already have a shop?{' '}
            <Link to="/login" className="font-semibold text-[#3b82f6] hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>

      <div className="pointer-events-none hidden lg:block" aria-hidden="true" />
    </div>
  );
}
