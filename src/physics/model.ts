/**
 * Equations of motion (brief section 3). Do not change signs.
 *
 * Lagrangian: T = ½·m·ṙ² + ½·(J + m·r²)·θ̇², V = m·g·r·sin θ,
 * generalised forces Q_r = F_d, Q_θ = τ.
 */
import type { Input, Params, State } from './types';

/** Nonlinear model, the "truth" (section 3.1). Returns ẋ. */
export function fNonlinear(x: State, u: Input, p: Params): State {
  const [r, rd, th, thd] = x;
  const { m, g, J } = p;
  // r̈ = r·θ̇² (centrifugal) − g·sin θ (gravity along the tilted beam) + F_d/m (disturbance)
  const rdd = r * thd * thd - g * Math.sin(th) + u.Fd / m;
  // θ̈ = (τ − 2·m·r·ṙ·θ̇ (Coriolis) − m·g·r·cos θ (slider weight on lever arm)) / (J + m·r²)
  const thdd = (u.tau - 2 * m * r * rd * thd - m * g * r * Math.cos(th)) / (J + m * r * r);
  return [rd, rdd, thd, thdd];
}

/** Linear model about r = 0, θ = 0, τ = 0 (section 3.2). Returns ẋ. */
export function fLinear(x: State, u: Input, p: Params): State {
  const [r, rd, th, thd] = x;
  const { m, g, J } = p;
  // r̈ = −g·θ + F_d/m
  const rdd = -g * th + u.Fd / m;
  // θ̈ = (τ − m·g·r) / J
  const thdd = (u.tau - m * g * r) / J;
  return [rd, rdd, thd, thdd];
}

export type Matrix = number[][];

/** State matrix A of ẋ = A·x + B·u (section 3.2). */
export function matA(p: Params): Matrix {
  const { m, g, J } = p;
  return [
    [0, 1, 0, 0],
    [0, 0, -g, 0],
    [0, 0, 0, 1],
    [(-m * g) / J, 0, 0, 0],
  ];
}

/** Input matrix B, columns [τ, F_d] (section 3.2). */
export function matB(p: Params): Matrix {
  const { m, J } = p;
  return [
    [0, 0],
    [0, 1 / m],
    [0, 0],
    [1 / J, 0],
  ];
}

/**
 * Total mechanical energy of the nonlinear model:
 * E = ½·m·ṙ² + ½·(J + m·r²)·θ̇² + m·g·r·sin θ.
 * Conserved when τ = F_d = 0.
 */
export function energy(x: State, p: Params): number {
  const [r, rd, th, thd] = x;
  const { m, g, J } = p;
  return 0.5 * m * rd * rd + 0.5 * (J + m * r * r) * thd * thd + m * g * r * Math.sin(th);
}
