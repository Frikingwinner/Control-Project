/**
 * Wires the store, physics, renderer, plots and UI together.
 */
import './styles/main.css';
import { sampleAt, type State, type Trajectory } from './physics';
import { Plots } from './render/plots';
import { bodyAt, Scene, type BodyFrame, type Palette } from './render/scene';
import { FALL_ANIM_S, runConfig, x0Of, type SimResult } from './sim';
import { decodeConfig, encodeConfig, physicsChanged, Store, type Config } from './state/store';
import { buildControls } from './ui/controls';
import { el } from './ui/dom';
import { buildInfo } from './ui/info';
import { buildReadout, PlaybackBar } from './ui/playback';

const $ = <T extends HTMLElement>(sel: string) => {
  const e = document.querySelector<T>(sel);
  if (!e) throw new Error(`Missing element ${sel}`);
  return e;
};

// ---------- Theme ----------
const THEME_KEY = 'sb-theme';
function storedTheme(): 'dark' | 'light' | null {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'dark' || v === 'light' ? v : null;
  } catch {
    return null;
  }
}
function effectiveTheme(): 'dark' | 'light' {
  const s = document.documentElement.dataset.theme;
  if (s === 'dark' || s === 'light') return s;
  return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}
function applyTheme(t: 'dark' | 'light' | null) {
  if (t) document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}
applyTheme(storedTheme());

function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    bg: v('--scene-bg'),
    grid: v('--grid'),
    ink: v('--ink'),
    muted: v('--muted'),
    nl: v('--nl'),
    li: v('--li'),
    danger: v('--danger'),
    beam1: v('--beam-1'),
    beam2: v('--beam-2'),
    stand: v('--stand'),
    sliderInk: v('--slider-ink'),
  };
}

// ---------- State ----------
const store = new Store(decodeConfig(location.search));
let sim: SimResult = runConfig(store.get());
let t = 0;
let playing = false;
let scrubbing = false;
let dirty = true;
let palette = readPalette();

// ---------- DOM ----------
const canvas = $<HTMLCanvasElement>('#scene');
const sceneWrap = $('#scene-wrap');
const badges = $('#badges');
const sceneHint = $('#scene-hint');
const scene = new Scene(canvas, palette);
const plots = new Plots($('#plots'), palette, (time) => seek(time));
const playback = new PlaybackBar($('#playback'), {
  toggle: () => togglePlay(),
  reset: () => resetPlayback(),
  step: (dir, big) => stepFrame(dir, big),
  scrubStart: () => {
    scrubbing = true;
    playing = false;
  },
  scrub: (time) => seek(time),
  scrubEnd: () => {
    scrubbing = false;
  },
  speed: (v) => store.set({ speed: v }),
});
const readout = buildReadout($('#readout'));
const info = buildInfo($('#info'));
const wide = matchMedia('(min-width: 960px)').matches;
const syncControls = buildControls($('#controls'), store, wide);

function showTauPlot(c: Config): boolean {
  return c.ctrl || c.tau !== 0;
}

function applySim() {
  const c = store.get();
  playback.setHorizon(sim.horizon);
  plots.setData(sim, showTauPlot(c));
  info.update(sim, c);
  t = Math.min(t, sim.horizon);
  dirty = true;
}

let recomputeTimer = 0;
function scheduleRecompute() {
  window.clearTimeout(recomputeTimer);
  recomputeTimer = window.setTimeout(() => {
    sim = runConfig(store.get());
    if (!scrubbing) t = 0;
    applySim();
  }, 50);
}

let urlTimer = 0;
function scheduleUrl() {
  window.clearTimeout(urlTimer);
  urlTimer = window.setTimeout(() => {
    const q = encodeConfig(store.get());
    history.replaceState(null, '', q ? `?${q}` : location.pathname);
  }, 250);
}

let lastL = store.get().L;
store.subscribe((c, prev) => {
  syncControls(c);
  playback.setSpeed(c.speed);
  scheduleUrl();
  if (c.L !== lastL) {
    lastL = c.L;
    scene.resize(c.L);
  }
  if (physicsChanged(prev, c)) scheduleRecompute();
  dirty = true;
});

// ---------- Playback ----------
function togglePlay() {
  if (!playing && t >= sim.horizon - 1e-9) t = 0;
  playing = !playing;
  dirty = true;
}
function resetPlayback() {
  playing = false;
  t = 0;
  dirty = true;
}
function seek(time: number) {
  playing = false;
  t = Math.max(0, Math.min(sim.horizon, time));
  dirty = true;
}
function stepFrame(dir: 1 | -1, big: boolean) {
  seek(t + dir * (big ? 0.05 : 0.005));
}

// ---------- Badges ----------
let badgeKey = '';
function updateBadges() {
  const items: { cls: string; text: string }[] = [];
  const falls = [
    ['Nonlinear', sim.nl],
    ['Linear', sim.li],
  ].filter((x): x is [string, Trajectory] => !!x[1]);
  const fallen = falls.filter(([, tr]) => tr.tFall !== null);
  if (fallen.some(([, tr]) => t >= tr.tFall!)) {
    const text =
      falls.length === 1
        ? `Slider left the beam at t = ${fallen[0][1].tFall!.toFixed(3)} s`
        : `Slider left the beam · ${falls
            .map(
              ([n, tr]) => `${n} ${tr.tFall !== null ? `${tr.tFall.toFixed(3)} s` : 'stayed on'}`,
            )
            .join(' · ')}`;
    items.push({ cls: 'danger', text });
  }
  for (const [name, tr] of falls) {
    if (t < tr.tStop - 1e-9) continue;
    if (tr.stopReason === 'pastVertical')
      items.push({
        cls: 'warn',
        text: `${name}: beam past vertical at t = ${tr.tStop.toFixed(3)} s, model no longer meaningful`,
      });
    if (tr.stopReason === 'nonFinite')
      items.push({
        cls: 'warn',
        text: `${name}: numerical blow-up at t = ${tr.tStop.toFixed(3)} s`,
      });
  }
  if (
    fallen.length === 0 &&
    t >= sim.horizon - 1e-9 &&
    falls.every(([, tr]) => tr.stopReason === 'end')
  )
    items.push({ cls: 'ok', text: `Slider stayed on the beam for ${sim.horizon.toFixed(1)} s` });
  if (store.get().ctrl) items.push({ cls: 'demo', text: 'Demo controller on' });
  const key = items.map((i) => i.cls + i.text).join('|');
  if (key === badgeKey) return;
  badgeKey = key;
  badges.replaceChildren(...items.map((i) => el('div', { class: `badge ${i.cls}`, text: i.text })));
}

// ---------- Rendering ----------
function bodyFromState(x: State, tau: number): BodyFrame {
  return {
    th: x[2],
    r: x[0],
    px: x[0] * Math.cos(x[2]),
    py: x[0] * Math.sin(x[2]),
    alpha: 1,
    fallen: false,
    trail: [],
    tau,
  };
}

let hover: 'slider' | 'end' | null = null;
let dragging: 'slider' | 'end' | null = null;

function render() {
  const c = store.get();
  const editable = !playing && t === 0;
  const x0 = x0Of(c);
  const frame = (tr: Trajectory | null): BodyFrame | null => {
    if (!tr) return null;
    if (editable) return bodyFromState(x0, tr.tau[0]);
    return bodyAt(tr, sim.params, t, FALL_ANIM_S, c.showTrail);
  };
  const nl = frame(sim.nl);
  const li = frame(sim.li);
  scene.draw({
    params: sim.params,
    nl,
    li,
    overlays: {
      trail: c.showTrail,
      gravity: c.showGravity,
      torque: c.showTorque,
      angle: c.showAngle,
    },
    editable,
    hover: dragging ?? hover,
  });
  plots.setTime(t);
  playback.setTime(t, playing);
  readout(sim, t, x0);
  const primary = sim.nl ?? sim.li;
  const stillOn = primary && (primary.tFall === null || t < primary.tFall);
  info.live(primary && stillOn ? (editable ? x0 : sampleAt(primary, t)) : null, sim.params.L);
  sceneHint.hidden = !editable;
  canvas.style.cursor = editable ? (dragging || hover ? 'grab' : 'default') : 'default';
  if (dragging) canvas.style.cursor = 'grabbing';
  updateBadges();
}

let last = performance.now();
function loop(now: number) {
  const dtWall = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (playing) {
    t += dtWall * store.get().speed;
    if (t >= sim.horizon) {
      t = sim.horizon;
      playing = false;
    }
    dirty = true;
  }
  if (dirty) {
    dirty = false;
    render();
  }
  requestAnimationFrame(loop);
}

// ---------- Scene dragging (sets r0 / θ0 while paused at t = 0) ----------
function localPoint(e: PointerEvent) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
canvas.addEventListener('pointermove', (e) => {
  const p = localPoint(e);
  const c = store.get();
  const x0 = x0Of(c);
  if (dragging === 'slider') {
    const r = scene.rFromScreen(p.x, p.y, x0[2]);
    store.set({ r0: Math.round(Math.max(-c.L / 2, Math.min(c.L / 2, r)) * 1000) / 1000 });
    return;
  }
  if (dragging === 'end') {
    const th = (scene.thetaFromScreen(p.x, p.y) * 180) / Math.PI;
    store.set({ th0deg: Math.round(Math.max(-30, Math.min(30, th)) * 10) / 10 });
    return;
  }
  const editable = !playing && t === 0;
  const h = editable ? scene.hitTest(p.x, p.y, x0[0], x0[2], c.L) : null;
  if (h !== hover) {
    hover = h;
    dirty = true;
  }
});
canvas.addEventListener('pointerdown', (e) => {
  const p = localPoint(e);
  const c = store.get();
  const x0 = x0Of(c);
  if (playing || t !== 0) return;
  const h = scene.hitTest(p.x, p.y, x0[0], x0[2], c.L);
  if (!h) return;
  dragging = h;
  canvas.setPointerCapture(e.pointerId);
  e.preventDefault();
  dirty = true;
});
const endDrag = () => {
  if (dragging) {
    dragging = null;
    dirty = true;
  }
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('pointerleave', () => {
  if (!dragging && hover) {
    hover = null;
    dirty = true;
  }
});

// ---------- Keyboard ----------
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement;
  const tag = target.tagName;
  const isText =
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    (tag === 'INPUT' &&
      (target as HTMLInputElement).type !== 'range' &&
      (target as HTMLInputElement).type !== 'checkbox' &&
      (target as HTMLInputElement).type !== 'radio');
  if (isText) return;
  const isRange = tag === 'INPUT' && (target as HTMLInputElement).type === 'range';
  if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'SUMMARY') {
    e.preventDefault();
    togglePlay();
  } else if ((e.key === 'r' || e.key === 'R') && !e.shiftKey) {
    resetPlayback();
  } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !isRange && tag !== 'INPUT') {
    e.preventDefault();
    stepFrame(e.key === 'ArrowRight' ? 1 : -1, e.shiftKey);
  }
});

// ---------- Header actions ----------
const toast = $('#toast');
let toastTimer = 0;
function showToast(msg: string) {
  toast.textContent = msg;
  toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 1800);
}

$('#copy-link').addEventListener('click', async () => {
  const q = encodeConfig(store.get());
  const url = `${location.origin}${location.pathname}${q ? `?${q}` : ''}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast('Link copied');
  } catch {
    window.prompt('Copy this link:', url);
  }
});

$('#export-csv').addEventListener('click', () => {
  const blob = new Blob([toCsv(sim)], { type: 'text/csv' });
  const a = el('a', { href: URL.createObjectURL(blob), download: 'slider-beam-run.csv' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  showToast('CSV downloaded');
});

const themeBtn = $('#theme-toggle');
function syncThemeButton() {
  const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
  themeBtn.setAttribute('aria-label', `Switch to ${next} theme`);
  themeBtn.title = `Switch to ${next} theme`;
  themeBtn.dataset.mode = effectiveTheme();
}
function refreshPalette() {
  palette = readPalette();
  scene.palette = palette;
  plots.setPalette(palette);
  dirty = true;
}
themeBtn.addEventListener('click', () => {
  const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    /* storage unavailable: theme still applies for this visit */
  }
  syncThemeButton();
  refreshPalette();
});
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
  if (!storedTheme()) {
    syncThemeButton();
    refreshPalette();
  }
});
syncThemeButton();

/** CSV of the current run on the integration grid (plus exact crossing rows). */
function toCsv(s: SimResult): string {
  const trs: [string, Trajectory][] = [];
  if (s.nl) trs.push(['nl', s.nl]);
  if (s.li) trs.push(['lin', s.li]);
  const cols = ['r_m', 'rdot_m_s', 'theta_rad', 'thetadot_rad_s', 'tau_Nm', 'Fd_N'];
  const header = ['t_s', ...trs.flatMap(([n]) => cols.map((c) => `${c}_${n}`))];
  const longest = trs.reduce((a, b) => (b[1].tStop > a[1].tStop ? b : a))[1];
  const times = Array.from(longest.t.subarray(0, longest.n));
  for (const [, tr] of trs) if (tr.tFall !== null && tr !== longest) times.push(tr.tFall);
  times.sort((a, b) => a - b);
  const lines = [header.join(',')];
  for (const time of times) {
    const row = [time.toFixed(6)];
    for (const [, tr] of trs) {
      if (time > tr.tStop + 1e-12) {
        row.push('', '', '', '', '', '');
        continue;
      }
      const x = sampleAt(tr, time);
      // Inputs at the nearest stored sample at or before this time.
      let i = Math.min(tr.n - 1, Math.round(time / (tr.t[1] - tr.t[0] || 1)));
      while (i > 0 && tr.t[i] > time + 1e-12) i--;
      row.push(
        ...x.map((v) => v.toPrecision(10)),
        tr.tau[i].toPrecision(10),
        tr.Fd[i].toPrecision(10),
      );
    }
    lines.push(row.join(','));
  }
  return lines.join('\n') + '\n';
}

// ---------- Boot ----------
const ro = new ResizeObserver(() => {
  scene.resize(store.get().L);
  dirty = true;
});
ro.observe(sceneWrap);
scene.resize(store.get().L);
playback.setSpeed(store.get().speed);
applySim();
requestAnimationFrame(loop);
