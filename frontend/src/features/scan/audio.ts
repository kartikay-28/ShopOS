let context: AudioContext | null = null;

/** Call inside the click that opens the scanner (and on the first pointerdown/keydown of the app). */
export function unlockAudio(): void {
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
  } catch {
    context = null; // sound is optional
  }
}

function tone(type: OscillatorType, hz: number, ms: number): void {
  if (!context) return;
  const osc = context.createOscillator();
  const gain = context.createGain();
  const end = context.currentTime + ms / 1000;
  osc.type = type;
  osc.frequency.value = hz;
  gain.gain.setValueAtTime(0.2, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, end);
  osc.connect(gain).connect(context.destination);
  osc.start();
  osc.stop(end);
}

export const beepSuccess = () => tone('sine', 880, 80);
export const beepError = () => tone('square', 220, 250);
