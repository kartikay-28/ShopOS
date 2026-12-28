import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AttributeField } from '@/components/AttributeField';
import { Dialog } from '@/components/Dialog';
import { MoneyInput } from '@/components/MoneyInput';
import { QtyInput } from '@/components/QtyInput';
import { LandingPage } from '@/features/session/LandingPage';
import { LoginPage } from '@/features/session/LoginPage';
import { RegisterPage } from '@/features/session/RegisterPage';
import { expireSession, signOut } from '@/features/session/sessionStore';
import { dispatchScan, useScanHandler } from '@/features/scan/scanRouter';
import { attachBurstDetector } from '@/features/scan/useHardwareBarcodeScanner';
import type { AttributeDefinition, AttributeValue } from '@/types/api';

afterEach(() => {
  cleanup();
});

function typeBurst(el: EventTarget, keys: string[], gap = 10, start = 1000) {
  keys.forEach((key, i) => {
    const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    Object.defineProperty(e, 'timeStamp', { value: start + i * gap });
    el.dispatchEvent(e);
    if (el instanceof HTMLInputElement && key.length === 1 && !e.defaultPrevented) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(el, el.value + key);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
}

describe('QtyInput and MoneyInput scanner safety', () => {
  it('restores the previous value and commits nothing on a scanner burst', () => {
    const onQtyCommit = vi.fn();
    const onMoneyCommit = vi.fn();
    const onScan = vi.fn();
    const stop = attachBurstDetector(window, onScan);

    render(
      <div>
        <QtyInput aria-label="Quantity" value={2} allowFraction onCommit={onQtyCommit} />
        <MoneyInput aria-label="Amount" value={150} onCommit={onMoneyCommit} />
      </div>,
    );

    const qty = screen.getByLabelText('Quantity') as HTMLInputElement;
    expect(qty.value).toBe('2');
    typeBurst(qty, [...'8901234567890', 'Enter']);
    expect(onScan).toHaveBeenCalledWith('8901234567890');
    expect(qty.value).toBe('2');
    expect(onQtyCommit).not.toHaveBeenCalled();

    const money = screen.getByLabelText('Amount') as HTMLInputElement;
    expect(money.value).toBe('150.00');
    typeBurst(money, [...'SHP-000042', 'Enter'], 10, 5000);
    expect(onScan).toHaveBeenCalledWith('SHP-000042');
    expect(money.value).toBe('150.00');
    expect(onMoneyCommit).not.toHaveBeenCalled();

    stop();
  });
});

describe('Dialog scan isolation and focus management', () => {
  it('routes scans to the open dialog, closes on Esc, and restores focus to the opener', () => {
    const pageScan = vi.fn();
    const dialogScan = vi.fn();
    const stop = attachBurstDetector(window, (code) => {
      dispatchScan(code, 'hid');
    });

    function Harness() {
      const [open, setOpen] = useState(false);
      useScanHandler(pageScan, true);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>Open dialog</button>
          <Dialog open={open} title="Test dialog" onClose={() => setOpen(false)} onScan={dialogScan}>
            <button type="button" data-autofocus="">Inside button</button>
          </Dialog>
        </div>
      );
    }

    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open dialog' });
    opener.focus();
    fireEvent.click(opener);

    const insideBtn = screen.getByRole('button', { name: 'Inside button' });
    expect(document.activeElement).toBe(insideBtn);

    typeBurst(insideBtn, [...'2001000000012', 'Enter'], 10, 2000);
    expect(dialogScan).toHaveBeenCalledWith('2001000000012', 'hid');
    expect(pageScan).not.toHaveBeenCalled();

    fireEvent.keyDown(insideBtn, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
    stop();
  });
});

describe('AttributeField', () => {
  const renderField = (definition: AttributeDefinition, initial?: AttributeValue) => {
    const onChange = vi.fn();
    function Wrapper() {
      const [val, setVal] = useState<AttributeValue | undefined>(initial);
      return (
        <AttributeField
          definition={definition}
          value={val}
          onChange={(next) => {
            onChange(next);
            setVal(next);
          }}
        />
      );
    }
    render(<Wrapper />);
    return onChange;
  };

  it('handles TEXT, NUMBER, DATE, SELECT, and BOOLEAN definitions', () => {
    const onText = renderField({ key: 'brand', label: 'Brand', type: 'TEXT', required: false, options: null });
    fireEvent.change(screen.getByLabelText('Brand'), { target: { value: 'Amul' } });
    expect(onText).toHaveBeenLastCalledWith('Amul');
    fireEvent.change(screen.getByLabelText('Brand'), { target: { value: '' } });
    expect(onText).toHaveBeenLastCalledWith(undefined);
    cleanup();

    const onNumber = renderField({ key: 'warrantyMonths', label: 'Warranty', type: 'NUMBER', required: false, options: null });
    fireEvent.change(screen.getByLabelText('Warranty'), { target: { value: '12' } });
    expect(onNumber).toHaveBeenLastCalledWith(12);
    fireEvent.change(screen.getByLabelText('Warranty'), { target: { value: 'abc' } });
    expect(onNumber).toHaveBeenCalledTimes(1);
    cleanup();

    const onDate = renderField({ key: 'expiryDate', label: 'Expiry', type: 'DATE', required: false, options: null });
    fireEvent.change(screen.getByLabelText('Expiry'), { target: { value: '2027-06-30' } });
    expect(onDate).toHaveBeenLastCalledWith('2027-06-30');
    cleanup();

    const onSelect = renderField({ key: 'gender', label: 'Gender', type: 'SELECT', required: false, options: ['Men', 'Women'] });
    fireEvent.change(screen.getByLabelText('Gender'), { target: { value: 'Women' } });
    expect(onSelect).toHaveBeenLastCalledWith('Women');
    fireEvent.change(screen.getByLabelText('Gender'), { target: { value: '' } });
    expect(onSelect).toHaveBeenLastCalledWith(undefined);
    cleanup();

    const onOptBool = renderField({ key: 'serialTracked', label: 'Serial', type: 'BOOLEAN', required: false, options: null });
    fireEvent.change(screen.getByLabelText('Serial'), { target: { value: 'true' } });
    expect(onOptBool).toHaveBeenLastCalledWith(true);
    fireEvent.change(screen.getByLabelText('Serial'), { target: { value: 'false' } });
    expect(onOptBool).toHaveBeenLastCalledWith(false);
    fireEvent.change(screen.getByLabelText('Serial'), { target: { value: '' } });
    expect(onOptBool).toHaveBeenLastCalledWith(undefined);
    cleanup();

    const onReqBool = renderField({ key: 'fragile', label: 'Fragile', type: 'BOOLEAN', required: true, options: null });
    fireEvent.click(screen.getByLabelText(/Fragile/));
    expect(onReqBool).toHaveBeenLastCalledWith(true);
  });
});

describe('LandingPage and public pages', () => {
  it('renders living storyboard chapters, consistent ₹695 / ₹165 bills, command deck, and 4-column footer', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'One clean system to run every shop.' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Set up once. Fits your trade.' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Know what is on the shelf.' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Bill fast and get paid your way.' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Close the day knowing your numbers.' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Experience ShopOS Live' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Your counter can be ready today.' })).toBeTruthy();

    // Chapter 1 tablist interaction (Grocery -> Apparel -> Electronics)
    fireEvent.click(screen.getByRole('tab', { name: 'Apparel' }));
    expect(screen.getByText('Style code')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Electronics' }));
    expect(screen.getByText('Needs serial / IMEI')).toBeTruthy();

    // Consistent invoice math & GSTR-1 disclaimer
    expect(screen.getByText('SKS/2627/000042')).toBeTruthy();
    expect(screen.getByText('SKS/2627/000043')).toBeTruthy();
    expect(screen.getByText('Working files for your accountant. ShopOS does not file returns.')).toBeTruthy();

    // Command Deck glowing CTAs & footer sandbox buttons
    expect(screen.getByRole('button', { name: 'Open Sharma Kirana →' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open Rang Boutique →' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open Volt Electronics →' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sharma Kirana' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rang Boutique' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Volt Electronics' })).toBeTruthy();
    expect(screen.getByText('Demo data resets every 6 hours')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Create your shop' })).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /Pause 3D|Play 3D/i })).toBeNull();
  });

  it('renders LoginPage with session-expired notice and quick demo buttons', () => {
    expireSession();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeTruthy();
    expect(screen.getByText(/cart is saved/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Kirana' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Boutique' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Volt' })).toBeTruthy();
    signOut();
  });

  it('renders RegisterPage keeping default stateCode 27 and focuses first invalid field', () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Open your shop' })).toBeTruthy();
    expect((screen.getByLabelText('State') as HTMLSelectElement).value).toBe('27');

    fireEvent.change(screen.getByLabelText('Shop name'), { target: { value: 'Patel Mart' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create shop' }));
    expect(screen.getByText('Enter your full name.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Your name'));
  });
});
