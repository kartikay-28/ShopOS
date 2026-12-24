import { CircleAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { isApiError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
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
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [stateCode, setStateCode] = useState('27');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormError(null);

    const nextErrors: Record<string, string> = {};
    if (!fullName.trim()) nextErrors.fullName = 'Enter your name.';
    if (!/^[6-9]\d{9}$/.test(phone.trim())) nextErrors.phone = 'Enter a valid 10-digit mobile number starting with 6–9.';
    if (password.length < 8 || password.length > 72) nextErrors.password = 'Password must be 8–72 characters.';
    if (!shopName.trim()) nextErrors.shopName = 'Enter your shop name.';
    if (!stateCode) nextErrors.stateCode = 'Select your state.';

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await register({
        fullName: fullName.trim(),
        phone: phone.trim(),
        password,
        shopName: shopName.trim(),
        stateCode,
      });
      navigate('/onboarding', { replace: true });
    } catch (err) {
      if (isApiError(err, 'DUPLICATE_PHONE')) {
        setErrors({ phone: 'This mobile number is already registered.' });
      } else if (isApiError(err, 'VALIDATION_FAILED') && err.problem.errors?.length) {
        const mapped: Record<string, string> = {};
        for (const fe of err.problem.errors) mapped[fe.field] = fe.message;
        setErrors(mapped);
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
        <h1 className="text-2xl font-bold text-ink">Create your shop</h1>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
          <Field label="Your name" required error={errors.fullName}>
            {(a) => (
              <input
                {...a}
                type="text"
                maxLength={80}
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="control"
              />
            )}
          </Field>

          <Field label="Mobile number" required error={errors.phone}>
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

          <Field label="Password (8+ characters)" required error={errors.password}>
            {(a) => (
              <input
                {...a}
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="control"
              />
            )}
          </Field>

          <Field label="Shop name" required error={errors.shopName}>
            {(a) => (
              <input
                {...a}
                type="text"
                maxLength={120}
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="control"
              />
            )}
          </Field>

          <Field label="State" required error={errors.stateCode}>
            {(a) => (
              <select
                {...a}
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                className="control"
              >
                {GST_STATE_CODES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>

          {formError && (
            <p className="flex items-center gap-2 rounded-control border border-danger bg-expired-soft px-3 py-2 text-sm font-semibold text-expired" role="alert">
              <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </p>
          )}

          <Button type="submit" variant="primary" size="lg" fullWidth loading={submitting}>
            Create shop
          </Button>
        </form>

        <p className="border-t border-border pt-4 text-sm text-muted-ink">
          Already have a shop?{' '}
          <Link to="/login" className="font-semibold text-primary hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
