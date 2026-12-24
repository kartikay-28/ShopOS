import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

type ToastKind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  action?: { label: string; run: () => void };
}

const MAX_TOASTS = 3;
const AUTO_DISMISS_MS = 3_000;
let nextId = 1;

const toastStore = createStore<{ items: ToastItem[]; liveText: string }>(() => ({
  items: [],
  liveText: '',
}));

function push(kind: ToastKind, message: string, action?: { label: string; run: () => void }): void {
  const id = nextId++;
  toastStore.setState((s) => ({
    items: [...s.items.slice(-(MAX_TOASTS - 1)), { id, kind, message, action }],
    liveText: message,
  }));
  if (kind !== 'error') {
    setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
  }
}

function dismiss(id: number): void {
  toastStore.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }));
}

export const toast = {
  success: (message: string) => push('success', message),
  error: (message: string, action?: { label: string; run: () => void }) => push('error', message, action),
  info: (message: string) => push('info', message),
};

const STYLE: Record<ToastKind, string> = {
  success: 'bg-paid-soft text-paid border-paid',
  error: 'bg-expired-soft text-expired border-expired',
  info: 'bg-surface text-ink border-border-strong',
};

function ToastIcon({ kind }: { kind: ToastKind }) {
  if (kind === 'success') return <CircleCheck className="size-5 shrink-0" aria-hidden="true" />;
  if (kind === 'error') return <CircleAlert className="size-5 shrink-0" aria-hidden="true" />;
  return <Info className="size-5 shrink-0" aria-hidden="true" />;
}

export function Toaster() {
  const items = useStore(toastStore, (s) => s.items);
  const liveText = useStore(toastStore, (s) => s.liveText);

  return createPortal(
    <>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveText}
      </div>
      <div
        className="pointer-events-none fixed inset-x-0 top-3 z-(--z-toast) flex flex-col items-center gap-2 px-3 lg:inset-x-auto lg:top-auto lg:right-4 lg:bottom-4 lg:items-end"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.kind === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-panel border-2 p-3 shadow-dialog ${STYLE[item.kind]}`}
          >
            <ToastIcon kind={item.kind} />
            <p className="flex-1 text-sm font-semibold">{item.message}</p>
            {item.action && (
              <button
                type="button"
                className="rounded-control border border-current bg-surface px-3 text-sm font-semibold text-ink"
                onClick={() => {
                  item.action?.run();
                  dismiss(item.id);
                }}
              >
                {item.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss notification"
              className="flex size-11 shrink-0 items-center justify-center rounded-control"
              onClick={() => dismiss(item.id)}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </>,
    document.body,
  );
}
