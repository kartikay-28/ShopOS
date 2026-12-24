import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useScanHandler, type ScanHandler } from '@/features/scan/scanRouter';

export interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Scans while this dialog is on top. Default: swallow them. */
  onScan?: ScanHandler;
  /** false while a write is in flight or its outcome is unknown. */
  dismissible?: boolean;
  size?: 'sm' | 'md' | 'lg';
  initialFocusRef?: RefObject<HTMLElement | null>;
}

const layers: HTMLElement[] = [];
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),'
  + 'textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function syncInert(): void {
  const root = document.getElementById('root');
  if (root) root.inert = layers.length > 0;
  layers.forEach((el, i) => { el.inert = i !== layers.length - 1; });
}

/** Registers a body-level layer: background becomes inert, focus returns on close. */
export function useModalLayer(ref: RefObject<HTMLElement | null>, open: boolean): void {
  useEffect(() => {
    const layer = ref.current;
    if (!open || !layer) return undefined;
    const opener = document.activeElement as HTMLElement | null;
    layers.push(layer);
    syncInert();
    return () => {
      const idx = layers.indexOf(layer);
      if (idx >= 0) layers.splice(idx, 1);
      syncInert();
      opener?.focus();
    };
  }, [ref, open]);
}

export function ScannerPortal({ open, children }: { open: boolean; children: ReactNode }) {
  const layer = useRef<HTMLDivElement>(null);
  useModalLayer(layer, open);
  if (!open) return null;
  return createPortal(<div ref={layer}>{children}</div>, document.body);
}

const ignoreScan: ScanHandler = () => {};
const WIDTH = { sm: 'lg:max-w-sm', md: 'lg:max-w-lg', lg: 'lg:max-w-3xl' } as const;

export function Dialog({
  open, title, onClose, children, footer, onScan = ignoreScan,
  dismissible = true, size = 'md', initialFocusRef,
}: DialogProps) {
  const layer = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useScanHandler(onScan, open);
  useModalLayer(layer, open);

  useEffect(() => {
    if (!open || !layer.current) return;
    const target = initialFocusRef?.current
      ?? layer.current.querySelector<HTMLElement>('[data-autofocus]')
      ?? layer.current.querySelector<HTMLElement>(FOCUSABLE);
    target?.focus();
  }, [open, initialFocusRef]);

  if (!open) return null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (dismissible) onClose();
      return;
    }
    if (e.key !== 'Tab' || !layer.current) return;
    const items = [...layer.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items.at(-1);
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  };

  return createPortal(
    <div ref={layer} onKeyDown={onKeyDown}
         className="fixed inset-0 z-(--z-dialog) flex items-end justify-center bg-ink/60 lg:items-center lg:p-6"
         onMouseDown={(e) => { if (e.target === e.currentTarget) e.preventDefault(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId}
           className={`flex max-h-[92dvh] w-full flex-col rounded-t-panel bg-surface shadow-dialog lg:rounded-panel ${WIDTH[size]}`}>
        <header className="flex items-center justify-between border-b border-border p-4">
          <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
          {dismissible && (
            <button type="button" className="size-11" aria-label="Close" onClick={onClose}>✕</button>
          )}
        </header>
        <div className="overflow-y-auto p-4">{children}</div>
        {footer && <footer className="flex flex-col-reverse gap-2 border-t border-border p-4 lg:flex-row lg:justify-end">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
