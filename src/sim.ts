/**
 * Glue between UI config and the pure physics module.
 */
import {
  makeInputFn,
  makeParams,
  simulate,
  type Feedback,
  type Params,
  type State,
  type Trajectory,
} from './physics';
import type { Config } from './state/store';

const DEG = Math.PI / 180;

/** Seconds of purely visual "slider flies off" animation after a fall. */
export const FALL_ANIM_S = 0.6;

export interface SimResult {
  params: Params;
  x0: State;
  nl: Trajectory | null;
  li: Trajectory | null;
  /** Playback horizon: covers every shown run plus the fall animation. */
  horizon: number;
  feedback: Feedback | null;
}

export function paramsOf(c: Config): Params {
  return makeParams({ M: c.M, L: c.L, m: c.m, g: c.g });
}

export function x0Of(c: Config): State {
  return [c.r0, c.rd0, c.th0deg * DEG, c.thd0deg * DEG];
}

export function runConfig(c: Config): SimResult {
  const params = paramsOf(c);
  const x0 = x0Of(c);
  const feedback: Feedback | null = c.ctrl ? { K: c.K, tauMax: c.tauMax } : null;
  const input = makeInputFn({
    tau: c.tau,
    disturbance: {
      mode: c.distMode,
      amplitude: c.distAmp,
      start: c.distStart,
      duration: c.distDur,
    },
    feedback,
  });
  const nl =
    c.model !== 'linear' ? simulate({ model: 'nonlinear', x0, params, input, tEnd: c.tEnd }) : null;
  const li =
    c.model !== 'nonlinear' ? simulate({ model: 'linear', x0, params, input, tEnd: c.tEnd }) : null;
  let horizon = 0;
  for (const tr of [nl, li]) {
    if (!tr) continue;
    const h = tr.tFall !== null ? tr.tFall + FALL_ANIM_S : tr.tStop;
    horizon = Math.max(horizon, h, tr.tStop);
  }
  horizon = Math.max(horizon, 0.05);
  return { params, x0, nl, li, horizon, feedback };
}
