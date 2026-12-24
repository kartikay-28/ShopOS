import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

export interface QtyInputProps {
  value: number | null;
  onCommit: (v: number | null) => void;
  onDraft?: (v: number | null) => void;
  allowFraction: boolean;
  id?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  'aria-label'?: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
  placeholder?: string;
}

const FRAC_PATTERN = /^\d{0,9}(\.\d{0,3})?$/;
const INT_PATTERN = /^\d{0,9}$/;

function formatQtyValue(v: number | null): string {
  return v === null || !Number.isFinite(v) ? '' : String(v);
}

function parseQty(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '.') return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function QtyInput({
  value,
  onCommit,
  onDraft,
  allowFraction,
  id,
  disabled,
  autoFocus,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
  placeholder,
}: QtyInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(() => formatQtyValue(value));

  useEffect(() => {
    if (document.activeElement === inputRef.current) return;
    setDraft(formatQtyValue(value));
  }, [value]);

  const commitFromDom = () => {
    const raw = inputRef.current?.value ?? '';
    const parsed = parseQty(raw);
    setDraft(formatQtyValue(parsed));
    onCommit(parsed);
  };

  const pattern = allowFraction ? FRAC_PATTERN : INT_PATTERN;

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
      setDraft(formatQtyValue(value));
      onDraft?.(value);
    }
  };

  return (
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
        if (!pattern.test(next)) return;
        setDraft(next);
        onDraft?.(parseQty(next));
      }}
      onBlur={commitFromDom}
      onKeyDown={handleKeyDown}
      onWheel={(e) => e.currentTarget.blur()}
      className="control num text-right"
    />
  );
}
