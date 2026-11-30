/**
 * Playback bar (play/pause, reset, frame step, scrubber, speed) and the
 * compact live read-out of t, r, θ, ṙ, θ̇.
 */
import { sampleAt, type State } from '../physics';
import type { SimResult } from '../sim';
import { el, fmt } from './dom';

export interface PlaybackHandlers {
  toggle: () => void;
  reset: () => void;
  step: (dir: 1 | -1, big: boolean) => void;
  scrubStart: () => void;
  scrub: (t: number) => void;
  scrubEnd: () => void;
  speed: (v: number) => void;
}

export const SPEEDS = [0.1, 0.25, 0.5, 1, 2];

const ICON_PLAY =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
const ICON_PAUSE =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>';
const ICON_RESET =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5a7 7 0 1 1-6.6 4.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4 4v6h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_BACK =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_FWD =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export class PlaybackBar {
  private playBtn: HTMLButtonElement;
  private scrub: HTMLInputElement;
  private timeOut: HTMLElement;
  private speedSel: HTMLSelectElement;
  private horizon = 1;

  constructor(root: HTMLElement, h: PlaybackHandlers) {
    this.playBtn = el('button', {
      type: 'button',
      class: 'btn icon primary',
      'aria-label': 'Play (space)',
      title: 'Play / pause (space)',
      html: ICON_PLAY,
    });
    this.playBtn.addEventListener('click', h.toggle);
    const reset = el('button', {
      type: 'button',
      class: 'btn icon',
      'aria-label': 'Reset to t = 0 (R)',
      title: 'Reset (R)',
      html: ICON_RESET,
    });
    reset.addEventListener('click', h.reset);
    const back = el('button', {
      type: 'button',
      class: 'btn icon',
      'aria-label': 'Step back (←)',
      title: 'Step back (←, shift for 50 ms)',
      html: ICON_BACK,
    });
    back.addEventListener('click', (e) => h.step(-1, e.shiftKey));
    const fwd = el('button', {
      type: 'button',
      class: 'btn icon',
      'aria-label': 'Step forward (→)',
      title: 'Step forward (→, shift for 50 ms)',
      html: ICON_FWD,
    });
    fwd.addEventListener('click', (e) => h.step(1, e.shiftKey));

    this.scrub = el('input', {
      type: 'range',
      min: 0,
      max: 1,
      step: 0.001,
      value: 0,
      class: 'scrubber',
      'aria-label': 'Time scrubber',
    });
    this.scrub.addEventListener('pointerdown', h.scrubStart);
    this.scrub.addEventListener('focus', h.scrubStart);
    this.scrub.addEventListener('input', () => h.scrub(Number(this.scrub.value)));
    this.scrub.addEventListener('pointerup', h.scrubEnd);
    this.scrub.addEventListener('blur', h.scrubEnd);

    this.timeOut = el('output', { class: 'time', 'aria-live': 'off' });

    this.speedSel = el(
      'select',
      { class: 'select speed', 'aria-label': 'Playback speed', title: 'Playback speed' },
      ...SPEEDS.map((s) => el('option', { value: String(s), text: `${s}×` })),
    );
    this.speedSel.addEventListener('change', () => h.speed(Number(this.speedSel.value)));
    const speedWrap = el(
      'label',
      { class: 'speed-wrap' },
      el('span', { class: 'speed-label', text: 'Speed' }),
      this.speedSel,
    );

    root.append(
      el('div', { class: 'pb-buttons' }, this.playBtn, reset, back, fwd),
      el('div', { class: 'pb-scrub' }, this.scrub, this.timeOut),
      speedWrap,
    );
  }

  setHorizon(h: number): void {
    this.horizon = h;
    this.scrub.max = String(h);
  }

  setTime(t: number, playing: boolean): void {
    this.scrub.value = String(t);
    this.timeOut.textContent = `${t.toFixed(3)} / ${this.horizon.toFixed(3)} s`;
    const label = playing ? 'Pause (space)' : 'Play (space)';
    if (this.playBtn.getAttribute('aria-label') !== label) {
      this.playBtn.setAttribute('aria-label', label);
      this.playBtn.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
      this.playBtn.setAttribute('aria-pressed', String(playing));
    }
  }

  setSpeed(v: number): void {
    this.speedSel.value = String(v);
    this.speedSel.parentElement!.classList.toggle('slow', v < 1);
  }
}

const DEG = 180 / Math.PI;

export function buildReadout(root: HTMLElement): (sim: SimResult, t: number, x0: State) => void {
  const head = el(
    'div',
    { class: 'ro-row ro-head' },
    el('span', { text: '' }),
    el('span', { text: 'r (m)' }),
    el('span', { text: 'θ (°)' }),
    el('span', { text: 'ṙ (m/s)' }),
    el('span', { text: 'θ̇ (°/s)' }),
  );
  const mkRow = (cls: string, label: string) => {
    const cells = [0, 1, 2, 3].map(() => el('span', { class: 'v' }));
    const row = el(
      'div',
      { class: `ro-row ${cls}` },
      el('span', { class: 'ro-name' }, el('i', { class: 'dot' }), label),
      ...cells,
    );
    return { row, cells };
  };
  const nl = mkRow('nl', 'Nonlinear');
  const li = mkRow('li', 'Linear');
  root.append(head, nl.row, li.row);

  return (sim, t, x0) => {
    const fill = (r: typeof nl, x: State) => {
      r.cells[0].textContent = fmt(x[0], 3);
      r.cells[1].textContent = fmt(x[2] * DEG, 2);
      r.cells[2].textContent = fmt(x[1], 3);
      r.cells[3].textContent = fmt(x[3] * DEG, 1);
    };
    nl.row.hidden = !sim.nl;
    li.row.hidden = !sim.li;
    if (sim.nl) fill(nl, t === 0 ? x0 : sampleAt(sim.nl, t));
    if (sim.li) fill(li, t === 0 ? x0 : sampleAt(sim.li, t));
  };
}
