import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useStore } from 'zustand';
import { sessionStore } from '@/features/session/sessionStore';
import { CatalogStep } from './CatalogStep';
import { DetailsStep } from './DetailsStep';
import { ShopTypeStep } from './ShopTypeStep';

const STEPS = ['What kind of shop?', 'Shop details', 'Add your products'] as const;

export function OnboardingPage() {
  const session = useStore(sessionStore, (s) => s.session);
  const navigate = useNavigate();
  const [step, setStep] = useState<0 | 1 | 2>(0);

  if (!session) return <Navigate to="/login" replace />;
  if (session.shop.onboardingCompleted) return <Navigate to="/pos" replace />;

  const { shop } = session;

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="size-8 rounded-control" />
            <span className="text-lg font-bold text-ink">ShopOS setup</span>
          </div>
          <span className="num text-sm font-semibold text-muted-ink">
            Step {step + 1} of 3
          </span>
        </div>
        <div className="flex gap-2" aria-hidden="true">
          {STEPS.map((_, idx) => (
            <div
              key={idx}
              className={`h-1.5 flex-1 rounded-full ${idx <= step ? 'bg-primary' : 'bg-muted'}`}
            />
          ))}
        </div>
        <h1 className="text-2xl font-bold text-ink">{STEPS[step]}</h1>
      </header>

      <section className="panel p-4 sm:p-6">
        {step === 0 && (
          <ShopTypeStep shop={shop} onDone={() => setStep(1)} />
        )}
        {step === 1 && (
          <DetailsStep shop={shop} onBack={() => setStep(0)} onDone={() => setStep(2)} />
        )}
        {step === 2 && (
          <CatalogStep
            shop={shop}
            onBack={() => setStep(1)}
            onDone={(dest) => navigate(dest, { replace: true })}
          />
        )}
      </section>
    </div>
  );
}
