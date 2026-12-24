import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

export interface MoneyInputProps {
  value: number | null;
  onCommit: (v: number | null) => void;
  onDraft?: (v: number | null) => void;
  max?: number;
  id?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  'aria-label'?: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
  placeholder?: string;
}

const MONEY_PATTERN = /^\d{0,10}(\.\d{0,2})?$/;

function formatMoney(v: number | null): string {
  return v === null || !Number.isFinite(v) ? '' : v.toFixed(2);
}

function parseMoney(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '.') return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function MoneyInput({
  value,
  onCommit,
  onDraft,
  max,
  id,
  disabled,
  autoFocus,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
  placeholder,
}: MoneyInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(() => formatMoney(value));

  useEffect(() => {
    if (document.activeElement === inputRef.current) return;
    setDraft(formatMoney(value));
  }, [value]);

  const commitFromDom = () => {
    const raw = inputRef.current?.value ?? '';
    const parsed = parseMoney(raw);
    const next = parsed !== null && max !== undefined && parsed > max ? max : parsed;
    setDraft(formatMoney(next));
    onCommit(next);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      commitFromDom();
      return;
    }
    if (e.key === 'Escape') {
      const formatted = formatMoney(value);
      setDraft(formatted);
      onDraft?.(value);
    }
  };

  return (
    <div className="relative flex items-center">
      <span className="pointer-events-none absolute left-3 text-muted-ink select-none" aria-hidden="true">
        ₹
      </span>
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="decimal"
        data-scan-capture=""
        disabled={disabled}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        value={draft}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const next = e.target.value;
          if (!MONEY_PATTERN.test(next)) return;
          setDraft(next);
          onDraft?.(parseMoney(next));
        }}
        onBlur={commitFromDom}
        onKeyDown={handleKeyDown}
        onWheel={(e) => e.currentTarget.blur()}
        className="control num pl-7 text-right"
      />
    </div>
  );
}
