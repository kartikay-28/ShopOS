import { useEffect, useRef } from 'react';
import { isTextEntry, MAX_KEY_GAP_MS } from './useHardwareBarcodeScanner';

export const SINGLE_KEY_DELAY_MS = 60;
const DELAYED = new Set(['/', '+', '-']);

function blockedByField(el: EventTarget | null): boolean {
  if (!isTextEntry(el)) return false;
  // The POS search box keeps shortcuts alive while it is empty.
  return !(el instanceof HTMLInputElement && el.dataset.shortcuts === 'when-empty' && el.value === '');
}

/** `combo` is a KeyboardEvent.key, optionally prefixed "Ctrl+" (Cmd counts as Ctrl). */
export function useShortcut(combo: string, action: () => void, enabled = true): void {
  const ref = useRef(action);
  useEffect(() => { ref.current = action; });

  useEffect(() => {
    if (!enabled) return undefined;
    const ctrl = combo.startsWith('Ctrl+');
    const key = ctrl ? combo.slice(5) : combo;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let armedAt = 0;
    let previous = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      const gap = e.timeStamp - previous;
      previous = e.timeStamp;
      if (timer !== undefined && e.timeStamp - armedAt < MAX_KEY_GAP_MS) {
        clearTimeout(timer);                       // part of a scanner burst
        timer = undefined;
      }
      if (e.key !== key || ctrl !== (e.ctrlKey || e.metaKey) || e.altKey) return;
      const delayed = !ctrl && DELAYED.has(key);
      if (delayed && blockedByField(e.target)) return;
      // Plain Enter and Delete belong to fields, buttons and links when one has focus.
      if (!ctrl && (key === 'Enter' || key === 'Delete') && e.target instanceof HTMLElement
          && e.target.closest('input,textarea,select,button,a,[contenteditable]')) return;
      e.preventDefault();
      if (!delayed) return ref.current();
      if (gap < MAX_KEY_GAP_MS) return;             // mid-burst, e.g. the "-" in SHP-000001
      armedAt = e.timeStamp;
      timer = setTimeout(() => { timer = undefined; ref.current(); }, SINGLE_KEY_DELAY_MS);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [combo, enabled]);
}
