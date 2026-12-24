import JsBarcode from 'jsbarcode';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ProductResponse } from '@/types/api';

export type LabelPreset = 'A4_3X8' | 'SINGLE_50X25';
export interface LabelItem { product: ProductResponse; copies: number }

const PAGE: Record<LabelPreset, string> = {
  A4_3X8: '@page { size: A4 portrait; margin: 0; }',
  SINGLE_50X25: '@page { size: 50mm 25mm; margin: 0; }',
};

function Label({ product, shopName }: { product: ProductResponse; shopName: string }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!svg.current || !product.barcode) return;
    JsBarcode(svg.current, product.barcode, { format: 'CODE128', displayValue: false, margin: 0, width: 2, height: 60 });
    // Make the fixed-pixel SVG scale to the label box.
    const { width, height } = { width: svg.current.getAttribute('width'), height: svg.current.getAttribute('height') };
    svg.current.setAttribute('viewBox', `0 0 ${parseFloat(width ?? '0')} ${parseFloat(height ?? '0')}`);
    svg.current.setAttribute('preserveAspectRatio', 'none');
    svg.current.removeAttribute('width');
    svg.current.removeAttribute('height');
  }, [product.barcode]);

  const variant = ['size', 'color'].map((k) => product.attributesJson[k]).filter(Boolean).join(' / ');
  return (
    <div className="label">
      <div className="label-shop">{shopName}</div>
      <div className="label-name">{product.name}</div>
      <div className="label-meta">
        <span>{variant}</span>
        <strong>₹{product.sellingPrice.toFixed(2)}</strong>
      </div>
      <svg ref={svg} className="label-bars" />
      <div className="label-code">{product.barcode}</div>
    </div>
  );
}

/** Rendered into <body>; visible only in print (see labels.css). Call window.print() after mount. */
export function BarcodeLabelSheet({ items, preset, shopName }: {
  items: LabelItem[]; preset: LabelPreset; shopName: string;
}) {
  const labels = items
    .filter((i) => i.product.barcode)
    .flatMap((i) => Array.from({ length: i.copies }, (_, n) => ({ key: `${i.product.id}-${n}`, product: i.product })));

  return createPortal(
    <div className={`print-root labels labels-${preset}`}>
      <style>{PAGE[preset]}</style>
      {preset === 'A4_3X8'
        ? Array.from({ length: Math.ceil(labels.length / 24) }, (_, page) => (
            <div className="label-page" key={page}>
              {labels.slice(page * 24, page * 24 + 24).map((l) => <Label key={l.key} product={l.product} shopName={shopName} />)}
            </div>
          ))
        : labels.map((l) => <Label key={l.key} product={l.product} shopName={shopName} />)}
    </div>,
    document.body,
  );
}
