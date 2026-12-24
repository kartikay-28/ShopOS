import { useState } from 'react';
import { shopApi } from '@/api/endpoints';
import { isApiError } from '@/api/errors';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { toast } from '@/components/Toast';
import { GST_STATE_CODES } from '@/features/session/RegisterPage';
import { updateShop } from '@/features/session/sessionStore';
import type { ShopResponse, ShopUpdateRequest } from '@/types/api';
import type { GstRegistrationType } from '@/types/enums';

function currentFinancialYear(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === 'year')?.value ?? 2026);
  const m = Number(parts.find((p) => p.type === 'month')?.value ?? 4);
  const start = m >= 4 ? y : y - 1;
  return `${String(start).slice(-2)}${String(start + 1).slice(-2)}`;
}

export function DetailsStep({
  shop,
  onBack,
  onDone,
}: {
  shop: ShopResponse;
  onBack: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(shop.name);
  const [phone, setPhone] = useState(shop.phone ?? '');
  const [addressLine, setAddressLine] = useState(shop.addressLine ?? '');
  const [city, setCity] = useState(shop.city ?? '');
  const [pincode, setPincode] = useState(shop.pincode ?? '');
  const [stateCode, setStateCode] = useState(shop.stateCode);
  const [gstType, setGstType] = useState<GstRegistrationType>(shop.gstRegistrationType);
  const [gstin, setGstin] = useState(shop.gstin ?? '');
  const [upiId, setUpiId] = useState(shop.upiId ?? '');
  const [upiPayeeName, setUpiPayeeName] = useState(shop.upiPayeeName ?? shop.name);
  const [invoicePrefix, setInvoicePrefix] = useState(shop.invoicePrefix);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const fy = currentFinancialYear();

  const handleSave = async () => {
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = 'Enter your shop name.';
    if (phone.trim() && !/^[6-9]\d{9}$/.test(phone.trim())) {
      nextErrors.phone = 'Enter a valid 10-digit mobile number.';
    }
    if (pincode.trim() && !/^\d{6}$/.test(pincode.trim())) {
      nextErrors.pincode = 'Pincode must be 6 digits.';
    }
    const cleanGstin = gstin.trim().toUpperCase();
    if (gstType !== 'UNREGISTERED') {
      if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(cleanGstin)) {
        nextErrors.gstin = 'Enter a valid 15-character GSTIN.';
      } else if (cleanGstin.slice(0, 2) !== stateCode) {
        nextErrors.gstin = `First two digits of GSTIN must match state code ${stateCode}.`;
      }
    }
    const cleanPrefix = invoicePrefix.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,4}$/.test(cleanPrefix)) {
      nextErrors.invoicePrefix = 'Use 1–4 uppercase letters or digits.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload: ShopUpdateRequest = {
      name: name.trim(),
      phone: phone.trim() || null,
      addressLine: addressLine.trim() || null,
      city: city.trim() || null,
      stateCode,
      pincode: pincode.trim() || null,
      gstRegistrationType: gstType,
      gstin: gstType === 'UNREGISTERED' ? null : cleanGstin,
      upiId: upiId.trim() || null,
      upiPayeeName: upiId.trim() ? (upiPayeeName.trim() || name.trim()) : null,
      invoicePrefix: cleanPrefix,
    };

    setBusy(true);
    try {
      const updated = await shopApi.update(payload);
      updateShop(updated);
      onDone();
    } catch (err) {
      if (isApiError(err, 'VALIDATION_FAILED') && err.problem.errors?.length) {
        const mapped: Record<string, string> = {};
        for (const fe of err.problem.errors) mapped[fe.field] = fe.message;
        setErrors(mapped);
      } else if (isApiError(err, 'PREFIX_LOCKED')) {
        setErrors({ invoicePrefix: messageFor(err) });
      } else {
        toast.error(messageFor(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-2">
        <Field label="Shop name" required error={errors.name}>
          {(a) => <input {...a} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className="control" />}
        </Field>
        <Field label="Phone" error={errors.phone}>
          {(a) => (
            <input
              {...a}
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
              className="control num"
            />
          )}
        </Field>
        <Field label="Address" error={errors.addressLine}>
          {(a) => <input {...a} value={addressLine} onChange={(e) => setAddressLine(e.target.value)} className="control" />}
        </Field>
        <Field label="City" error={errors.city}>
          {(a) => <input {...a} value={city} onChange={(e) => setCity(e.target.value)} className="control" />}
        </Field>
        <Field label="Pincode" error={errors.pincode}>
          {(a) => (
            <input
              {...a}
              inputMode="numeric"
              maxLength={6}
              value={pincode}
              onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="control num"
            />
          )}
        </Field>
        <Field label="State" required error={errors.stateCode}>
          {(a) => (
            <select {...a} value={stateCode} onChange={(e) => setStateCode(e.target.value)} className="control">
              {GST_STATE_CODES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-ink">GST registration</legend>
        <div className="flex flex-wrap gap-4">
          {([
            ['UNREGISTERED', 'Unregistered'],
            ['REGULAR', 'Regular'],
            ['COMPOSITION', 'Composition'],
          ] as const).map(([val, label]) => (
            <label key={val} className="flex min-h-11 items-center gap-2 text-base">
              <input
                type="radio"
                name="gstRegistrationType"
                checked={gstType === val}
                onChange={() => setGstType(val)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {gstType !== 'UNREGISTERED' && (
        <Field label="GSTIN" required error={errors.gstin}>
          {(a) => (
            <input
              {...a}
              maxLength={15}
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
              placeholder={`${stateCode}ABCDE1234F1Z5`}
              className="control font-mono uppercase"
            />
          )}
        </Field>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Field label="UPI ID (optional)" hint="Leave blank to hide UPI QR at checkout." error={errors.upiId}>
          {(a) => <input {...a} value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="shopname@bank" className="control" />}
        </Field>
        <Field label="UPI payee name" error={errors.upiPayeeName}>
          {(a) => <input {...a} value={upiPayeeName} onChange={(e) => setUpiPayeeName(e.target.value)} className="control" />}
        </Field>
      </div>

      <Field
        label="Invoice prefix"
        required
        hint={`Bills look like ${(invoicePrefix.trim().toUpperCase() || 'INV')}/${fy}/000001`}
        error={errors.invoicePrefix}
      >
        {(a) => (
          <input
            {...a}
            maxLength={4}
            value={invoicePrefix}
            onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
            className="control max-w-40 font-mono uppercase"
          />
        )}
      </Field>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button onClick={onBack}>Back</Button>
        <Button variant="primary" size="lg" loading={busy} onClick={() => void handleSave()}>
          Continue
        </Button>
      </div>
    </div>
  );
}
