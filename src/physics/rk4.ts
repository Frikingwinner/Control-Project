import type { State } from './types';

/** Derivative function ẋ = f(t, x). */
export type Deriv = (t: number, x: State) => State;

/** One classic 4th-order Runge–Kutta step of size dt. */
export function rk4Step(f: Deriv, t: number, x: State, dt: number): State {
  const h2 = dt / 2;
  const k1 = f(t, x);
  const k2 = f(t + h2, [
    x[0] + h2 * k1[0],
    x[1] + h2 * k1[1],
    x[2] + h2 * k1[2],
    x[3] + h2 * k1[3],
  ]);
  const k3 = f(t + h2, [
    x[0] + h2 * k2[0],
    x[1] + h2 * k2[1],
    x[2] + h2 * k2[2],
    x[3] + h2 * k2[3],
  ]);
  const k4 = f(t + dt, [
    x[0] + dt * k3[0],
    x[1] + dt * k3[1],
    x[2] + dt * k3[2],
    x[3] + dt * k3[3],
  ]);
  const s = dt / 6;
  return [
    x[0] + s * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
    x[1] + s * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
    x[2] + s * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]),
    x[3] + s * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]),
  ];
}
