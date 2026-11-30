/**
 * Single source of truth for parameters and UI state, with URL sync.
 */
import { DEMO_K, DEMO_TAU_MAX } from '../physics/controller';
import type { DisturbanceMode } from '../physics/inputs';
import { DEFAULT_PHYSICAL } from '../physics/types';

export type ModelChoice = 'nonlinear' | 'linear' | 'both';

export interface Config {
  // Physical parameters
  M: number;
  L: number;
  m: number;
  g: number;
  // Initial conditions (UI units: degrees for angles)
  r0: number;
  rd0: number;
  th0deg: number;
  thd0deg: number;
  // Inputs
  tau: number;
  distMode: DisturbanceMode;
  distAmp: number;
  distStart: number;
  distDur: number;
  // Model + run
  model: ModelChoice;
  tEnd: number;
  speed: number;
  // Overlays
  showTrail: boolean;
  showGravity: boolean;
  showTorque: boolean;
  showAngle: boolean;
  // Demo controller (optional section 8)
  ctrl: boolean;
  K: [number, number, number, number];
  tauMax: number;
}

export const DEFAULT_CONFIG: Config = {
  ...DEFAULT_PHYSICAL,
  r0: 0.4,
  rd0: 0,
  th0deg: 0,
  thd0deg: 0,
  tau: 0,
  distMode: 'off',
  distAmp: 1,
  distStart: 0.1,
  distDur: 0.05,
  model: 'both',
  tEnd: 3,
  speed: 0.5,
  showTrail: true,
  showGravity: false,
  showTorque: true,
  showAngle: true,
  ctrl: false,
  K: [...DEMO_K],
  tauMax: DEMO_TAU_MAX,
};

export interface Preset {
  id: string;
  label: string;
  apply: () => Partial<Config>;
}

const keepDisplay = (c: Config): Partial<Config> => ({
  model: c.model,
  speed: c.speed,
  showTrail: c.showTrail,
  showGravity: c.showGravity,
  showTorque: c.showTorque,
  showAngle: c.showAngle,
});

export const PRESETS: Preset[] = [
  { id: 'case1', label: 'Case 1 default (r0 = 0.4 m)', apply: () => ({}) },
  { id: 'nudge', label: 'Small nudge (r0 = 0.05 m)', apply: () => ({ r0: 0.05 }) },
  { id: 'balanced', label: 'Balanced (r0 = 0)', apply: () => ({ r0: 0 }) },
  {
    id: 'hold',
    label: 'Holding torque at r = 0.3',
    apply: () => ({
      r0: 0.3,
      tau: round(DEFAULT_PHYSICAL.m * DEFAULT_PHYSICAL.g * 0.3, 6),
    }),
  },
  { id: 'tilt', label: 'Big tilt (θ0 = 20°)', apply: () => ({ r0: 0, th0deg: 20 }) },
  { id: 'moon', label: 'Moon (g = 1.62)', apply: () => ({ g: 1.62 }) },
];

export function presetConfig(p: Preset, current: Config): Config {
  return { ...DEFAULT_CONFIG, K: [...DEFAULT_CONFIG.K], ...keepDisplay(current), ...p.apply() };
}

export function round(v: number, digits: number): number {
  const f = Math.pow(10, digits);
  return Math.round(v * f) / f;
}

/** True when the physical parameters are the Case 1 defaults (demo gains are tuned for these). */
export function isDefaultPhysics(c: Config): boolean {
  return (
    c.M === DEFAULT_PHYSICAL.M &&
    c.L === DEFAULT_PHYSICAL.L &&
    c.m === DEFAULT_PHYSICAL.m &&
    c.g === DEFAULT_PHYSICAL.g
  );
}

// ---------- URL encoding ----------

type NumKey = {
  [K in keyof Config]: Config[K] extends number ? K : never;
}[keyof Config];
type BoolKey = {
  [K in keyof Config]: Config[K] extends boolean ? K : never;
}[keyof Config];

const NUM_KEYS: NumKey[] = [
  'M',
  'L',
  'm',
  'g',
  'r0',
  'rd0',
  'th0deg',
  'thd0deg',
  'tau',
  'distAmp',
  'distStart',
  'distDur',
  'tEnd',
  'speed',
  'tauMax',
];
const BOOL_KEYS: BoolKey[] = ['showTrail', 'showGravity', 'showTorque', 'showAngle', 'ctrl'];

export function encodeConfig(c: Config): string {
  const q = new URLSearchParams();
  for (const k of NUM_KEYS) if (c[k] !== DEFAULT_CONFIG[k]) q.set(k, String(round(c[k], 9)));
  for (const k of BOOL_KEYS) if (c[k] !== DEFAULT_CONFIG[k]) q.set(k, c[k] ? '1' : '0');
  if (c.distMode !== DEFAULT_CONFIG.distMode) q.set('distMode', c.distMode);
  if (c.model !== DEFAULT_CONFIG.model) q.set('model', c.model);
  if (c.K.some((v, i) => v !== DEFAULT_CONFIG.K[i])) q.set('K', c.K.join(','));
  return q.toString();
}

export function decodeConfig(search: string): Config {
  const q = new URLSearchParams(search);
  const c: Config = { ...DEFAULT_CONFIG, K: [...DEFAULT_CONFIG.K] };
  for (const k of NUM_KEYS) {
    const v = q.get(k);
    if (v !== null && v !== '' && Number.isFinite(Number(v))) c[k] = Number(v);
  }
  for (const k of BOOL_KEYS) {
    const v = q.get(k);
    if (v !== null) c[k] = v === '1' || v === 'true';
  }
  const dm = q.get('distMode');
  if (dm === 'off' || dm === 'constant' || dm === 'pulse') c.distMode = dm;
  const mo = q.get('model');
  if (mo === 'nonlinear' || mo === 'linear' || mo === 'both') c.model = mo;
  const K = q.get('K')?.split(',').map(Number);
  if (K && K.length === 4 && K.every(Number.isFinite)) c.K = K as Config['K'];
  return sanitize(c);
}

/** Clamp everything into the UI ranges (and r0 into the beam). */
export function sanitize(c: Config): Config {
  const cl = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const out = { ...c, K: [...c.K] as Config['K'] };
  out.M = cl(out.M, 0.1, 5);
  out.L = cl(out.L, 0.3, 3);
  out.m = cl(out.m, 0.01, 2);
  out.g = cl(out.g, 0.5, 30);
  out.r0 = cl(out.r0, -out.L / 2, out.L / 2);
  out.rd0 = cl(out.rd0, -2, 2);
  out.th0deg = cl(out.th0deg, -30, 30);
  out.thd0deg = cl(out.thd0deg, -180, 180);
  out.tau = cl(out.tau, -100, 100);
  out.distAmp = cl(out.distAmp, -5, 5);
  out.distStart = cl(out.distStart, 0, 20);
  out.distDur = cl(out.distDur, 0.001, 20);
  out.tEnd = cl(out.tEnd, 1, 20);
  out.tauMax = cl(out.tauMax, 0.1, 50);
  if (![0.1, 0.25, 0.5, 1, 2].includes(out.speed)) out.speed = 0.5;
  return out;
}

// ---------- Store ----------

export type Listener = (c: Config, prev: Config) => void;

export class Store {
  private cfg: Config;
  private listeners = new Set<Listener>();

  constructor(initial: Config) {
    this.cfg = sanitize(initial);
  }

  get(): Config {
    return this.cfg;
  }

  set(patch: Partial<Config>): void {
    const prev = this.cfg;
    const next = sanitize({ ...prev, ...patch });
    if (sameConfig(prev, next)) return;
    this.cfg = next;
    for (const l of this.listeners) l(next, prev);
  }

  replace(c: Config): void {
    const prev = this.cfg;
    this.cfg = sanitize(c);
    for (const l of this.listeners) l(this.cfg, prev);
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

function sameConfig(a: Config, b: Config): boolean {
  for (const k of Object.keys(a) as (keyof Config)[]) {
    if (k === 'K') {
      if (a.K.some((v, i) => v !== b.K[i])) return false;
    } else if (a[k] !== b[k]) return false;
  }
  return true;
}

/** Config fields that only affect display/playback (no re-simulation needed). */
export const DISPLAY_ONLY: (keyof Config)[] = [
  'speed',
  'showTrail',
  'showGravity',
  'showTorque',
  'showAngle',
];

export function physicsChanged(a: Config, b: Config): boolean {
  for (const k of Object.keys(a) as (keyof Config)[]) {
    if (DISPLAY_ONLY.includes(k)) continue;
    if (k === 'K') {
      if (a.K.some((v, i) => v !== b.K[i])) return true;
    } else if (a[k] !== b[k]) return true;
  }
  return false;
}
