import { useEffect } from 'react';
import { normalizeBarcode } from '@/lib/barcode';
import { dispatchScan } from './scanRouter';

export const MAX_KEY_GAP_MS = 50;
export const MIN_BURST_LENGTH = 4;
const NON_TEXT_INPUTS = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'file', 'color', 'image']);
const MODIFIERS = new Set(['Shift', 'CapsLock', 'NumLock']);

export function isTextEntry(el: EventTarget | null): el is HTMLElement {
  if (el instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(el.type);
  return el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
    || (el instanceof HTMLElement && el.isContentEditable);
}

/** Writes through the native setter so React's onChange sees the restored value. */
function restore(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export function attachBurstDetector(target: Window, onScan: (code: string) => void): () => void {
  let buffer = '';
  let last = 0;
  let field: HTMLInputElement | HTMLTextAreaElement | null = null;
  let before = '';
  const reset = () => { buffer = ''; field = null; };

  const onKeyDown = (e: KeyboardEvent) => {
    if (MODIFIERS.has(e.key)) return;               // scanners press Shift for capitals
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing) return reset();

    const el = e.target;
    if (isTextEntry(el) && !el.hasAttribute('data-scan-capture')) return reset();

    const gap = e.timeStamp - last;
    last = e.timeStamp;

    if (e.key === 'Enter') {
      if (buffer.length >= MIN_BURST_LENGTH && gap < MAX_KEY_GAP_MS) {
        e.preventDefault();                          // no button press, no form submit
        e.stopImmediatePropagation();                // field onKeyDown handlers never see it
        if (field) restore(field, before);
        const code = normalizeBarcode(buffer);
        reset();
        onScan(code ?? '');                          // '' = unreadable: handler plays the error tone
      } else {
        reset();
      }
      return;
    }
    if (e.key.length !== 1) return reset();
    if (buffer === '' || gap >= MAX_KEY_GAP_MS) {
      buffer = '';
      field = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
      before = field?.value ?? '';                   // keydown fires before the value changes
    }
    buffer += e.key;
  };

  target.addEventListener('keydown', onKeyDown, true);
  return () => target.removeEventListener('keydown', onKeyDown, true);
}

/** Mount exactly once, in the authenticated layout. */
export function useHardwareBarcodeScanner(enabled = true): void {
  useEffect(
    () => (enabled ? attachBurstDetector(window, (code) => dispatchScan(code, 'hid')) : undefined),
    [enabled],
  );
}
