import { useEffect, useRef, useState } from 'react';

/**
 * Shared public-only playback hook for living storyboard chapters and deck cards.
 * - Default DOM renders the finished state (safe without JS, IntersectionObserver, or WAAPI).
 * - Increments `playId` every time the element enters >= threshold visibility, and resets
 *   when it fully leaves so scrolling away and returning replays cleanly.
 */
export function useChapterPlayback(threshold = 0.35) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  const [playId, setPlayId] = useState(0);
  const armedRef = useRef(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const obs = new IntersectionObserver(
      (entries) => {
        const e = entries[0];
        if (!e) return;
        if (e.isIntersecting && e.intersectionRatio >= threshold) {
          setInView(true);
          if (armedRef.current) {
            armedRef.current = false;
            setPlayId((n) => n + 1);
          }
        } else if (!e.isIntersecting) {
          setInView(false);
          armedRef.current = true;
        }
      },
      { threshold: [0, threshold] },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [threshold]);

  return { ref, inView, playId };
}

/** Safe Web Animations API helper — cancels cleanly on unmount/re-play, no-op in jsdom. */
export function runWaapi(
  el: Element | null | undefined,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
  bag: Animation[],
): Animation | null {
  if (!el || typeof (el as HTMLElement).animate !== 'function') return null;
  const anim = (el as HTMLElement).animate(keyframes, { fill: 'forwards', ...options });
  bag.push(anim);
  return anim;
}
