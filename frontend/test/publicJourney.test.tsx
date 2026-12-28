import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublicLayout } from '@/app/PublicLayout';
import { AuthActionButton } from '@/features/session/components/AuthActionButton';
import { usePublicStage } from '@/features/session/components/PublicStageContext';
import { LandingPage } from '@/features/session/LandingPage';
import {
  computeDayEndCounters,
  computeShutterClosed,
  computeStockValues,
  easeTowards,
  rangeProgress,
  RECEIPT_SAMPLE,
  smoothstep01,
} from '@/features/session/shopDayJourney';

afterEach(() => {
  cleanup();
});

describe('shopDayJourney pure progress math', () => {
  it('clamps rangeProgress and smoothstep01 cleanly and is reversible', () => {
    expect(rangeProgress(-50, 0, 100)).toBe(0);
    expect(rangeProgress(50, 0, 100)).toBe(0.5);
    expect(rangeProgress(150, 0, 100)).toBe(1);
    expect(rangeProgress(50, 100, 100)).toBe(0);
    expect(rangeProgress(100, 100, 100)).toBe(1);

    expect(smoothstep01(-0.5)).toBe(0);
    expect(smoothstep01(0.5)).toBe(0.5);
    expect(smoothstep01(1.5)).toBe(1);

    // Same input produces identical eased values regardless of travel direction
    const a = easeTowards(0, 100, 90, 90);
    const b = easeTowards(200, 100, 90, 90);
    expect(a).toBeCloseTo(100 * (1 - Math.exp(-1)), 4);
    expect(b).toBeCloseTo(100 + 100 * Math.exp(-1), 4);
    expect(easeTowards(99.7, 100, 16, 90)).toBe(100);
  });

  it('keeps baseline hero shutter open, closes smoothly during dolly, opens in Ch1, half-closes in Ch4', () => {
    expect(computeShutterClosed(0, 0, 0)).toBe(0);
    expect(computeShutterClosed(0.002, 0, 0)).toBe(0);
    const midDolly = computeShutterClosed(0.031, 0, 0);
    expect(midDolly).toBeGreaterThan(0.3);
    expect(midDolly).toBeLessThan(0.7);
    expect(computeShutterClosed(0.1, 0, 0)).toBe(1);
    expect(computeShutterClosed(0.25, 0.7, 0)).toBe(0);
    expect(computeShutterClosed(0.95, 1, 1)).toBeCloseTo(0.52, 4);
  });

  it('drives exact stock counts from p=0 (40, 30) to p=1 (64, 28)', () => {
    expect(computeStockValues(0)).toEqual({ atta: 40, dal: 30 });
    expect(computeStockValues(1)).toEqual({ atta: 64, dal: 28 });

    const forward = computeStockValues(0.55);
    const rewound = computeStockValues(0.55);
    expect(forward).toEqual(rewound);
    expect(forward.atta).toBeGreaterThan(40);
    expect(forward.atta).toBeLessThanOrEqual(64);
  });

  it('drives day-end counters from 0 to settled sample values', () => {
    expect(computeDayEndCounters(0)).toEqual({ sales: 0, bills: 0, grossProfit: 0 });
    expect(computeDayEndCounters(1)).toEqual({ sales: 12480, bills: 38, grossProfit: 1940 });
  });

  it('keeps RECEIPT_SAMPLE arithmetic exact', () => {
    expect(RECEIPT_SAMPLE.attaLine + RECEIPT_SAMPLE.dalLine).toBeCloseTo(RECEIPT_SAMPLE.total, 2);
    expect(RECEIPT_SAMPLE.taxable + RECEIPT_SAMPLE.cgst + RECEIPT_SAMPLE.sgst).toBeCloseTo(
      RECEIPT_SAMPLE.total,
      2,
    );
    expect(RECEIPT_SAMPLE.total).toBe(695);
    expect(RECEIPT_SAMPLE.udhaarBalance).toBe(165);
  });
});

describe('AuthActionButton states', () => {
  it('renders idle, pending (aria-busy + disabled), slow, success, and error recovery', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <AuthActionButton
        state="idle"
        idleLabel="Sign in"
        pendingLabel="Checking your details…"
        slowLabel="Still checking…"
        successLabel="Opening your counter…"
        errorLabel="Try again"
        onClick={onClick}
      />,
    );

    const btn = screen.getByRole('button', { name: 'Sign in' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    expect(btn.getAttribute('aria-busy')).toBeNull();
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <AuthActionButton
        state="pending"
        idleLabel="Sign in"
        pendingLabel="Checking your details…"
        slowLabel="Still checking…"
        successLabel="Opening your counter…"
        errorLabel="Try again"
        onClick={onClick}
      />,
    );
    const pendingBtn = screen.getByRole('button', { name: 'Checking your details…' }) as HTMLButtonElement;
    expect(pendingBtn.disabled).toBe(true);
    expect(pendingBtn.getAttribute('aria-busy')).toBe('true');

    rerender(
      <AuthActionButton
        state="slow"
        idleLabel="Sign in"
        pendingLabel="Checking your details…"
        slowLabel="Still checking…"
        successLabel="Opening your counter…"
        errorLabel="Try again"
        onClick={onClick}
      />,
    );
    expect((screen.getByRole('button', { name: 'Still checking…' }) as HTMLButtonElement).disabled).toBe(true);

    rerender(
      <AuthActionButton
        state="success"
        idleLabel="Sign in"
        pendingLabel="Checking your details…"
        slowLabel="Still checking…"
        successLabel="Opening your counter…"
        errorLabel="Try again"
        onClick={onClick}
      />,
    );
    expect(screen.getByRole('button', { name: 'Opening your counter…' })).toBeTruthy();

    rerender(
      <AuthActionButton
        state="error"
        idleLabel="Sign in"
        pendingLabel="Checking your details…"
        slowLabel="Still checking…"
        successLabel="Opening your counter…"
        errorLabel="Try again"
        onClick={onClick}
      />,
    );
    const errBtn = screen.getByRole('button', { name: 'Try again' }) as HTMLButtonElement;
    expect(errBtn.disabled).toBe(false);
    expect(errBtn.getAttribute('aria-busy')).toBeNull();
    fireEvent.click(errBtn);
    expect(onClick).toHaveBeenCalledTimes(2);
  });
});

describe('PublicLayout auth reset & jsdom settled fallback', () => {
  it('calls resetAuthPresentation synchronously when leaving /register to /', () => {
    const resetSpy = vi.fn();

    function FakeRegister() {
      const stage = usePublicStage();
      const navigate = useNavigate();
      useEffect(() => {
        if (!stage) return;
        stage.stageHandleRef.current = {
          resetAuthPresentation: resetSpy,
          waveKeeper: vi.fn(),
          setStateCodeBadge: vi.fn(),
          setAuthPending: vi.fn(),
          setLoginFocusGlow: vi.fn(),
        };
      }, [stage]);
      return (
        <button type="button" onClick={() => navigate('/')}>
          Go home
        </button>
      );
    }

    render(
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/register" element={<FakeRegister />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go home' }));
    expect(resetSpy).toHaveBeenCalledTimes(1);
  });

  it('renders final settled chapter numbers in jsdom fallback without WebGL', () => {
    const { container } = render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );

    expect(container.querySelector('[data-atta-val="true"]')?.textContent).toBe('64');
    expect(container.querySelector('[data-dal-val="true"]')?.textContent).toBe('28');
    expect(screen.getAllByText('₹695.00').length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('[data-sales-val="true"]')?.textContent).toBe('₹12,480');
    expect(container.querySelector('[data-bills-val="true"]')?.textContent).toBe('38');
    expect(container.querySelector('[data-profit-val="true"]')?.textContent).toBe('₹1,940');
  });
});
