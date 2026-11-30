/**
 * Info panel: equations, live J / ω₀ / poles with a mini s-plane,
 * the instability explanation, a linearisation-quality hint and an
 * energy-conservation badge.
 */
import {
  eigenvalues,
  matA,
  matB,
  omega0,
  openLoopPoles,
  type Complex,
  type State,
} from '../physics';
import type { SimResult } from '../sim';
import type { Config } from '../state/store';
import { el, fmt } from './dom';

const SVGNS = 'http://www.w3.org/2000/svg';

export const INSTABILITY_TEXT =
  "The slider's weight tilts the beam towards itself, and the tilt makes it slide further the same way. That positive feedback is the pole at +ω₀ in the right half-plane.";

function fmtPole(p: Complex): string {
  if (p.im === 0) return fmt(p.re, 4);
  if (p.re === 0) return `${p.im < 0 ? '−' : '+'}${Math.abs(p.im).toFixed(4)}j`;
  return `${fmt(p.re, 3)} ${p.im < 0 ? '−' : '+'} ${Math.abs(p.im).toFixed(3)}j`;
}

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function drawSPlane(host: SVGSVGElement, open: Complex[], closed: Complex[] | null) {
  host.replaceChildren();
  const W = 220;
  const H = 150;
  const all = [...open, ...(closed ?? [])];
  const span = Math.max(1, ...all.map((p) => Math.max(Math.abs(p.re), Math.abs(p.im)))) * 1.25;
  const sx = (re: number) => W / 2 + (re / span) * (W / 2 - 10);
  const sy = (im: number) => H / 2 - (im / span) * (H / 2 - 10);
  // Right half-plane tint.
  host.append(svg('rect', { x: W / 2, y: 0, width: W / 2, height: H, class: 'rhp' }));
  host.append(svg('line', { x1: 0, y1: H / 2, x2: W, y2: H / 2, class: 'axis' }));
  host.append(svg('line', { x1: W / 2, y1: 0, x2: W / 2, y2: H, class: 'axis' }));
  const t1 = svg('text', { x: W - 4, y: H / 2 - 4, class: 'ax-label', 'text-anchor': 'end' });
  t1.textContent = 'Re';
  const t2 = svg('text', { x: W / 2 + 4, y: 11, class: 'ax-label' });
  t2.textContent = 'Im';
  host.append(t1, t2);
  const s = 5;
  for (const p of open) {
    const x = sx(p.re);
    const y = sy(p.im);
    const cls = p.re > 1e-9 ? 'pole unstable' : 'pole';
    host.append(
      svg('path', {
        d: `M${x - s},${y - s}L${x + s},${y + s}M${x - s},${y + s}L${x + s},${y - s}`,
        class: cls,
      }),
    );
  }
  for (const p of closed ?? []) {
    host.append(svg('circle', { cx: sx(p.re), cy: sy(p.im), r: 4.5, class: 'pole closed' }));
  }
}

export interface InfoPanel {
  update: (sim: SimResult, c: Config) => void;
  live: (x: State | null, L: number) => void;
}

export function buildInfo(root: HTMLElement): InfoPanel {
  const jOut = el('output');
  const wOut = el('output');
  const polesOut = el('output', { class: 'poles' });
  const clOut = el('p', { class: 'hint' });
  const tfOut = el('div', { class: 'eq small' });
  const energyOut = el('p', { class: 'badge-line' });
  const plane = svg('svg', {
    viewBox: '0 0 220 150',
    class: 'splane',
    role: 'img',
    'aria-label': 'Pole locations in the s-plane',
  });
  const hint = el('p', { class: 'lin-hint', role: 'status', 'aria-live': 'polite' });

  const body = el(
    'div',
    { class: 'section-body info-body' },
    el('p', { class: 'why' }, INSTABILITY_TEXT),
    el(
      'div',
      { class: 'kv' },
      el('span', { text: 'J = M·L²/12' }),
      el('span', {}, jOut, ' kg·m²'),
      el('span', { text: 'ω₀ = (m·g²/J)^¼' }),
      el('span', {}, wOut, ' rad/s'),
      el('span', { text: 'Open-loop poles' }),
      polesOut,
    ),
    plane,
    el(
      'p',
      { class: 'legend-line' },
      el('span', { class: 'x-mark', text: '×' }),
      ' open loop ',
      el('span', { class: 'x-mark bad', text: '×' }),
      ' unstable (RHP) ',
      el('span', { class: 'o-mark', text: '○' }),
      ' demo closed loop',
    ),
    clOut,
    hint,
    energyOut,
    el('h3', { text: 'Nonlinear model' }),
    el(
      'div',
      { class: 'eq' },
      'r̈ = r·θ̇² − g·sin θ + F_d/m',
      el('br'),
      'θ̈ = (τ − 2·m·r·ṙ·θ̇ − m·g·r·cos θ) / (J + m·r²)',
    ),
    el(
      'ul',
      { class: 'terms' },
      el(
        'li',
        {},
        el('b', { text: 'r·θ̇²' }),
        ': centrifugal. A spinning beam flings the slider outward.',
      ),
      el(
        'li',
        {},
        el('b', { text: '−g·sin θ' }),
        ': gravity along the tilted beam. Right end up (θ > 0) pushes the slider left.',
      ),
      el(
        'li',
        {},
        el('b', { text: '−m·g·r·cos θ' }),
        ': the slider’s weight on lever arm r·cos θ. Slider on the right tips the right end down.',
      ),
      el(
        'li',
        {},
        el('b', { text: '−2·m·r·ṙ·θ̇' }),
        ': Coriolis. Angular momentum (J + m·r²)·θ̇ changes as r changes.',
      ),
      el(
        'li',
        {},
        el('b', { text: 'J + m·r²' }),
        ': total inertia felt by the motor; grows as the slider moves out.',
      ),
      el(
        'li',
        {},
        'τ never appears in the r equation: the motor can only move the slider by tilting the beam.',
      ),
    ),
    el('h3', { text: 'Linear model (about r = 0, θ = 0, τ = 0)' }),
    el('div', { class: 'eq' }, 'r̈ = −g·θ + F_d/m', el('br'), 'θ̈ = (τ − m·g·r) / J'),
    el('h3', { text: 'Transfer functions' }),
    tfOut,
  );
  const details = el(
    'details',
    { class: 'section info' },
    el('summary', {}, el('span', { text: 'Model, poles & equations' })),
    body,
  );
  root.append(details);

  return {
    update(sim, c) {
      const p = sim.params;
      jOut.textContent = p.J.toFixed(5);
      const w = omega0(p);
      wOut.textContent = w.toFixed(4);
      const open = openLoopPoles(p);
      polesOut.textContent = open.map(fmtPole).join(',  ');
      let closed: Complex[] | null = null;
      if (sim.feedback) {
        const A = matA(p);
        const B = matB(p);
        const K = sim.feedback.K;
        const Acl = A.map((row, i) => row.map((v, j) => v - B[i][0] * K[j]));
        closed = eigenvalues(Acl);
        const stable = closed.every((q) => q.re < 0);
        clOut.textContent = `Demo closed-loop linear poles: ${closed.map(fmtPole).join(', ')}${stable ? '' : ' (unstable!)'}`;
      } else {
        clOut.textContent = '';
      }
      drawSPlane(plane, open, closed);
      const gJ = p.g / p.J;
      const a0 = (p.m * p.g * p.g) / p.J;
      tfOut.innerHTML =
        `R/T = −g / (J·s⁴ − m·g²) = −${gJ.toFixed(2)} / (s⁴ − ${a0.toFixed(2)})<br>` +
        `Θ/T = s² / (J·s⁴ − m·g²) = ${(1 / p.J).toFixed(3)}·s² / (s⁴ − ${a0.toFixed(2)})`;

      // Energy badge: only meaningful for the unforced nonlinear model.
      const unforced = c.tau === 0 && c.distMode === 'off' && !c.ctrl;
      if (sim.nl && unforced) {
        const tr = sim.nl;
        const last = tr.tFall !== null ? tr.n - 1 : tr.n; // skip interpolated crossing
        let drift = 0;
        for (let i = 0; i < last; i++) drift = Math.max(drift, Math.abs(tr.E[i] - tr.E[0]));
        const ok = drift < 1e-9;
        energyOut.className = `badge-line ${ok ? 'ok' : 'warn'}`;
        energyOut.textContent = `${ok ? '✓' : '!'} Energy drift ${drift.toExponential(1)} J (RK4, dt = 1 ms)`;
      } else {
        energyOut.className = 'badge-line muted';
        energyOut.textContent = sim.nl
          ? 'Energy check off: inputs or controller are doing work.'
          : 'Energy check applies to the nonlinear model.';
      }
    },
    live(x, L) {
      if (!x) {
        hint.textContent = '';
        hint.className = 'lin-hint';
        return;
      }
      const thDeg = Math.abs((x[2] * 180) / Math.PI);
      const rFrac = Math.abs(x[0]) / L;
      const drifting = thDeg > 10 || rFrac > 0.2;
      hint.className = `lin-hint ${drifting ? 'warn' : 'ok'}`;
      hint.textContent = drifting
        ? `Linear model drifting: ${thDeg > 10 ? `|θ| = ${thDeg.toFixed(1)}° > 10°` : ''}${thDeg > 10 && rFrac > 0.2 ? ', ' : ''}${rFrac > 0.2 ? `|r| = ${(rFrac * 100).toFixed(0)} % of L > 20 %` : ''}.`
        : 'Linearisation good here: |θ| ≤ 10° and |r| ≤ 0.2·L.';
    },
  };
}
