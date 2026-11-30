/**
 * Small, dependency-free linear algebra helpers for 4×4 systems:
 * characteristic polynomial (Faddeev–LeVerrier) and polynomial roots
 * (Durand–Kerner). Used for the pole read-outs and tests.
 */
import type { Matrix } from './model';

export interface Complex {
  re: number;
  im: number;
}

function matMul(a: Matrix, b: Matrix): Matrix {
  const n = a.length;
  const out: Matrix = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++)
    for (let k = 0; k < n; k++) {
      const aik = a[i][k];
      if (aik === 0) continue;
      for (let j = 0; j < n; j++) out[i][j] += aik * b[k][j];
    }
  return out;
}

/**
 * Monic characteristic polynomial det(sI − A) as coefficients
 * [1, c1, c2, …, cn] (highest power first).
 */
export function charPoly(A: Matrix): number[] {
  const n = A.length;
  const coeffs = [1];
  let M: Matrix = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let k = 1; k <= n; k++) {
    // M_k = A·M_{k−1} + c_{k−1}·I
    const AM = matMul(A, M);
    const ck1 = coeffs[k - 1];
    for (let i = 0; i < n; i++) AM[i][i] += ck1;
    M = AM;
    const AMk = matMul(A, M);
    let trace = 0;
    for (let i = 0; i < n; i++) trace += AMk[i][i];
    coeffs.push(-trace / k);
  }
  return coeffs;
}

/** Roots of a polynomial given highest power first (Durand–Kerner iteration). */
export function polyRoots(coeffs: number[]): Complex[] {
  const lead = coeffs[0];
  const a = coeffs.map((c) => c / lead);
  const n = a.length - 1;
  if (n < 1) return [];
  // Initial guesses on a circle bounded by the Cauchy radius.
  let radius = 0;
  for (let i = 1; i <= n; i++) radius = Math.max(radius, Math.abs(a[i]));
  radius = 1 + radius;
  const re = new Array<number>(n);
  const im = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const ang = (2 * Math.PI * i) / n + 0.4;
    re[i] = radius * Math.cos(ang);
    im[i] = radius * Math.sin(ang);
  }
  for (let iter = 0; iter < 2000; iter++) {
    let maxDelta = 0;
    for (let i = 0; i < n; i++) {
      // p(z_i) via Horner
      let pr = 1;
      let pi = 0;
      for (let k = 1; k <= n; k++) {
        const nr = pr * re[i] - pi * im[i] + a[k];
        const ni = pr * im[i] + pi * re[i];
        pr = nr;
        pi = ni;
      }
      // ∏_{j≠i} (z_i − z_j)
      let dr = 1;
      let di = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const xr = re[i] - re[j];
        const xi = im[i] - im[j];
        const nr = dr * xr - di * xi;
        const ni = dr * xi + di * xr;
        dr = nr;
        di = ni;
      }
      const den = dr * dr + di * di || 1e-300;
      const qr = (pr * dr + pi * di) / den;
      const qi = (pi * dr - pr * di) / den;
      re[i] -= qr;
      im[i] -= qi;
      maxDelta = Math.max(maxDelta, Math.hypot(qr, qi));
    }
    if (maxDelta < 1e-14 * radius) break;
  }
  const roots = re.map((r, i) => ({
    re: Math.abs(r) < 1e-10 * radius ? 0 : r,
    im: Math.abs(im[i]) < 1e-10 * radius ? 0 : im[i],
  }));
  return roots.sort((p, q) => q.re - p.re || q.im - p.im);
}

/** Eigenvalues of a square matrix (small n only). */
export function eigenvalues(A: Matrix): Complex[] {
  return polyRoots(charPoly(A));
}
