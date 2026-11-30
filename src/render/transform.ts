/**
 * The single world-to-screen transform. World: metres, origin at the pivot O,
 * y up. Canvas: CSS pixels, y down. This is the ONLY place the y sign flips.
 */
export interface View {
  /** Canvas size in CSS pixels. */
  width: number;
  height: number;
  /** Pixels per metre. */
  scale: number;
  /** Screen position of the pivot O. */
  ox: number;
  oy: number;
}

/** Fit the beam to ~80 % of the canvas width, pivot centred horizontally. */
export function makeView(width: number, height: number, L: number, pivotFrac = 0.52): View {
  const scale = (0.8 * width) / L;
  return { width, height, scale, ox: width / 2, oy: height * pivotFrac };
}

export function worldToScreen(v: View, x: number, y: number): { x: number; y: number } {
  return { x: v.ox + x * v.scale, y: v.oy - y * v.scale };
}

export function screenToWorld(v: View, sx: number, sy: number): { x: number; y: number } {
  return { x: (sx - v.ox) / v.scale, y: (v.oy - sy) / v.scale };
}

/**
 * Canvas rotation (radians, canvas convention) that corresponds to a world
 * angle θ. Derived from worldToScreen so the sign flip lives in one place.
 */
export function screenRotation(v: View, th: number): number {
  const o = worldToScreen(v, 0, 0);
  const p = worldToScreen(v, Math.cos(th), Math.sin(th));
  return Math.atan2(p.y - o.y, p.x - o.x);
}

/** True if a positive (CCW) world rotation appears anticlockwise on the canvas. */
export function worldCcwIsCanvasAnticlockwise(v: View): boolean {
  return screenRotation(v, 0.1) < 0;
}
