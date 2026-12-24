import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { shopApi } from '@/api/endpoints';
import { messageFor } from '@/api/messages';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { toast } from '@/components/Toast';
import { updateShop } from '@/features/session/sessionStore';
import type { AttributeDefinition, ShopConfig, ShopResponse } from '@/types/api';
import type { AttributeType, Unit } from '@/types/enums';

const DEMO_REASON = 'Not available in the demo shop';
const UNITS: Unit[] = ['NOS', 'KGS', 'GMS', 'LTR', 'MLT', 'MTR', 'PAC', 'BOX', 'DOZ', 'PRS'];
const ATTR_TYPES: AttributeType[] = ['TEXT', 'NUMBER', 'DATE', 'SELECT', 'BOOLEAN'];
const DECIMAL_PATTERN = /^\d*(\.\d*)?$/;

function DecimalInput({
  id,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
  required,
  value,
  max,
  onChange,
}: {
  id: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
  required?: boolean;
  value: number;
  max?: number;
  onChange: (n: number) => void;
}) {
  const [draft, setDraft] = useState(() => String(value));
  const prevValueRef = useRef(value);

  useEffect(() => {
    if (prevValueRef.current === value) return;
    prevValueRef.current = value;
    const parsed = draft === '' || draft === '.' ? NaN : Number(draft);
    if (parsed !== value) setDraft(String(value));
  }, [value, draft]);

  return (
    <input
      id={id}
      aria-invalid={ariaInvalid}
      aria-describedby={ariaDescribedBy}
      required={required}
      type="text"
      inputMode="decimal"
      value={draft}
      onChange={(e) => {
        const raw = e.target.value;
        if (!DECIMAL_PATTERN.test(raw)) return;
        setDraft(raw);
        if (raw === '' || raw.endsWith('.')) return;
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0 && (max === undefined || n <= max)) {
          onChange(n);
        }
      }}
      onBlur={() => {
        if (draft === '' || draft === '.') {
          setDraft(String(value));
          return;
        }
        const n = Number(draft);
        if (Number.isFinite(n) && n >= 0 && (max === undefined || n <= max)) {
          setDraft(String(n));
          onChange(n);
        } else {
          setDraft(String(value));
        }
      }}
      className="control num"
    />
  );
}

function toCamelKey(label: string): string {
  return label
    .trim()
    .replace(/[^a-zA-Z0-9]+(.)/g, (_, c: string) => c.toUpperCase())
    .replace(/^[A-Z]/, (c) => c.toLowerCase())
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 30);
}

export function ConfigEditor({ shop, mode }: { shop: ShopResponse; mode: 'fields' | 'billing' }) {
  const [config, setConfig] = useState<ShopConfig>(() => structuredClone(shop.configJson));
  const [newCategory, setNewCategory] = useState('');
  const [newAttrLabel, setNewAttrLabel] = useState('');
  const [newAttrKey, setNewAttrKey] = useState('');
  const [newAttrType, setNewAttrType] = useState<AttributeType>('TEXT');
  const [newAttrOptions, setNewAttrOptions] = useState('');
  const [newAttrRequired, setNewAttrRequired] = useState(false);
  const [busy, setBusy] = useState(false);

  const addCategory = () => {
    const trimmed = newCategory.trim();
    if (!trimmed) return;
    if (config.categories.length >= 50) {
      toast.error('At most 50 categories allowed.');
      return;
    }
    if (config.categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      toast.info('Category already exists.');
      return;
    }
    setConfig((prev) => ({ ...prev, categories: [...prev.categories, trimmed] }));
    setNewCategory('');
  };

  const removeCategory = (cat: string) => {
    setConfig((prev) => ({ ...prev, categories: prev.categories.filter((c) => c !== cat) }));
  };

  const addAttribute = () => {
    if (config.productAttributes.length >= 15) {
      toast.error('At most 15 custom fields allowed.');
      return;
    }
    const label = newAttrLabel.trim();
    const key = (newAttrKey.trim() || toCamelKey(label)).trim();
    if (!label) {
      toast.error('Enter a field label.');
      return;
    }
    if (!/^[a-z][a-zA-Z0-9]{0,29}$/.test(key)) {
      toast.error('Key must be camelCase (letters and digits, starting lowercase, max 30 chars).');
      return;
    }
    if (config.productAttributes.some((a) => a.key === key)) {
      toast.error(`Field key "${key}" already exists.`);
      return;
    }
    const options = newAttrType === 'SELECT'
      ? newAttrOptions.split(',').map((s) => s.trim()).filter(Boolean)
      : null;
    if (newAttrType === 'SELECT' && (!options || options.length === 0)) {
      toast.error('Enter comma-separated options for a Select field.');
      return;
    }

    const def: AttributeDefinition = {
      key,
      label,
      type: newAttrType,
      required: newAttrRequired,
      options,
    };
    setConfig((prev) => ({ ...prev, productAttributes: [...prev.productAttributes, def] }));
    setNewAttrLabel('');
    setNewAttrKey('');
    setNewAttrType('TEXT');
    setNewAttrOptions('');
    setNewAttrRequired(false);
  };

  const removeAttribute = (key: string) => {
    setConfig((prev) => ({
      ...prev,
      productAttributes: prev.productAttributes.filter((a) => a.key !== key),
    }));
  };

  const handleSave = async () => {
    if (shop.isDemo) return;
    setBusy(true);
    try {
      const updated = await shopApi.updateConfig(config);
      updateShop(updated);
      toast.success('Settings saved');
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel space-y-6 p-4 sm:p-6">
      {mode === 'fields' ? (
        <>
          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink">Features</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {([
                ['trackExpiry', 'Track expiry dates'],
                ['trackSizeColor', 'Track size and colour variants'],
                ['trackWarranty', 'Track warranty months'],
                ['trackSerialNumbers', 'Track serial / IMEI numbers'],
                ['allowFractionalQty', 'Allow fractional quantities (kg, ltr, mtr)'],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex min-h-11 items-center gap-3 rounded-control border border-border px-3">
                  <input
                    type="checkbox"
                    checked={config.features[key]}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        features: { ...prev.features, [key]: e.target.checked },
                      }))
                    }
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="space-y-3 border-t border-border pt-4">
            <h2 className="text-lg font-semibold text-ink">Product fields ({config.productAttributes.length}/15)</h2>
            <div className="space-y-2">
              {config.productAttributes.map((attr) => (
                <div key={attr.key} className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border p-3">
                  <div>
                    <p className="font-semibold text-ink">
                      {attr.label}{' '}
                      <span className="font-mono text-sm font-normal text-muted-ink">({attr.key})</span>
                    </p>
                    <p className="text-sm text-muted-ink">
                      {attr.type}
                      {attr.required ? ' · Required' : ' · Optional'}
                      {attr.options?.length ? ` · ${attr.options.join(', ')}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${attr.label}`}
                    onClick={() => removeAttribute(attr.key)}
                    className="flex size-11 items-center justify-center rounded-control text-danger hover:bg-expired-soft"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-3 rounded-control bg-canvas p-3">
              <p className="text-sm font-semibold text-ink">Add custom field</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Label">
                  {(a) => (
                    <input
                      {...a}
                      value={newAttrLabel}
                      onChange={(e) => {
                        setNewAttrLabel(e.target.value);
                        if (!newAttrKey) setNewAttrKey(toCamelKey(e.target.value));
                      }}
                      className="control"
                    />
                  )}
                </Field>
                <Field label="Key (camelCase)">
                  {(a) => (
                    <input
                      {...a}
                      value={newAttrKey}
                      onChange={(e) => setNewAttrKey(e.target.value)}
                      className="control font-mono"
                    />
                  )}
                </Field>
                <Field label="Type">
                  {(a) => (
                    <select
                      {...a}
                      value={newAttrType}
                      onChange={(e) => setNewAttrType(e.target.value as AttributeType)}
                      className="control"
                    >
                      {ATTR_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  )}
                </Field>
                <label className="flex min-h-11 items-center gap-2 self-end">
                  <input
                    type="checkbox"
                    checked={newAttrRequired}
                    onChange={(e) => setNewAttrRequired(e.target.checked)}
                  />
                  <span>Required field</span>
                </label>
              </div>
              {newAttrType === 'SELECT' && (
                <Field label="Options (comma-separated)">
                  {(a) => (
                    <input
                      {...a}
                      value={newAttrOptions}
                      onChange={(e) => setNewAttrOptions(e.target.value)}
                      placeholder="Small, Medium, Large"
                      className="control"
                    />
                  )}
                </Field>
              )}
              <Button icon={<Plus className="size-4" aria-hidden="true" />} onClick={addAttribute}>
                Add field
              </Button>
            </div>
          </section>

          <section className="space-y-3 border-t border-border pt-4">
            <h2 className="text-lg font-semibold text-ink">Categories ({config.categories.length}/50)</h2>
            <div className="flex flex-wrap gap-2">
              {config.categories.map((cat) => (
                <span key={cat} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border-strong bg-surface pl-3 pr-1 text-sm font-medium">
                  <span>{cat}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${cat}`}
                    onClick={() => removeCategory(cat)}
                    className="flex size-9 items-center justify-center rounded-full text-muted-ink hover:text-danger"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                aria-label="New category"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addCategory()}
                placeholder="Add category…"
                className="control max-w-xs"
              />
              <Button onClick={addCategory}>Add</Button>
            </div>
          </section>
        </>
      ) : (
        <>
          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-ink">Product defaults</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Default unit">
                {(a) => (
                  <select
                    {...a}
                    value={config.defaults.unit}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, defaults: { ...prev.defaults, unit: e.target.value as Unit } }))
                    }
                    className="control"
                  >
                    {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                )}
              </Field>
              <Field label="Default tax rate (%)">
                {(a) => (
                  <DecimalInput
                    {...a}
                    value={config.defaults.taxRate}
                    max={100}
                    onChange={(n) =>
                      setConfig((prev) => ({ ...prev, defaults: { ...prev.defaults, taxRate: n } }))
                    }
                  />
                )}
              </Field>
              <Field label="Default low-stock threshold">
                {(a) => (
                  <DecimalInput
                    {...a}
                    value={config.defaults.lowStockThreshold}
                    onChange={(n) =>
                      setConfig((prev) => ({ ...prev, defaults: { ...prev.defaults, lowStockThreshold: n } }))
                    }
                  />
                )}
              </Field>
              <label className="flex min-h-11 items-center gap-3 self-end">
                <input
                  type="checkbox"
                  checked={config.defaults.taxInclusive}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, defaults: { ...prev.defaults, taxInclusive: e.target.checked } }))
                  }
                />
                <span>Prices include tax by default</span>
              </label>
            </div>
          </section>

          <section className="space-y-4 border-t border-border pt-4">
            <h2 className="text-lg font-semibold text-ink">Billing rules</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={config.billing.roundOffToRupee}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, billing: { ...prev.billing, roundOffToRupee: e.target.checked } }))
                  }
                />
                <span>Round off bill total to nearest rupee</span>
              </label>
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={config.billing.allowCashierQuickCreate}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      billing: { ...prev.billing, allowCashierQuickCreate: e.target.checked },
                    }))
                  }
                />
                <span>Allow cashiers to quick-create unknown items</span>
              </label>
              <Field label="Max cashier discount (%)">
                {(a) => (
                  <DecimalInput
                    {...a}
                    value={config.billing.maxCashierDiscountPercent}
                    max={100}
                    onChange={(n) =>
                      setConfig((prev) => ({
                        ...prev,
                        billing: { ...prev.billing, maxCashierDiscountPercent: n },
                      }))
                    }
                  />
                )}
              </Field>
            </div>
            <Field label="Receipt footer">
              {(a) => (
                <textarea
                  {...a}
                  rows={2}
                  value={config.billing.receiptFooter ?? ''}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      billing: { ...prev.billing, receiptFooter: e.target.value || null },
                    }))
                  }
                  className="control py-2"
                />
              )}
            </Field>
          </section>
        </>
      )}

      <div className="flex justify-end border-t border-border pt-4">
        <Button
          variant="primary"
          loading={busy}
          disabledReason={shop.isDemo ? DEMO_REASON : undefined}
          onClick={() => void handleSave()}
        >
          Save
        </Button>
      </div>
    </div>
  );
}
