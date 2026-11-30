/** Sign / convention tests, brief section 9. */
import { describe, expect, it } from 'vitest';
import { fNonlinear, makeInputFn, simulate, type State } from '../src/physics';
import { makeView, worldToScreen } from '../src/render/transform';
import { P, run } from './helpers';

describe('sign conventions', () => {
  it('slider at r = 0.4: r increases and θ goes negative in the first 50 ms', () => {
    const tr = run('nonlinear', [0.4, 0, 0, 0], { tEnd: 0.05 });
    const last = tr.n - 1;
    expect(tr.t[last]).toBeCloseTo(0.05, 9);
    expect(tr.r[last]).toBeGreaterThan(0.4);
    expect(tr.th[last]).toBeLessThan(0);
    for (let i = 1; i < tr.n; i++) expect(tr.th[i]).toBeLessThan(0);
  });

  it('positive τ at rest at the origin: θ goes positive, then r goes negative', () => {
    const tr = simulate({
      model: 'nonlinear',
      x0: [0, 0, 0, 0],
      params: P,
      input: makeInputFn({
        tau: 0.05,
        disturbance: { mode: 'off', amplitude: 0, start: 0, duration: 0 },
      }),
      tEnd: 0.3,
    });
    const iTh = Array.from(tr.th.subarray(0, tr.n)).findIndex((v) => v > 0);
    const iR = Array.from(tr.r.subarray(0, tr.n)).findIndex((v) => v !== 0);
    expect(iTh).toBeGreaterThan(0);
    expect(iR).toBeGreaterThanOrEqual(iTh);
    expect(tr.r[iR]).toBeLessThan(0);
    expect(tr.r[tr.n - 1]).toBeLessThan(0);
    expect(tr.th[tr.n - 1]).toBeGreaterThan(0);
  });

  it('positive F_d with everything else 0 gives r̈ > 0 at t = 0', () => {
    const x: State = [0, 0, 0, 0];
    const xd = fNonlinear(x, { tau: 0, Fd: 1 }, P);
    expect(xd[1]).toBeGreaterThan(0);
  });

  it('world-to-screen: θ = +10° draws the right end higher (smaller canvas y)', () => {
    const view = makeView(800, 400, P.L);
    const th = (10 * Math.PI) / 180;
    const half = P.L / 2;
    const right = worldToScreen(view, half * Math.cos(th), half * Math.sin(th));
    const left = worldToScreen(view, -half * Math.cos(th), -half * Math.sin(th));
    expect(right.y).toBeLessThan(left.y);
    expect(right.x).toBeGreaterThan(left.x);
  });
});
