/**
 * Input signals: constant torque, disturbance profiles and (optional)
 * state feedback. Pure functions, no DOM.
 */
import type { Input, InputFn, State } from './types';

export type DisturbanceMode = 'off' | 'constant' | 'pulse';

export interface Disturbance {
  mode: DisturbanceMode;
  /** Amplitude, N, positive towards +r. */
  amplitude: number;
  /** Pulse start time, s. */
  start: number;
  /** Pulse duration, s. */
  duration: number;
}

export const NO_DISTURBANCE: Disturbance = { mode: 'off', amplitude: 0, start: 0, duration: 0 };

export function disturbanceAt(d: Disturbance, t: number): number {
  switch (d.mode) {
    case 'off':
      return 0;
    case 'constant':
      return d.amplitude;
    case 'pulse':
      return t >= d.start && t < d.start + d.duration ? d.amplitude : 0;
  }
}

/** Linear state feedback τ = −K·x, saturated to |τ| ≤ tauMax. */
export interface Feedback {
  K: [number, number, number, number];
  tauMax: number;
}

export interface InputSpec {
  /** Constant motor torque, N·m (feed-forward when feedback is on). */
  tau: number;
  disturbance: Disturbance;
  feedback?: Feedback | null;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function makeInputFn(spec: InputSpec): InputFn {
  const { tau, disturbance, feedback } = spec;
  if (!feedback) {
    return (t: number): Input => ({ tau, Fd: disturbanceAt(disturbance, t) });
  }
  const { K, tauMax } = feedback;
  return (t: number, x: State): Input => {
    const u = tau - (K[0] * x[0] + K[1] * x[1] + K[2] * x[2] + K[3] * x[3]);
    return { tau: clamp(u, -tauMax, tauMax), Fd: disturbanceAt(disturbance, t) };
  };
}
