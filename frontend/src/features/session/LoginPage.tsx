import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useStore } from 'zustand';
import { isApiError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { signIn } from './sessionActions';
import { sessionStore } from './sessionStore';

export function LoginPage() {
  const navigate = useNavigate();
  const expired = useStore(sessionStore, (s) => s.expired);

  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanedPhone = phone.trim();
    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      setFormError('Enter a valid 10-digit mobile number.');
      return;
    }
    if (!password) {
      setFormError('Enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const auth = await signIn({ phone: cleanedPhone, password });
      if (auth.user.role === 'OWNER' && !auth.shop.onboardingCompleted) {
        navigate('/onboarding', { replace: true });
      } else {
        navigate('/pos', { replace: true });
      }
    } catch (err) {
      if (isApiError(err, 'INVALID_CREDENTIALS')) {
        setFormError('Mobile number or password is wrong');
      } else if (isApiError(err, 'RATE_LIMITED')) {
        setFormError('Too many tries. Wait 15 minutes.');
      } else {
        setFormError(messageFor(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <div className="panel space-y-5 p-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-ink">Sign in</h1>
          {expired && (
            <p className="rounded-control border border-low bg-low-soft px-3 py-2 text-sm font-semibold text-low" role="status">
              Please sign in again. Your cart is saved.
            </p>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
          <Field label="Mobile number" required>
            {(a) => (
              <input
                {...a}
                type="tel"
                inputMode="numeric"
                autoComplete="username"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="9876543210"
                className="control num"
              />
            )}
          </Field>

          <Field label="Password" required>
            {(a) => (
              <div className="relative flex items-center">
                <input
                  {...a}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="control pr-12"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-0 flex size-11 items-center justify-center text-muted-ink hover:text-ink"
                >
                  {showPassword ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
                </button>
              </div>
            )}
          </Field>

          {formError && (
            <p className="flex items-center gap-2 rounded-control border border-danger bg-expired-soft px-3 py-2 text-sm font-semibold text-expired" role="alert">
              <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </p>
          )}

          <Button type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
            Sign in
          </Button>
        </form>

        <div className="space-y-2 border-t border-border pt-4 text-sm text-muted-ink">
          <p>
            New here?{' '}
            <Link to="/register" className="font-semibold text-primary hover:underline">
              Create a shop
            </Link>
          </p>
          <p>Forgot password? Ask the shop owner.</p>
        </div>
      </div>
    </div>
  );
}
