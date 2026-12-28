/**
 * Fits a box of the 3D street into one screen region inside the stage host.
 * Supports anchoring the ground line (y = 0) at a target viewport ratio (e.g. 0.85 * vh)
 * and aligning the stores' right wall cleanly with the container's right edge.
 */
export interface Region {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FrameInput {
  viewportW: number;
  viewportH: number;
  region: Region;
  fovDeg: number;
  boxW: number;
  boxH: number;
  fill?: number;
  /** Optional desired screen Y (px) for world y = 0 (ground line) */
  groundScreenY?: number;
  /** World height of box center above y = 0 (defaults to boxH / 2) */
  centerY?: number;
  /** Optional minimum top Y (px) so signs/pop-ups stay clear of navbar */
  minTopPx?: number;
  /** Align right edge of boxW with region.left + region.width instead of centering horizontally */
  alignRight?: boolean;
}

export interface Framing {
  distance: number;
  offsetX: number;
  offsetY: number;
}

export function frameStreet(i: FrameInput): Framing {
  const fill = i.fill ?? 0.96;
  const safeW = Math.max(i.region.width, 1);
  const safeH = Math.max(i.region.height, 1);
  const worldPerPx = Math.max(i.boxW / (safeW * fill), i.boxH / (safeH * fill));
  const halfTan = Math.tan((i.fovDeg * Math.PI) / 360);
  const distance = (worldPerPx * i.viewportH) / (2 * halfTan);

  const boxCenterY = i.centerY ?? i.boxH / 2;
  const projectedW = i.boxW / worldPerPx;
  const regionCenterX = i.alignRight
    ? i.region.left + safeW - projectedW / 2
    : i.region.left + safeW / 2;

  let regionCenterY = i.region.top + safeH / 2;
  if (typeof i.groundScreenY === 'number') {
    const desiredCenterY = i.groundScreenY - boxCenterY / worldPerPx;
    const minCenterY = (i.minTopPx ?? 0) + (i.boxH - boxCenterY) / worldPerPx;
    regionCenterY = Math.max(minCenterY, desiredCenterY);
  }

  return {
    distance,
    offsetX: i.viewportW / 2 - regionCenterX,
    offsetY: i.viewportH / 2 - regionCenterY,
  };
}

/** Desktop: bounded region right of copy/form. Mobile (<1024px): full stage slot with >= 8px margin. */
export function streetRegion(
  viewportW: number,
  viewportH: number,
  shellH: number,
  leftReservedPx: number,
  topReserveExtra = 20,
  bottomReserve = 32,
  rightReserve = 24,
): Region {
  if (viewportW < 1024) {
    return {
      left: 8,
      top: 8,
      width: Math.max(viewportW - 16, 120),
      height: Math.max(viewportH - 16, 120),
    };
  }
  return {
    left: leftReservedPx,
    top: shellH + topReserveExtra,
    width: Math.max(viewportW - leftReservedPx - rightReserve, 220),
    height: Math.max(viewportH - shellH - topReserveExtra - bottomReserve, 180),
  };
}
