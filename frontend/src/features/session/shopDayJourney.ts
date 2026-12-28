/**
 * Pure, reversible math for the scroll-scrubbed Shop Owner's Day journey.
 * Zero three.js or React imports so every formula is unit-testable and deterministic:
 * the same scroll progress produces the exact same values whether reached from above or below.
 */
export interface JourneyMetrics {
  /** Scroll Y where hero begins leaving into Sharma Kirana */
  trackStart: number;
  /** Scroll Y where Chapter 4 ends (just before DemoCommandDeck) */
  trackEnd: number;
  /** Chapter scroll ranges (start, end) for Morning, Stock, Counter, Close */
  chapters: readonly [ChapterRange, ChapterRange, ChapterRange, ChapterRange];
  /** Optional DemoCommandDeck and Footer ranges for awning unroll & skyline parallax */
  deckStart: number;
  deckEnd: number;
  footerStart: number;
  footerEnd: number;
}

export interface ChapterRange {
  start: number;
  end: number;
}

export interface StockReadout {
  atta: number;
  dal: number;
}

export interface DayEndReadout {
  sales: number;
  bills: number;
  grossProfit: number;
}

export interface ReceiptTotals {
  attaLine: number;
  dalLine: number;
  taxable: number;
  cgst: number;
  sgst: number;
  total: number;
  udhaarBalance: number;
}

export const RECEIPT_SAMPLE: ReceiptTotals = {
  attaLine: 530.0,
  dalLine: 165.0,
  taxable: 661.9,
  cgst: 16.55,
  sgst: 16.55,
  total: 695.0,
  udhaarBalance: 165.0,
};

export function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

export function rangeProgress(scrollY: number, start: number, end: number): number {
  if (end <= start) return scrollY >= end ? 1 : 0;
  return clamp01((scrollY - start) / (end - start));
}

export function smoothstep01(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

/** Frame-rate-independent exponential ease (~90ms tau), snapping cleanly when close. */
export function easeTowards(current: number, target: number, dtMs: number, tauMs = 90): number {
  const diff = target - current;
  if (Math.abs(diff) < 0.4) return target;
  const k = 1 - Math.exp(-Math.max(0, dtMs) / tauMs);
  return current + diff * k;
}

/** Inside each chapter: 0..0.15 enter, 0.15..0.7 play, 0.7..1.0 hold & handover. */
export function playWindow(p: number): number {
  return clamp01((p - 0.15) / 0.55);
}

export function computeStockValues(p2: number): StockReadout {
  const w = playWindow(p2);
  const attaK = clamp01((w - 0.25) / 0.65);
  const dalK = clamp01((w - 0.4) / 0.5);
  return {
    atta: Math.round(40 + 24 * attaK),
    dal: Math.round(30 - 2 * dalK),
  };
}

export function computeDayEndCounters(p4: number): DayEndReadout {
  const k = smoothstep01(playWindow(p4));
  return {
    sales: Math.round(12480 * k),
    bills: Math.round(38 * k),
    grossProfit: Math.round(1940 * k),
  };
}

/** Returns 0 (open) .. 1 (fully closed). Baseline hero (jp === 0) is open (0). */
export function computeShutterClosed(jp: number, p1: number, p4: number): number {
  if (jp <= 0.002) return 0;
  // Morning: smoothly roll down across early dolly (0.002..0.06) so it never snaps,
  // then roll UP from 1 -> 0 over Chapter 1 opening window.
  if (p1 < 0.999) {
    const closeIn = smoothstep01((jp - 0.002) / 0.058);
    const openOut = 1 - smoothstep01((p1 - 0.1) / 0.52);
    return Math.min(closeIn, openOut);
  }
  // Evening close: shutter comes halfway down (0 -> 0.52)
  if (p4 > 0) {
    return 0.52 * smoothstep01((p4 - 0.35) / 0.42);
  }
  return 0;
}

/** Returns 0 (furled) .. 1 (fully unfurled). Baseline hero (jp === 0) is unfurled (1). */
export function computeAwningUnfurl(jp: number, p1: number): number {
  if (jp <= 0.002) return 1;
  return smoothstep01(0.15 + p1 * 0.85);
}

/** Exact settled scroll position (~0.75 through a chapter) for footer/day-rail links. */
export function chapterSettledY(range: ChapterRange): number {
  return Math.round(range.start + (range.end - range.start) * 0.72);
}

/** Reversible progress value for any DOM element entering the viewport. */
export function scrollProgressForElement(rectTop: number, rectHeight: number, vh: number): number {
  return rangeProgress(vh - rectTop, 0, Math.max(120, Math.min(vh * 0.85, rectHeight + vh * 0.25)));
}

/** Safe localStorage helper for the Pause motion preference. */
const PAUSE_KEY = 'shopos:pause-motion';

export function readPausedPref(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(PAUSE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writePausedPref(paused: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PAUSE_KEY, paused ? '1' : '0');
  } catch {
    // ignore quota/private-mode errors
  }
}
