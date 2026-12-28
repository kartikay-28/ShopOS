import { ChevronDown, CircleAlert, Loader2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { isApiError } from '@/api/errors';
import { messageFor } from '@/api/messages';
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
  const [stateCode, setStateCode] = useState('27'); // kept unchanged
  const [submitting, setSubmitting] = useState(false);
  const [slowWake, setSlowWake] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const nameRef = useRef<HTMLInputElement | null>(null);
  const phoneRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const shopNameRef = useRef<HTMLInputElement | null>(null);
  const stateRef = useRef<HTMLSelectElement | null>(null);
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
    };
  }, []);

  useEffect(() => {
    stage?.setRegisterShopName(shopName);
  }, [stage, shopName]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormError(null);

    const nextErrors: Record<string, string> = {};
    let firstInvalid: HTMLElement | null = null;

    if (!fullName.trim()) {
      nextErrors.fullName = 'Enter your full name.';
      firstInvalid = nameRef.current;
    }
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      nextErrors.phone = 'Enter a 10-digit mobile number starting with 6–9.';
      if (!firstInvalid) firstInvalid = phoneRef.current;
    }
    if (password.length < 8 || password.length > 72) {
      nextErrors.password = 'Use 8 to 72 characters.';
      if (!firstInvalid) firstInvalid = passwordRef.current;
    }
    if (!shopName.trim()) {
      nextErrors.shopName = 'Enter the name shown on your shop sign.';
      if (!firstInvalid) firstInvalid = shopNameRef.current;
    }
    if (!stateCode) {
      nextErrors.stateCode = 'Choose your GST state.';
      if (!firstInvalid) firstInvalid = stateRef.current;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      firstInvalid?.focus();
      return;
    }

    setSubmitting(true);
    setSlowWake(false);
    if (slowTimerRef.current !== null) window.clearTimeout(slowTimerRef.current);
    slowTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setSlowWake(true);
    }, 5000);

    try {
      await register({
        fullName: fullName.trim(),
        phone: phone.trim(),
        password,
        shopName: shopName.trim(),
        stateCode,
      });
      if (mountedRef.current) navigate('/onboarding', { replace: true });
    } catch (err) {
      if (!mountedRef.current) return;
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
      if (mountedRef.current) {
        setSlowWake(false);
        setSubmitting(false);
      }
    }
  };

  return (
    <div className="grid w-full flex-1 grid-cols-1 lg:grid-cols-[minmax(380px,40%)_1fr]">
      {/* Dedicated mobile 3D scene band (200px) cleanly above the form */}
      <div
        data-stage-slot="true"
        className="pointer-events-none h-[200px] w-full shrink-0 lg:hidden"
        aria-hidden="true"
      />

      {/* Left form column — same 40% split as /login, same side padding as auth header */}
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

          <form onSubmit={(e) => void handleSubmit(e)} className="auth-gap flex flex-col gap-3.5" noValidate>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor={nameId} className="block text-sm font-semibold text-[#f8fafc]">
                  Your name
                </label>
                <input
                  ref={nameRef}
                  id={nameId}
                  type="text"
                  maxLength={80}
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  aria-invalid={errors.fullName ? true : undefined}
                  aria-describedby={errors.fullName ? `${nameId}-err` : undefined}
                  className="pub-input"
                />
                {errors.fullName && (
                  <p id={`${nameId}-err`} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-300">
                    <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{errors.fullName}</span>
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor={phoneId} className="block text-sm font-semibold text-[#f8fafc]">
                  Mobile number
                </label>
                <div className="pub-phone-group" data-invalid={errors.phone ? 'true' : undefined}>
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
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="9876543210"
                    aria-invalid={errors.phone ? true : undefined}
                    aria-describedby={errors.phone ? `${phoneId}-err` : undefined}
                    className="pub-phone-input num"
                  />
                </div>
                {errors.phone && (
                  <p id={`${phoneId}-err`} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-300">
                    <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{errors.phone}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor={passwordId} className="block text-sm font-semibold text-[#f8fafc]">
                Password (8+ characters)
              </label>
              <input
                ref={passwordRef}
                id={passwordId}
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? `${passwordId}-err` : undefined}
                className="pub-input"
              />
              {errors.password && (
                <p id={`${passwordId}-err`} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-300">
                  <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{errors.password}</span>
                </p>
              )}
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor={shopNameId} className="block text-sm font-semibold text-[#f8fafc]">
                  Shop name
                </label>
                <input
                  ref={shopNameRef}
                  id={shopNameId}
                  type="text"
                  maxLength={120}
                  value={shopName}
                  onChange={(e) => {
                    setShopName(e.target.value);
                    stage?.triggerSignPulse();
                  }}
                  placeholder="Your Shop"
                  aria-invalid={errors.shopName ? true : undefined}
                  aria-describedby={errors.shopName ? `${shopNameId}-err` : undefined}
                  className="pub-input"
                />
                {errors.shopName && (
                  <p id={`${shopNameId}-err`} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-300">
                    <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{errors.shopName}</span>
                  </p>
                )}
                {/* Non-interactive mobile sign preview placed cleanly UNDER Shop name */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none pt-1 lg:hidden"
                >
                  <p className="mb-1 text-xs font-medium text-[#94a3b8]">Sign preview</p>
                  <div className="flex items-center justify-center rounded-xl border border-[#f59e0b]/70 bg-[#060913] px-3 py-2 text-center">
                    <span className="truncate text-sm font-bold tracking-tight text-[#f8fafc]">
                      {shopName.trim() || 'Your Shop'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor={stateId} className="block text-sm font-semibold text-[#f8fafc]">
                  State
                </label>
                <div className="relative">
                  <select
                    ref={stateRef}
                    id={stateId}
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    aria-invalid={errors.stateCode ? true : undefined}
                    aria-describedby={errors.stateCode ? `${stateId}-err` : undefined}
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
                {errors.stateCode && (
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

            <button
              type="submit"
              disabled={submitting}
              aria-busy={submitting || undefined}
              className="inline-flex h-12 min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#f59e0b] px-6 text-[0.9375rem] font-semibold text-[#060913] transition-colors hover:bg-[#fbbf24]"
            >
              {submitting && <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />}
              <span>{submitting ? 'Creating shop…' : 'Create shop'}</span>
            </button>

            {submitting && slowWake && (
              <p className="text-center text-xs font-medium text-[#fde68a]" role="status">
                The server is waking up. This can take a few minutes.
              </p>
            )}
          </form>

          <p className="text-sm text-[#94a3b8]">
            Already have a shop?{' '}
            <Link to="/login" className="font-semibold text-[#3b82f6] hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>

      {/* Right 60% stays transparent so PublicLayout's live 3D "Your Shop" sign shows cleanly */}
      <div className="pointer-events-none hidden lg:block" aria-hidden="true" />
    </div>
  );
}
