import { BrowserCodeReader, BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { useEffect, useRef, useState } from 'react';
import { normalizeBarcode } from '@/lib/barcode';
import { beepError } from './audio';
import { pushScanHandler, type ScanHandler } from './scanRouter';

const SAME_CODE_COOLDOWN_MS = 1200;
const CAMERA_KEY = 'shopos.camera.v1';
const HINTS = new Map<DecodeHintType, unknown>([[DecodeHintType.POSSIBLE_FORMATS, [
  BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.CODE_128, BarcodeFormat.QR_CODE,
]]]);

type Problem = 'insecure' | 'denied' | 'no-camera' | 'failed';
const MESSAGES: Record<Problem, string> = {
  insecure: 'The camera only works over HTTPS or on localhost.',
  denied: 'Camera permission was denied. Allow it in your browser settings, or type the code.',
  'no-camera': 'No camera was found on this device.',
  failed: 'The camera could not start. Close other apps that use it, or type the code.',
};

export interface CameraScannerProps {
  open: boolean;
  onClose: () => void;
  /** Receives a normalised code. Play beepSuccess/beepError where the outcome is known. */
  onScan: ScanHandler;
}

export function CameraBarcodeScannerModal({ open, onClose, onScan }: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState(() => localStorage.getItem(CAMERA_KEY) ?? '');
  const [manual, setManual] = useState('');

  useEffect(() => { onScanRef.current = onScan; });

  // While open, HID scans go to the same handler instead of the page behind.
  useEffect(() => (open ? pushScanHandler(onScanRef) : undefined), [open]);

  useEffect(() => {
    if (!open) return undefined;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setProblem('insecure');
      return undefined;
    }
    let cancelled = false;
    let controls: IScannerControls | undefined;
    let lastCode = '';
    let lastAt = 0;
    setProblem(null);

    const reader = new BrowserMultiFormatReader(HINTS, { delayBetweenScanAttempts: 80 });
    const video: MediaTrackConstraints = deviceId
      ? { deviceId: { exact: deviceId } }
      : { facingMode: 'environment' };

    reader
      .decodeFromConstraints({ audio: false, video }, videoRef.current!, (result) => {
        if (!result || cancelled) return;
        const code = normalizeBarcode(result.getText());
        const now = performance.now();
        const seen = code ?? result.getText();
        if (seen === lastCode && now - lastAt < SAME_CODE_COOLDOWN_MS) return;
        lastCode = seen;
        lastAt = now;
        if (code) onScanRef.current(code, 'camera');
        else beepError();
      })
      .then(async (c) => {
        if (cancelled) return c.stop();
        controls = c;
        setCameras(await BrowserCodeReader.listVideoInputDevices());
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const name = e instanceof DOMException ? e.name : '';
        if (name === 'OverconstrainedError' && deviceId) {   // remembered camera is gone
          localStorage.removeItem(CAMERA_KEY);
          setDeviceId('');
        } else {
          setProblem(name === 'NotAllowedError' ? 'denied' : name === 'NotFoundError' ? 'no-camera' : 'failed');
        }
      });

    return () => {
      cancelled = true;
      controls?.stop(); // stops every track
    };
  }, [open, deviceId]);

  if (!open) return null;

  const submitManual = () => {
    const code = normalizeBarcode(manual);
    if (!code) return beepError();
    onScanRef.current(code, 'camera');
    setManual('');
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Scan a barcode" className="scanner-overlay"
         onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      {problem ? <p role="alert">{MESSAGES[problem]}</p>
        : <video ref={videoRef} className="scanner-video" muted playsInline autoPlay />}
      {cameras.length > 1 && (
        <label>
          Camera
          <select value={deviceId} onChange={(e) => {
            localStorage.setItem(CAMERA_KEY, e.target.value);
            setDeviceId(e.target.value);
          }}>
            <option value="">Back camera (default)</option>
            {cameras.map((c, i) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Camera ${i + 1}`}</option>)}
          </select>
        </label>
      )}
      <label>
        Enter code manually
        <input value={manual} data-scan-capture onChange={(e) => setManual(e.target.value)}
               onKeyDown={(e) => e.key === 'Enter' && submitManual()} />
      </label>
      <button type="button" onClick={submitManual}>Use code</button>
      <button type="button" onClick={onClose} autoFocus>Close</button>
    </div>
  );
}
