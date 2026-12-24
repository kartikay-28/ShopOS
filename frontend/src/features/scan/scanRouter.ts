import { useEffect, useRef } from 'react';

export type ScanSource = 'hid' | 'camera';
export type ScanHandler = (code: string, source: ScanSource) => void;

const stack: { current: ScanHandler }[] = [];

export function pushScanHandler(ref: { current: ScanHandler }): () => void {
  stack.push(ref);
  return () => {
    const i = stack.lastIndexOf(ref);
    if (i >= 0) stack.splice(i, 1);
  };
}

export const dispatchScan = (code: string, source: ScanSource): void => stack.at(-1)?.current(code, source);

/** The most recently mounted enabled handler wins, so an open dialog shields the page behind it. */
export function useScanHandler(handler: ScanHandler, enabled = true): void {
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; });
  useEffect(() => (enabled ? pushScanHandler(ref) : undefined), [enabled]);
}
