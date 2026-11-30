/**
 * Precompute a whole trajectory with fixed-step RK4 (brief section 4).
 * Playback indexes into the stored arrays, so it is frame-rate independent.
 */
import { energy, fLinear, fNonlinear } from './model';
import { rk4Step } from './rk4';
import type { Input, InputFn, Params, State } from './types';

export type ModelKind = 'nonlinear' | 'linear';

export type StopReason = 'end' | 'fall' | 'pastVertical' | 'nonFinite';

export interface Trajectory {
  model: ModelKind;
  params: Params;
  /** Number of valid samples in the arrays. */
  n: number;
  t: Float64Array;
  r: Float64Array;
  rd: Float64Array;
  th: Float64Array;
  thd: Float64Array;
  tau: Float64Array;
  Fd: Float64Array;
  /** Mechanical energy (nonlinear expression) at each sample. */
  E: Float64Array;
  /** Time the slider left the beam (linear interpolation of the crossing), or null. */
  tFall: number | null;
  /** State at the crossing, or null. */
  xFall: State | null;
  /** Why integration stopped. */
  stopReason: StopReason;
  /** Time of the last stored sample. */
  tStop: number;
  /** Requested horizon. */
  tEnd: number;
}

export interface SimulateOptions {
  model: ModelKind;
  x0: State;
  params: Params;
  input: InputFn;
  tEnd: number;
  /** Integration step, s. Default 1 ms. */
  dt?: number;
}

const HALF_PI = Math.PI / 2;

export function derivativeFor(model: ModelKind) {
  return model === 'nonlinear' ? fNonlinear : fLinear;
}

export function simulate(opts: SimulateOptions): Trajectory {
  const { model, x0, params, input, tEnd } = opts;
  const dt = opts.dt ?? 1e-3;
  const f = derivativeFor(model);
  const half = params.L / 2;
  const steps = Math.max(1, Math.ceil(tEnd / dt - 1e-9));
  // +2: initial sample and a possible interpolated crossing sample.
  const cap = steps + 2;
  const tr: Trajectory = {
    model,
    params,
    n: 0,
    t: new Float64Array(cap),
    r: new Float64Array(cap),
    rd: new Float64Array(cap),
    th: new Float64Array(cap),
    thd: new Float64Array(cap),
    tau: new Float64Array(cap),
    Fd: new Float64Array(cap),
    E: new Float64Array(cap),
    tFall: null,
    xFall: null,
    stopReason: 'end',
    tStop: 0,
    tEnd,
  };

  const push = (t: number, x: State, u: Input) => {
    const i = tr.n++;
    tr.t[i] = t;
    tr.r[i] = x[0];
    tr.rd[i] = x[1];
    tr.th[i] = x[2];
    tr.thd[i] = x[3];
    tr.tau[i] = u.tau;
    tr.Fd[i] = u.Fd;
    tr.E[i] = energy(x, params);
    tr.tStop = t;
  };

  let x: State = [x0[0], x0[1], x0[2], x0[3]];
  let t = 0;
  push(t, x, input(t, x));

  // Slider already off (or exactly on) the end at t = 0.
  if (Math.abs(x[0]) >= half) {
    tr.tFall = 0;
    tr.xFall = [...x] as State;
    tr.stopReason = 'fall';
    return tr;
  }

  // Input is evaluated inside each RK4 stage so feedback and pulses are exact.
  const deriv = (ti: number, xi: State) => f(xi, input(ti, xi), params);

  for (let k = 1; k <= steps; k++) {
    const tPrev = t;
    const xPrev = x;
    t = k * dt;
    x = rk4Step(deriv, tPrev, xPrev, dt);

    if (!x.every(Number.isFinite)) {
      tr.stopReason = 'nonFinite';
      return tr;
    }

    if (Math.abs(x[0]) >= half) {
      // Linear interpolation of the crossing between the last two steps.
      const edge = Math.sign(x[0]) * half;
      const a = (edge - xPrev[0]) / (x[0] - xPrev[0]);
      const xc: State = [
        edge,
        xPrev[1] + a * (x[1] - xPrev[1]),
        xPrev[2] + a * (x[2] - xPrev[2]),
        xPrev[3] + a * (x[3] - xPrev[3]),
      ];
      const tc = tPrev + a * dt;
      push(tc, xc, input(tc, xc));
      tr.tFall = tc;
      tr.xFall = xc;
      tr.stopReason = 'fall';
      return tr;
    }

    push(t, x, input(t, x));

    if (Math.abs(x[2]) > HALF_PI) {
      // Beam past vertical: the model does not include the beam hitting anything.
      tr.stopReason = 'pastVertical';
      return tr;
    }
  }
  return tr;
}

/** State at time t by linear interpolation between stored samples (clamped to the run). */
export function sampleAt(tr: Trajectory, time: number): State {
  const n = tr.n;
  if (n === 0) return [0, 0, 0, 0];
  if (time <= tr.t[0] || n === 1) return [tr.r[0], tr.rd[0], tr.th[0], tr.thd[0]];
  const last = n - 1;
  if (time >= tr.t[last]) return [tr.r[last], tr.rd[last], tr.th[last], tr.thd[last]];
  const i = sampleIndex(tr, time);
  const t0 = tr.t[i];
  const t1 = tr.t[i + 1];
  const a = t1 > t0 ? (time - t0) / (t1 - t0) : 0;
  const lerp = (arr: Float64Array) => arr[i] + a * (arr[i + 1] - arr[i]);
  return [lerp(tr.r), lerp(tr.rd), lerp(tr.th), lerp(tr.thd)];
}

/** Index i with t[i] ≤ time < t[i+1] (clamped), using the uniform grid then correcting. */
export function sampleIndex(tr: Trajectory, time: number): number {
  const n = tr.n;
  if (n < 2) return 0;
  const dt = tr.t[1] - tr.t[0];
  let i = Math.floor(time / dt);
  if (i < 0) i = 0;
  if (i > n - 2) i = n - 2;
  while (i > 0 && tr.t[i] > time) i--;
  while (i < n - 2 && tr.t[i + 1] <= time) i++;
  return i;
}

/** Same interpolation for the recorded torque. */
export function tauAt(tr: Trajectory, time: number): number {
  if (tr.n === 0) return 0;
  const i = sampleIndex(tr, time);
  return tr.tau[i];
}
