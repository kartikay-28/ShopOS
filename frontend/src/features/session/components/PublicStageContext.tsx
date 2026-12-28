import { createContext, useContext } from 'react';
import type { HeroShopType } from '../HeroStage3D';

export interface StageHandle {
  resetAuthPresentation: () => void;
  waveKeeper: (reason: 'name' | 'blur') => void;
  setStateCodeBadge: (code: string) => void;
  setAuthPending: (pending: boolean) => void;
  setLoginFocusGlow: (active: boolean) => void;
}

export interface PublicStageContextValue {
  registerShopName: string;
  setRegisterShopName: (name: string) => void;
  triggerSignPulse: () => void;
  signPulseHandlerRef: React.MutableRefObject<(() => void) | null>;
  stageHandleRef: React.MutableRefObject<StageHandle | null>;
  hoveredShop: HeroShopType | null;
  setHoveredShop: (shop: HeroShopType | null) => void;
  loadingDemo: HeroShopType | null;
  setLoadingDemo: (shop: HeroShopType | null) => void;
  slowWake: boolean;
  setSlowWake: (slow: boolean) => void;
  demoError: Partial<Record<HeroShopType, string>>;
  triggerDemo: (shopType: HeroShopType) => Promise<void>;
  preloadPos: () => void;
  preloadLogin: () => void;
  preloadRegister: () => void;
  copyColumnRef: React.MutableRefObject<HTMLElement | null>;
  heroContainerRef: React.MutableRefObject<HTMLElement | null>;
  heroBoundsRef: React.MutableRefObject<HTMLElement | null>;
  journeyTrackRef: React.MutableRefObject<HTMLElement | null>;
  chapterRefs: React.MutableRefObject<(HTMLElement | null)[]>;
  deckRef: React.MutableRefObject<HTMLElement | null>;
  footerRef: React.MutableRefObject<HTMLElement | null>;
  motionPaused: boolean;
  setMotionPaused: (paused: boolean) => void;
}

export const PublicStageContext = createContext<PublicStageContextValue | null>(null);

export function usePublicStage(): PublicStageContextValue | null {
  return useContext(PublicStageContext);
}
