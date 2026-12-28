/**
 * Event-driven rAF pop-up controller writing inline transform/opacity directly via refs.
 * Triggered strictly by shopper state-machine "arrive" and "paid" events (never a blind timer
 * that shows chips at 00:00 with nobody at the counter). Zero React state per frame.
 */
export type StoreId = 'kirana' | 'apparel' | 'electronics';
export type EventKind = 'arrive' | 'paid';
export interface Anchor { x: number; y: number }
export interface Bounds { left: number; top: number; right: number }
export interface PopupItem { id: string; store: StoreId; kind: EventKind; el: HTMLElement }

export interface EventPopupOptions {
  anchorFor: (store: StoreId) => Anchor | null;
  bounds: () => Bounds;
  isSuppressed?: (store: StoreId) => boolean;
}

const ENTER_MS = 380;
const HOLD_MS = 2100;
const EXIT_MS = 420;
const LIFE_MS = ENTER_MS + HOLD_MS + EXIT_MS;

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInCubic = (t: number) => t * t * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

interface LivePopup {
  item: PopupItem;
  start: number;
}

export function createPopupDirector(items: PopupItem[], opts: EventPopupOptions) {
  let active: LivePopup | null = null;
  let lastPaidFlip = 0;

  const hideEl = (el: HTMLElement) => {
    el.style.opacity = '0';
    el.style.transform = 'translate3d(-9999px, -9999px, 0)';
  };

  items.forEach((p) => hideEl(p.el));

  return {
    /** Called strictly when a shopper actually arrives at or pays at a store counter. */
    emit(store: StoreId, kind: EventKind, now: number): void {
      if (opts.isSuppressed?.(store)) return;
      const candidates = items.filter((p) => p.store === store && p.kind === kind);
      if (candidates.length === 0) return;

      // For Volt electronics paid event, alternate IMEI saved / GST report ready nicely
      const pick = candidates[lastPaidFlip % candidates.length]!;
      if (candidates.length > 1) lastPaidFlip++;

      if (active && active.item.el !== pick.el) {
        hideEl(active.item.el);
      }
      active = { item: pick, start: now };
    },

    frame(now: number, enabled: boolean): void {
      if (!enabled) {
        if (active) {
          hideEl(active.item.el);
          active = null;
        }
        return;
      }
      if (!active) return;

      if (opts.isSuppressed?.(active.item.store)) {
        hideEl(active.item.el);
        return;
      }

      const localT = now - active.start;
      if (localT >= LIFE_MS) {
        hideEl(active.item.el);
        active = null;
        return;
      }

      const anchor = opts.anchorFor(active.item.store);
      if (!anchor) {
        hideEl(active.item.el);
        return;
      }

      const w = Math.min(active.item.el.offsetWidth || 200, Math.max(120, window.innerWidth - 32));
      const h = active.item.el.offsetHeight || 34;
      const b = opts.bounds();
      const x = clamp(anchor.x - w / 2, b.left, b.right - w);
      const baseY = Math.max(b.top + 14, anchor.y - h - 14);

      let opacity = 1;
      let dy = 0;

      if (localT < ENTER_MS) {
        const k = easeOutCubic(clamp(localT / ENTER_MS, 0, 1));
        opacity = k;
        dy = 20 * (1 - k);
      } else if (localT < ENTER_MS + HOLD_MS) {
        opacity = 1;
        dy = 0;
      } else {
        const k = easeInCubic(clamp((localT - ENTER_MS - HOLD_MS) / EXIT_MS, 0, 1));
        opacity = 1 - k;
        dy = -12 * k;
      }

      active.item.el.style.opacity = opacity.toFixed(3);
      active.item.el.style.transform = `translate3d(${x.toFixed(1)}px, ${(baseY + dy).toFixed(1)}px, 0)`;
    },

    reset(): void {
      items.forEach((p) => hideEl(p.el));
      active = null;
    },
  };
}
