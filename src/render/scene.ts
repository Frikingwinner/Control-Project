/**
 * Canvas 2D renderer for the beam scene: stand, pivot, beam, slider,
 * linear "ghost", trails, overlays and the (purely visual) fall-off arc.
 * All world→screen mapping goes through ./transform.
 */
import { sampleAt, tauAt, type Params, type Trajectory } from '../physics';
import {
  makeView,
  screenRotation,
  screenToWorld,
  worldCcwIsCanvasAnticlockwise,
  worldToScreen,
  type View,
} from './transform';

export interface Palette {
  bg: string;
  grid: string;
  ink: string;
  muted: string;
  nl: string;
  li: string;
  danger: string;
  beam1: string;
  beam2: string;
  stand: string;
  sliderInk: string;
}

export interface Overlays {
  trail: boolean;
  gravity: boolean;
  torque: boolean;
  angle: boolean;
}

/** Everything needed to draw one body (nonlinear or linear) at a time t. */
export interface BodyFrame {
  /** Beam angle, rad. */
  th: number;
  /** Slider position along the beam, m (only meaningful while on the beam). */
  r: number;
  /** Slider world position, m (on the beam, or on the visual fall arc). */
  px: number;
  py: number;
  /** Slider opacity (fades during the fall animation). */
  alpha: number;
  /** True once the slider has left the beam. */
  fallen: boolean;
  /** World-space trail positions, oldest first. */
  trail: { x: number; y: number }[];
  /** Motor torque at t, N·m. */
  tau: number;
}

export interface SceneFrame {
  params: Params;
  nl: BodyFrame | null;
  li: BodyFrame | null;
  overlays: Overlays;
  /** Highlight the slider as draggable (paused at t = 0). */
  editable: boolean;
  hover: 'slider' | 'end' | null;
}

const TRAIL_S = 0.3;
const TRAIL_N = 36;

/**
 * Slider world position on the purely visual ballistic arc after it leaves
 * the beam. NOT part of the model: the physics is frozen at tFall.
 */
function fallArc(tr: Trajectory, params: Params, t: number) {
  const [r, rd, th, thd] = tr.xFall!;
  const c = Math.cos(th);
  const s = Math.sin(th);
  // World velocity of the slider at the crossing: ṙ along the beam + r·θ̇ normal to it.
  const vx = rd * c - r * thd * s;
  const vy = rd * s + r * thd * c;
  const dt = Math.max(0, t - tr.tFall!);
  return {
    x: r * c + vx * dt,
    y: r * s + vy * dt - 0.5 * params.g * dt * dt,
    dt,
  };
}

/** Body state of a trajectory at playback time t. */
export function bodyAt(
  tr: Trajectory,
  params: Params,
  t: number,
  fallAnimS: number,
  withTrail: boolean,
): BodyFrame {
  const fallen = tr.tFall !== null && t >= tr.tFall;
  const x = sampleAt(tr, t);
  let px: number;
  let py: number;
  let alpha = 1;
  if (fallen) {
    const a = fallArc(tr, params, t);
    px = a.x;
    py = a.y;
    alpha = Math.max(0, 1 - a.dt / fallAnimS);
  } else {
    px = x[0] * Math.cos(x[2]);
    py = x[0] * Math.sin(x[2]);
  }
  const trail: { x: number; y: number }[] = [];
  if (withTrail) {
    for (let k = 0; k <= TRAIL_N; k++) {
      const tk = t - TRAIL_S + (TRAIL_S * k) / TRAIL_N;
      if (tk < 0) continue;
      if (tr.tFall !== null && tk >= tr.tFall) {
        const a = fallArc(tr, params, tk);
        trail.push({ x: a.x, y: a.y });
      } else {
        const s = sampleAt(tr, tk);
        trail.push({ x: s[0] * Math.cos(s[2]), y: s[0] * Math.sin(s[2]) });
      }
    }
  }
  return { th: x[2], r: x[0], px, py, alpha, fallen, trail, tau: tauAt(tr, t) };
}

export class Scene {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private w = 0;
  private h = 0;
  view: View = makeView(800, 450, 1);
  palette: Palette;

  constructor(canvas: HTMLCanvasElement, palette: Palette) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
    this.palette = palette;
  }

  /** Match the backing store to the CSS size × devicePixelRatio. */
  resize(L: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.w = Math.max(1, rect.width);
    this.h = Math.max(1, rect.height);
    const bw = Math.round(this.w * this.dpr);
    const bh = Math.round(this.h * this.dpr);
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
    this.view = makeView(this.w, this.h, L, 0.5);
  }

  /** Pixel sizes that scale with the canvas but stay sensible on phones. */
  private sizes() {
    const w = this.w;
    return {
      beam: Math.max(6, Math.min(14, w * 0.014)),
      blockW: Math.max(20, Math.min(44, w * 0.05)),
      blockH: Math.max(18, Math.min(30, w * 0.034)),
      font: Math.max(11, Math.min(14, w * 0.017)),
    };
  }

  /** Hit-test for dragging: the slider block or the right beam end. */
  hitTest(sx: number, sy: number, r0: number, th0: number, L: number): 'slider' | 'end' | null {
    const v = this.view;
    const sz = this.sizes();
    const sp = worldToScreen(v, r0 * Math.cos(th0), r0 * Math.sin(th0));
    if (Math.hypot(sx - sp.x, sy - sp.y) < Math.max(sz.blockW * 0.75, 22)) return 'slider';
    for (const sgn of [1, -1]) {
      const e = worldToScreen(v, ((sgn * L) / 2) * Math.cos(th0), ((sgn * L) / 2) * Math.sin(th0));
      if (Math.hypot(sx - e.x, sy - e.y) < 22) return 'end';
    }
    return null;
  }

  /** Project a screen point onto the beam direction → r (m). */
  rFromScreen(sx: number, sy: number, th0: number): number {
    const p = screenToWorld(this.view, sx, sy);
    return p.x * Math.cos(th0) + p.y * Math.sin(th0);
  }

  /** Beam angle (rad) that points the nearer beam end at a screen point. */
  thetaFromScreen(sx: number, sy: number): number {
    const p = screenToWorld(this.view, sx, sy);
    // Use whichever end is being dragged: fold the left half onto the right.
    const x = p.x >= 0 ? p.x : -p.x;
    const y = p.x >= 0 ? p.y : -p.y;
    return Math.atan2(y, Math.max(x, 1e-6));
  }

  draw(f: SceneFrame): void {
    const { ctx, palette: P } = this;
    const sz = this.sizes();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, this.w, this.h);

    this.drawGrid(f.params.L);
    this.drawStand(sz);

    const L = f.params.L;
    // Ghost (linear) first so the nonlinear body sits on top.
    const bodies: { b: BodyFrame; color: string; ghost: boolean }[] = [];
    if (f.li) bodies.push({ b: f.li, color: P.li, ghost: !!f.nl });
    if (f.nl) bodies.push({ b: f.nl, color: P.nl, ghost: false });

    for (const { b, color, ghost } of bodies) {
      ctx.save();
      ctx.globalAlpha = ghost ? 0.4 : 1;
      this.drawBeam(b.th, L, sz, ghost ? color : null);
      ctx.restore();
    }
    // Pivot bearing on top of the beams.
    this.drawBearing(sz);

    for (const { b, color, ghost } of bodies) {
      if (f.overlays.trail) this.drawTrail(b.trail, color, ghost ? 0.35 : 0.8);
      this.drawSlider(b, color, sz, ghost, f.editable && !ghost, f.hover === 'slider' && !ghost);
    }

    const primary = f.nl ?? f.li;
    if (primary) {
      if (f.overlays.angle) this.drawAngleArc(primary.th, sz, f.nl ? P.nl : P.li);
      if (f.overlays.torque) this.drawTorqueArc(primary.tau, sz);
      if (f.overlays.gravity && !primary.fallen) this.drawGravity(primary, sz);
      if (f.editable && f.hover === 'end') this.drawEndHandle(primary.th, L);
    }
    this.drawScaleBar(sz);
  }

  private drawGrid(L: number): void {
    const { ctx, palette: P, view: v } = this;
    ctx.save();
    ctx.strokeStyle = P.grid;
    ctx.lineWidth = 1;
    // Grid spacing: 0.1 m, or 0.5 m for long beams so it never gets busy.
    const stepM = L > 1.6 ? 0.25 : 0.1;
    const step = stepM * v.scale;
    ctx.beginPath();
    for (let x = v.ox % step; x < this.w; x += step) {
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, this.h);
    }
    for (let y = v.oy % step; y < this.h; y += step) {
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(this.w, Math.round(y) + 0.5);
    }
    ctx.stroke();
    // Horizontal reference through the pivot.
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = P.muted;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(v.ox - (L / 2) * v.scale * 1.08, v.oy + 0.5);
    ctx.lineTo(v.ox + (L / 2) * v.scale * 1.08, v.oy + 0.5);
    ctx.stroke();
    ctx.restore();
  }

  private groundY(): number {
    return Math.min(this.h - 8, this.view.oy + Math.max(60, this.h * 0.38));
  }

  private drawStand(sz: ReturnType<Scene['sizes']>): void {
    const { ctx, palette: P, view: v } = this;
    const gy = this.groundY();
    const half = Math.max(26, sz.beam * 3.2);
    ctx.save();
    // Ground line with hatching.
    ctx.strokeStyle = P.muted;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(v.ox - half * 2.4, gy);
    ctx.lineTo(v.ox + half * 2.4, gy);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = v.ox - half * 2.4; x < v.ox + half * 2.4; x += 9) {
      ctx.moveTo(x, gy);
      ctx.lineTo(x - 7, gy + 7);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Triangular stand.
    const grad = ctx.createLinearGradient(0, v.oy, 0, gy);
    grad.addColorStop(0, P.stand);
    grad.addColorStop(1, P.grid);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(v.ox, v.oy);
    ctx.lineTo(v.ox + half, gy);
    ctx.lineTo(v.ox - half, gy);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawBearing(sz: ReturnType<Scene['sizes']>): void {
    const { ctx, palette: P, view: v } = this;
    const rad = sz.beam * 0.95;
    ctx.save();
    ctx.fillStyle = P.bg;
    ctx.strokeStyle = P.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(v.ox, v.oy, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = P.ink;
    ctx.beginPath();
    ctx.arc(v.ox, v.oy, rad * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Beam as a rounded bar rotated by θ (CCW positive in the world). */
  private drawBeam(th: number, L: number, sz: ReturnType<Scene['sizes']>, tint: string | null) {
    const { ctx, palette: P, view: v } = this;
    const halfPx = (L / 2) * v.scale;
    const t = sz.beam;
    ctx.save();
    ctx.translate(v.ox, v.oy);
    ctx.rotate(screenRotation(v, th));
    const grad = ctx.createLinearGradient(0, -t / 2, 0, t / 2);
    grad.addColorStop(0, tint ?? P.beam1);
    grad.addColorStop(1, tint ?? P.beam2);
    ctx.fillStyle = grad;
    roundRect(ctx, -halfPx, -t / 2, 2 * halfPx, t, t / 2);
    ctx.fill();
    if (!tint) {
      // Tick marks every 0.1 m, longer every 0.5 m.
      ctx.strokeStyle = P.bg;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1;
      const n = Math.floor(L / 2 / 0.1 + 1e-9);
      ctx.beginPath();
      for (let k = -n; k <= n; k++) {
        if (k === 0) continue;
        const x = k * 0.1 * v.scale;
        const major = k % 5 === 0;
        const hh = major ? t * 0.42 : t * 0.22;
        ctx.moveTo(x, -hh);
        ctx.lineTo(x, hh);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      // End markers at ±L/2.
      ctx.fillStyle = P.danger;
      for (const sgn of [-1, 1]) {
        ctx.fillRect(sgn * halfPx - (sgn > 0 ? 3 : 0), -t * 0.9, 3, t * 1.8);
      }
    }
    ctx.restore();
  }

  private drawTrail(trail: { x: number; y: number }[], color: string, maxAlpha: number) {
    if (trail.length < 2) return;
    const { ctx, view: v } = this;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      const a = worldToScreen(v, trail[i - 1].x, trail[i - 1].y);
      const b = worldToScreen(v, trail[i].x, trail[i].y);
      const k = i / (trail.length - 1);
      ctx.globalAlpha = maxAlpha * k * k;
      ctx.lineWidth = 1 + 4 * k;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSlider(
    b: BodyFrame,
    color: string,
    sz: ReturnType<Scene['sizes']>,
    ghost: boolean,
    editable: boolean,
    hovered: boolean,
  ) {
    if (b.alpha <= 0) return;
    const { ctx, palette: P, view: v } = this;
    const p = worldToScreen(v, b.px, b.py);
    const w = sz.blockW;
    const h = sz.blockH;
    ctx.save();
    ctx.globalAlpha = (ghost ? 0.45 : 1) * b.alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(screenRotation(v, b.th));
    if (!ghost) {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
    }
    // A collar around the beam: the point mass sits on the centre line.
    ctx.fillStyle = color;
    roundRect(ctx, -w / 2, -h / 2, w, h, Math.min(7, h / 3));
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = P.sliderInk;
    ctx.globalAlpha *= 0.35;
    roundRect(ctx, -w / 2 + 3, -h / 2 + 3, w - 6, h * 0.28, 3);
    ctx.fill();
    ctx.restore();
    // Centre dot = the point mass.
    ctx.save();
    ctx.globalAlpha = (ghost ? 0.6 : 1) * b.alpha;
    ctx.fillStyle = P.sliderInk;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    if (editable) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = hovered ? 0.9 : 0.45;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(w, h) * 0.85, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawEndHandle(th: number, L: number) {
    const { ctx, palette: P, view: v } = this;
    ctx.save();
    ctx.strokeStyle = P.ink;
    ctx.globalAlpha = 0.8;
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.5;
    for (const sgn of [-1, 1]) {
      const e = worldToScreen(v, ((sgn * L) / 2) * Math.cos(th), ((sgn * L) / 2) * Math.sin(th));
      ctx.beginPath();
      ctx.arc(e.x, e.y, 14, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawAngleArc(th: number, sz: ReturnType<Scene['sizes']>, color: string) {
    if (Math.abs(th) < 1e-4) return;
    const { ctx, view: v } = this;
    const R = Math.min(this.w * 0.12, 90);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    const a0 = screenRotation(v, 0);
    const a1 = screenRotation(v, th);
    ctx.arc(v.ox, v.oy, R, a0, a1, a1 < a0);
    ctx.stroke();
    // Label beside the arc start, on the side of the reference line away from the
    // right half of the beam, so it never sits on top of the beam.
    const beamBelow = Math.sin(a1) > 0; // canvas y grows downward
    this.label(
      `θ = ${signed((th * 180) / Math.PI, 1)}°`,
      v.ox + R * 0.55,
      v.oy + (beamBelow ? -14 : 14),
      'left',
      sz.font + 1,
      color,
    );
    ctx.restore();
  }

  /** Text with a translucent backing pill so it stays legible over the beam. */
  private label(
    text: string,
    x: number,
    y: number,
    align: 'left' | 'right',
    size: number,
    color: string,
  ) {
    const { ctx, palette: P } = this;
    ctx.save();
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    const w = ctx.measureText(text).width;
    const x0 = align === 'left' ? x : x - w;
    ctx.globalAlpha = 0.78;
    ctx.fillStyle = P.bg;
    roundRect(ctx, x0 - 5, y - size / 2 - 4, w + 10, size + 8, 6);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x0, y + 0.5);
    ctx.restore();
  }

  private drawTorqueArc(tau: number, sz: ReturnType<Scene['sizes']>) {
    if (Math.abs(tau) < 1e-6) return;
    const { ctx, palette: P, view: v } = this;
    const R = sz.beam * 3;
    // Sweep ∝ |τ|, capped; direction CCW for positive τ.
    const sweep = Math.min(Math.PI * 1.5, 0.4 + (Math.abs(tau) / 2) * Math.PI);
    const start = Math.PI / 2; // start below the pivot (canvas angle)
    // Positive τ is CCW in the world; ask the transform how that looks on canvas.
    const ccw = tau > 0 === worldCcwIsCanvasAnticlockwise(v);
    const end = ccw ? start - sweep : start + sweep;
    ctx.save();
    ctx.strokeStyle = P.ink;
    ctx.fillStyle = P.ink;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(v.ox, v.oy, R, start, end, ccw);
    ctx.stroke();
    // Arrowhead tangent to the arc at its end.
    const ex = v.ox + R * Math.cos(end);
    const ey = v.oy + R * Math.sin(end);
    const tang = end + (ccw ? -Math.PI / 2 : Math.PI / 2);
    const hs = 8;
    ctx.beginPath();
    ctx.moveTo(ex + hs * Math.cos(tang), ey + hs * Math.sin(tang));
    ctx.lineTo(ex + hs * 0.6 * Math.cos(tang + 2.3), ey + hs * 0.6 * Math.sin(tang + 2.3));
    ctx.lineTo(ex + hs * 0.6 * Math.cos(tang - 2.3), ey + hs * 0.6 * Math.sin(tang - 2.3));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    this.label(`τ = ${signed(tau, 2)} N·m`, v.ox - R - 8, v.oy + R + 12, 'right', sz.font, P.ink);
  }

  private drawGravity(b: BodyFrame, sz: ReturnType<Scene['sizes']>) {
    const { ctx, palette: P, view: v } = this;
    const p = worldToScreen(v, b.px, b.py);
    const len = 42;
    const y0 = p.y + sz.blockH / 2 + 4;
    ctx.save();
    ctx.globalAlpha = b.alpha;
    ctx.strokeStyle = P.muted;
    ctx.fillStyle = P.muted;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, y0);
    ctx.lineTo(p.x, y0 + len);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x, y0 + len + 6);
    ctx.lineTo(p.x - 5, y0 + len - 2);
    ctx.lineTo(p.x + 5, y0 + len - 2);
    ctx.closePath();
    ctx.fill();
    ctx.font = `${sz.font}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('m·g', p.x + 7, y0 + len * 0.6);
    ctx.restore();
  }

  private drawScaleBar(sz: ReturnType<Scene['sizes']>) {
    const { ctx, palette: P, view: v } = this;
    const lenM = 0.1 * v.scale >= 24 ? 0.1 : 0.5;
    const px = lenM * v.scale;
    const x0 = 14;
    const y0 = this.h - 14;
    ctx.save();
    ctx.strokeStyle = P.ink;
    ctx.fillStyle = P.ink;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, y0 - 5);
    ctx.lineTo(x0, y0);
    ctx.lineTo(x0 + px, y0);
    ctx.lineTo(x0 + px, y0 - 5);
    ctx.stroke();
    ctx.font = `${sz.font - 1}px system-ui, sans-serif`;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText(`${lenM} m`, x0 + px + 6, y0 + 2);
    ctx.restore();
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Fixed decimals with a typographic minus sign. */
function signed(v: number, digits: number): string {
  const s = v.toFixed(digits);
  return s.startsWith('-') ? `\u2212${s.slice(1)}` : s;
}
