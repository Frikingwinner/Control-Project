import {
  makeInputFn,
  makeParams,
  NO_DISTURBANCE,
  simulate,
  type ModelKind,
  type Params,
  type State,
  type Trajectory,
} from '../src/physics';

export const P: Params = makeParams();

export function run(
  model: ModelKind,
  x0: State,
  opts: { tau?: number; tEnd?: number; params?: Params } = {},
): Trajectory {
  return simulate({
    model,
    x0,
    params: opts.params ?? P,
    input: makeInputFn({ tau: opts.tau ?? 0, disturbance: NO_DISTURBANCE }),
    tEnd: opts.tEnd ?? 3,
  });
}

/** Relative closeness within a fraction (e.g. 0.02 = ±2 %). */
export function expectRel(actual: number, expected: number, frac: number): void {
  const err = Math.abs(actual - expected) / Math.abs(expected);
  if (!(err <= frac)) {
    throw new Error(
      `expected ${actual} ≈ ${expected} within ±${frac * 100}% (off by ${(err * 100).toFixed(2)}%)`,
    );
  }
}
