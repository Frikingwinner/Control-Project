import type { Complex } from './linalg';
import { omega0, type Params } from './types';

/**
 * Analytic open-loop linear poles: roots of J·s⁴ − m·g² = 0,
 * i.e. +ω₀ (unstable), −ω₀, +j·ω₀, −j·ω₀.
 */
export function openLoopPoles(p: Params): Complex[] {
  const w = omega0(p);
  return [
    { re: w, im: 0 },
    { re: 0, im: w },
    { re: 0, im: -w },
    { re: -w, im: 0 },
  ];
}
