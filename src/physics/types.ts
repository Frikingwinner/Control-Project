/**
 * Core types for the slider-on-a-beam plant.
 *
 * State vector order is fixed by the brief: x = [r, ṙ, θ, θ̇].
 * Inputs: u = { tau, Fd }. Outputs: y = [r, θ].
 * Sign conventions: r positive to the right, θ positive counter-clockwise
 * (right end up), τ positive counter-clockwise, F_d positive towards +r.
 */

/** [r (m), ṙ (m/s), θ (rad), θ̇ (rad/s)] */
export type State = [number, number, number, number];

export interface Input {
  /** Motor torque on the beam at the pivot, N·m, positive CCW. */
  tau: number;
  /** Disturbance force on the slider along the beam, N, positive towards +r. */
  Fd: number;
}

/** User-settable physical parameters. J is always derived from these. */
export interface PhysicalParams {
  /** Beam mass, kg. */
  M: number;
  /** Beam length, m. */
  L: number;
  /** Slider mass, kg. */
  m: number;
  /** Gravity, m/s². */
  g: number;
}

/** Physical parameters plus derived beam inertia J = M·L²/12. */
export interface Params extends PhysicalParams {
  /** Beam inertia about the centre pivot O, kg·m² (derived, never set directly). */
  J: number;
}

export const DEFAULT_PHYSICAL: PhysicalParams = { M: 1, L: 1, m: 0.1, g: 9.81 };

export const DEFAULT_X0: State = [0.4, 0, 0, 0];

/** Inertia of a uniform rod of mass M and length L about its centre. */
export function beamInertia(M: number, L: number): number {
  return (M * L * L) / 12;
}

/** Build a full parameter set, recomputing J from M and L. */
export function makeParams(p: PhysicalParams = DEFAULT_PHYSICAL): Params {
  return { M: p.M, L: p.L, m: p.m, g: p.g, J: beamInertia(p.M, p.L) };
}

/**
 * Natural frequency of the linearised open loop, ω₀ = (m·g²/J)^(1/4).
 * The linear poles are ±ω₀ and ±j·ω₀.
 */
export function omega0(p: Params): number {
  return Math.pow((p.m * p.g * p.g) / p.J, 0.25);
}

/** Input as a function of time and current state (allows pulses and feedback). */
export type InputFn = (t: number, x: State) => Input;
