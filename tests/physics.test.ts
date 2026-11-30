/**
 * Acceptance tests, brief section 9 (T1–T14). Default parameters unless stated.
 */
import { describe, expect, it } from 'vitest';
import {
  DEMO_FEEDBACK,
  eigenvalues,
  makeInputFn,
  makeParams,
  matA,
  NO_DISTURBANCE,
  omega0,
  simulate,
  type State,
} from '../src/physics';
import { expectRel, P, run } from './helpers';

const X04: State = [0.4, 0, 0, 0];

describe('T1–T4: default release from r0 = 0.4 m', () => {
  const nl = run('nonlinear', X04);
  const li = run('linear', X04);

  it('T1 nonlinear leaves at r = +0.5 at t = 0.465 s', () => {
    expect(nl.stopReason).toBe('fall');
    expect(nl.xFall![0]).toBeCloseTo(0.5, 12);
    expect(nl.tFall!).toBeGreaterThan(0.465 - 0.002);
    expect(nl.tFall!).toBeLessThan(0.465 + 0.002);
  });

  it('T2 linear leaves at t = 0.477 s', () => {
    expect(li.stopReason).toBe('fall');
    expect(li.xFall![0]).toBeCloseTo(0.5, 12);
    expect(Math.abs(li.tFall! - 0.477)).toBeLessThanOrEqual(0.002);
  });

  it('T3 nonlinear state at tFall', () => {
    const [, rd, th, thd] = nl.xFall!;
    expectRel(rd, 0.859, 0.02);
    expectRel(th, -0.42, 0.02);
    expectRel(thd, -1.736, 0.02);
    expect((th * 180) / Math.PI).toBeCloseTo(-24.1, 0);
  });

  it('T4 linear state at tFall', () => {
    const [, rd, th, thd] = li.xFall!;
    expectRel(rd, 0.842, 0.02);
    expectRel(th, -0.545, 0.02);
    expectRel(thd, -2.358, 0.02);
    expect((th * 180) / Math.PI).toBeCloseTo(-31.2, 0);
  });
});

describe('T5–T6: other initial positions', () => {
  it.each([
    [0.1, 0.938, 0.942],
    [0.2, 0.735, 0.743],
  ])('r0 = %f → nonlinear %f s, linear %f s', (r0, tNl, tLi) => {
    const nl = run('nonlinear', [r0, 0, 0, 0]);
    const li = run('linear', [r0, 0, 0, 0]);
    expect(Math.abs(nl.tFall! - tNl)).toBeLessThanOrEqual(0.003);
    expect(Math.abs(li.tFall! - tLi)).toBeLessThanOrEqual(0.003);
  });
});

describe('T7: mirror symmetry', () => {
  it.each(['nonlinear', 'linear'] as const)('%s: r0 = −0.4 mirrors r0 = +0.4', (model) => {
    const pos = run(model, X04);
    const neg = run(model, [-0.4, 0, 0, 0]);
    expect(neg.xFall![0]).toBeCloseTo(-0.5, 12);
    expect(neg.tFall!).toBeCloseTo(pos.tFall!, 12);
    expect(neg.xFall![2]).toBeGreaterThan(0);
    for (let k = 0; k < 4; k++) expect(neg.xFall![k]).toBeCloseTo(-pos.xFall![k], 10);
  });
});

describe('T8: linear model matches the closed form', () => {
  it('r(t) = r0·½·(cosh ω₀t + cos ω₀t) within 1e-6 m on [0, 0.45]', () => {
    const r0 = 0.4;
    const w = omega0(P);
    const li = run('linear', [r0, 0, 0, 0]);
    let maxErr = 0;
    for (let i = 0; i < li.n && li.t[i] <= 0.45 + 1e-12; i++) {
      const t = li.t[i];
      const exact = r0 * 0.5 * (Math.cosh(w * t) + Math.cos(w * t));
      maxErr = Math.max(maxErr, Math.abs(li.r[i] - exact));
    }
    expect(maxErr).toBeLessThan(1e-6);
  });
});

describe('T9: open-loop poles', () => {
  it('ω₀ = (m·g²/J)^(1/4) = 3.2782', () => {
    expect(omega0(P)).toBeCloseTo(3.2782, 3);
  });

  it('eigenvalues of A are ±ω₀ and ±jω₀', () => {
    const A = matA(P);
    expect(A[1][2]).toBeCloseTo(-9.81, 12);
    expect(A[3][0]).toBeCloseTo(-11.772, 9);
    const eig = eigenvalues(A);
    const w = 3.2782;
    const want = [
      { re: w, im: 0 },
      { re: -w, im: 0 },
      { re: 0, im: w },
      { re: 0, im: -w },
    ];
    for (const target of want) {
      const hit = eig.some(
        (e) => Math.abs(e.re - target.re) < 1e-3 && Math.abs(e.im - target.im) < 1e-3,
      );
      expect(hit, `missing eigenvalue ${target.re}+${target.im}j in ${JSON.stringify(eig)}`).toBe(
        true,
      );
    }
  });
});

describe('T10: balanced at the origin', () => {
  it.each(['nonlinear', 'linear'] as const)('%s: nothing moves for 5 s', (model) => {
    const tr = run(model, [0, 0, 0, 0], { tEnd: 5 });
    expect(tr.stopReason).toBe('end');
    expect(tr.tStop).toBeCloseTo(5, 9);
    for (let i = 0; i < tr.n; i++) {
      expect(tr.r[i]).toBe(0);
      expect(tr.rd[i]).toBe(0);
      expect(tr.th[i]).toBe(0);
      expect(tr.thd[i]).toBe(0);
    }
  });
});

describe('T11: holding torque equilibrium', () => {
  it('r = 0.3 with τ = m·g·0.3 stays put for 3 s', () => {
    const tau = P.m * P.g * 0.3;
    expect(tau).toBeCloseTo(0.2943, 12);
    const x0: State = [0.3, 0, 0, 0];
    const tr = run('nonlinear', x0, { tau, tEnd: 3 });
    expect(tr.stopReason).toBe('end');
    expect(tr.tFall).toBeNull();
    let maxDev = 0;
    for (let i = 0; i < tr.n; i++) {
      maxDev = Math.max(
        maxDev,
        Math.abs(tr.r[i] - 0.3),
        Math.abs(tr.rd[i]),
        Math.abs(tr.th[i]),
        Math.abs(tr.thd[i]),
      );
    }
    expect(maxDev).toBeLessThan(1e-9);
  });
});

describe('T12: energy conservation', () => {
  it('E is constant to < 1e-9 J until tFall (integrated steps)', () => {
    const tr = run('nonlinear', X04);
    // The last sample is the linearly interpolated crossing point, which is not
    // an RK4 solution point; check every integrated step before it.
    let maxDrift = 0;
    for (let i = 0; i < tr.n - 1; i++) maxDrift = Math.max(maxDrift, Math.abs(tr.E[i] - tr.E[0]));
    expect(tr.t[tr.n - 2]).toBeCloseTo(0.465, 3);
    expect(maxDrift).toBeLessThan(1e-9);
  });
});

describe('T13: derived inertia and fall threshold', () => {
  it('M = 2, L = 1.5 → J = 0.375', () => {
    expect(makeParams({ M: 2, L: 1.5, m: 0.1, g: 9.81 }).J).toBeCloseTo(0.375, 12);
  });

  it('changing L moves the fall-off threshold to L/2', () => {
    const p = makeParams({ M: 1, L: 2, m: 0.1, g: 9.81 });
    const tr = run('nonlinear', X04, { params: p });
    expect(tr.stopReason).toBe('fall');
    expect(tr.xFall![0]).toBeCloseTo(1.0, 12);
    // Still on the beam when it passes the old threshold of 0.5 m.
    const iPast = Array.from(tr.r.subarray(0, tr.n)).findIndex((r) => r > 0.5);
    expect(iPast).toBeGreaterThan(0);
    expect(tr.t[iPast]).toBeLessThan(tr.tFall!);
  });
});

describe('T14 (optional): demo LQR controller', () => {
  it('keeps the slider on the beam and settles within 5 s', () => {
    const tr = simulate({
      model: 'nonlinear',
      x0: X04,
      params: P,
      input: makeInputFn({ tau: 0, disturbance: NO_DISTURBANCE, feedback: DEMO_FEEDBACK }),
      tEnd: 5,
    });
    expect(tr.stopReason).toBe('end');
    expect(tr.tFall).toBeNull();
    let maxR = 0;
    let maxTau = 0;
    for (let i = 0; i < tr.n; i++) {
      maxR = Math.max(maxR, Math.abs(tr.r[i]));
      maxTau = Math.max(maxTau, Math.abs(tr.tau[i]));
    }
    expect(maxR).toBeLessThan(0.41);
    expect(maxTau).toBeLessThanOrEqual(DEMO_FEEDBACK.tauMax);
    expect(Math.abs(tr.r[tr.n - 1])).toBeLessThan(1e-3);
  });
});
