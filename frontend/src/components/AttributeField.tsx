import type { AttributeDefinition, AttributeValue } from '@/types/api';
import { Field } from './Field';

export interface AttributeFieldProps {
  definition: AttributeDefinition;
  value: AttributeValue | undefined;
  onChange: (value: AttributeValue | undefined) => void;
  error?: string;
  disabled?: boolean;
}

const NUMBER_PATTERN = /^\d*(\.\d*)?$/;

export function AttributeField({ definition, value, onChange, error, disabled }: AttributeFieldProps) {
  return (
    <Field label={definition.label} required={definition.required} error={error}>
      {(a) => {
        switch (definition.type) {
          case 'TEXT':
            return (
              <input
                {...a}
                type="text"
                maxLength={120}
                disabled={disabled}
                value={typeof value === 'string' ? value : value === undefined ? '' : String(value)}
                onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
                className="control"
              />
            );
          case 'NUMBER':
            return (
              <input
                {...a}
                type="text"
                inputMode="decimal"
                data-scan-capture=""
                disabled={disabled}
                value={value === undefined ? '' : String(value)}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (!NUMBER_PATTERN.test(raw)) return;
                  if (raw === '' || raw === '.') {
                    onChange(undefined);
                    return;
                  }
                  const n = Number(raw);
                  if (Number.isFinite(n)) onChange(n);
                }}
                className="control num text-right"
              />
            );
          case 'DATE':
            return (
              <input
                {...a}
                type="date"
                disabled={disabled}
                value={typeof value === 'string' ? value : ''}
                onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
                className="control"
              />
            );
          case 'SELECT':
            return (
              <select
                {...a}
                disabled={disabled}
                value={typeof value === 'string' ? value : ''}
                onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
                className="control"
              >
                <option value="">Not set</option>
                {(definition.options ?? []).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            );
          case 'BOOLEAN':
            if (definition.required) {
              return (
                <label className="flex min-h-11 items-center gap-3 text-base">
                  <input
                    {...a}
                    type="checkbox"
                    disabled={disabled}
                    checked={value === true}
                    onChange={(e) => onChange(e.target.checked)}
                  />
                  <span>Yes</span>
                </label>
              );
            }
            return (
              <select
                {...a}
                disabled={disabled}
                value={value === true ? 'true' : value === false ? 'false' : ''}
                onChange={(e) => {
                  if (e.target.value === '') onChange(undefined);
                  else onChange(e.target.value === 'true');
                }}
                className="control"
              >
                <option value="">Not set</option>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            );
        }
      }}
    </Field>
  );
}
