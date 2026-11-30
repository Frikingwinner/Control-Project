/**
 * Controls panel: presets, physical parameters, initial conditions,
 * inputs, model, display overlays and the optional demo controller.
 * Every slider is paired with a number input; both stay in sync with the store.
 */
import {
  isDefaultPhysics,
  PRESETS,
  presetConfig,
  round,
  type Config,
  type ModelChoice,
  type Store,
} from '../state/store';
import { beamInertia } from '../physics/types';
import { DEMO_K } from '../physics/controller';
import { decimalsOf, el, fmt, nextId } from './dom';

type Sync = (c: Config) => void;

interface RangeOpts {
  label: string;
  unit: string;
  min: number | ((c: Config) => number);
  max: number | ((c: Config) => number);
  step: number;
  get: (c: Config) => number;
  set: (v: number) => void;
  /** Hard limits for typed values (defaults to min/max). */
  hardMin?: number;
  hardMax?: number;
  hint?: string;
}

function rangeControl(opts: RangeOpts): { node: HTMLElement; sync: Sync } {
  const id = nextId('ctl');
  const range = el('input', {
    type: 'range',
    id,
    step: opts.step,
    'aria-describedby': opts.hint ? `${id}-hint` : undefined,
  });
  const num = el('input', {
    type: 'number',
    step: opts.step,
    inputmode: 'decimal',
    'aria-label': `${opts.label} (${opts.unit})`,
    class: 'num',
  });
  const digits = decimalsOf(opts.step);
  const lim = (v: number | ((c: Config) => number), c: Config) =>
    typeof v === 'function' ? v(c) : v;
  let last: Config | null = null;

  range.addEventListener('input', () => opts.set(Number(range.value)));
  const commit = () => {
    const v = Number(num.value);
    if (num.value === '' || !Number.isFinite(v)) {
      if (last) num.value = opts.get(last).toFixed(digits);
      return;
    }
    const lo = opts.hardMin ?? (last ? lim(opts.min, last) : -Infinity);
    const hi = opts.hardMax ?? (last ? lim(opts.max, last) : Infinity);
    opts.set(Math.min(hi, Math.max(lo, v)));
  };
  num.addEventListener('change', commit);
  num.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commit();
  });

  const node = el(
    'div',
    { class: 'field' },
    el(
      'div',
      { class: 'field-row' },
      el('label', { for: id, text: opts.label }),
      el('span', { class: 'num-wrap' }, num, el('span', { class: 'unit', text: opts.unit })),
    ),
    range,
    opts.hint ? el('p', { class: 'hint', id: `${id}-hint`, text: opts.hint }) : null,
  );

  const sync: Sync = (c) => {
    last = c;
    const lo = lim(opts.min, c);
    const hi = lim(opts.max, c);
    const v = opts.get(c);
    range.min = String(lo);
    range.max = String(hi);
    range.value = String(v);
    num.min = String(opts.hardMin ?? lo);
    num.max = String(opts.hardMax ?? hi);
    if (document.activeElement !== num) num.value = round(v, digits).toFixed(digits);
  };
  return { node, sync };
}

function section(title: string, open: boolean, ...children: (Node | null)[]): HTMLDetailsElement {
  return el(
    'details',
    { class: 'section', open },
    el('summary', {}, el('span', { text: title })),
    el('div', { class: 'section-body' }, ...children),
  );
}

function segmented<T extends string | number>(
  name: string,
  label: string,
  options: { value: T; label: string }[],
  get: (c: Config) => T,
  set: (v: T) => void,
): { node: HTMLElement; sync: Sync } {
  const inputs: HTMLInputElement[] = [];
  const group = el('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label });
  for (const o of options) {
    const id = nextId(name);
    const input = el('input', { type: 'radio', name, id, value: String(o.value) });
    input.addEventListener('change', () => input.checked && set(o.value));
    inputs.push(input);
    group.append(input, el('label', { for: id, text: o.label }));
  }
  return {
    node: group,
    sync: (c) => {
      const v = String(get(c));
      for (const i of inputs) i.checked = i.value === v;
    },
  };
}

function checkbox(label: string, get: (c: Config) => boolean, set: (v: boolean) => void) {
  const id = nextId('chk');
  const input = el('input', { type: 'checkbox', id });
  input.addEventListener('change', () => set(input.checked));
  return {
    node: el('div', { class: 'check' }, input, el('label', { for: id, text: label })),
    sync: (c: Config) => {
      input.checked = get(c);
    },
  };
}

export function buildControls(root: HTMLElement, store: Store, wide: boolean): Sync {
  const syncs: Sync[] = [];
  const add = <T extends { node: HTMLElement; sync: Sync }>(x: T): HTMLElement => {
    syncs.push(x.sync);
    return x.node;
  };
  const set = (p: Partial<Config>) => store.set(p);

  // ---- Presets ----
  const presetBtns = PRESETS.map((p) => {
    const b = el('button', { type: 'button', class: 'chip', text: p.label });
    b.addEventListener('click', () => store.replace(presetConfig(p, store.get())));
    return b;
  });
  const presets = section('Presets', true, el('div', { class: 'chips' }, ...presetBtns));

  // ---- Physical parameters ----
  const jOut = el('output', { class: 'readonly-val' });
  const gPresets = el(
    'div',
    { class: 'chips small', role: 'group', 'aria-label': 'Gravity presets' },
    ...(
      [
        ['Moon', 1.62],
        ['Mars', 3.71],
        ['Earth', 9.81],
        ['Jupiter', 24.79],
      ] as const
    ).map(([name, g]) => {
      const b = el('button', { type: 'button', class: 'chip', text: `${name} ${g}` });
      b.addEventListener('click', () => set({ g }));
      return b;
    }),
  );
  const phys = section(
    'Physical parameters',
    wide,
    add(
      rangeControl({
        label: 'Beam mass M',
        unit: 'kg',
        min: 0.1,
        max: 5,
        step: 0.05,
        get: (c) => c.M,
        set: (M) => set({ M }),
      }),
    ),
    add(
      rangeControl({
        label: 'Beam length L',
        unit: 'm',
        min: 0.3,
        max: 3,
        step: 0.05,
        get: (c) => c.L,
        set: (L) => {
          const c = store.get();
          set({ L, r0: Math.max(-L / 2, Math.min(L / 2, c.r0)) });
        },
      }),
    ),
    add(
      rangeControl({
        label: 'Slider mass m',
        unit: 'kg',
        min: 0.01,
        max: 2,
        step: 0.01,
        get: (c) => c.m,
        set: (m) => set({ m }),
      }),
    ),
    add(
      rangeControl({
        label: 'Gravity g',
        unit: 'm/s²',
        min: 0.5,
        max: 30,
        step: 0.01,
        get: (c) => c.g,
        set: (g) => set({ g }),
      }),
    ),
    gPresets,
    el(
      'div',
      { class: 'field-row readonly' },
      el('span', { text: 'Beam inertia J = M·L²/12' }),
      el('span', {}, jOut, el('span', { class: 'unit', text: ' kg·m²' })),
    ),
  );
  syncs.push((c) => {
    jOut.textContent = beamInertia(c.M, c.L).toFixed(4);
  });

  // ---- Initial conditions ----
  const ic = section(
    'Initial conditions',
    true,
    add(
      rangeControl({
        label: 'Position r₀',
        unit: 'm',
        min: (c) => -c.L / 2,
        max: (c) => c.L / 2,
        step: 0.005,
        get: (c) => c.r0,
        set: (r0) => set({ r0 }),
        hint: 'Tip: drag the slider block on the beam.',
      }),
    ),
    add(
      rangeControl({
        label: 'Velocity ṙ₀',
        unit: 'm/s',
        min: -2,
        max: 2,
        step: 0.01,
        get: (c) => c.rd0,
        set: (rd0) => set({ rd0 }),
      }),
    ),
    add(
      rangeControl({
        label: 'Angle θ₀',
        unit: '°',
        min: -30,
        max: 30,
        step: 0.1,
        get: (c) => c.th0deg,
        set: (th0deg) => set({ th0deg }),
        hint: 'Positive = counter-clockwise (right end up). Drag a beam end to set it.',
      }),
    ),
    add(
      rangeControl({
        label: 'Angular velocity θ̇₀',
        unit: '°/s',
        min: -180,
        max: 180,
        step: 1,
        get: (c) => c.thd0deg,
        set: (thd0deg) => set({ thd0deg }),
      }),
    ),
  );

  // ---- Inputs ----
  const holdBtn = el('button', { type: 'button', class: 'btn small', text: 'Hold torque' });
  const holdNote = el('p', { class: 'hint' });
  holdBtn.addEventListener('click', () => {
    const c = store.get();
    set({ tau: round(c.m * c.g * c.r0, 6) });
  });
  syncs.push((c) => {
    holdNote.textContent = `Sets τ = m·g·r₀ = ${fmt(c.m * c.g * c.r0, 4)} N·m so the slider starts in equilibrium.`;
  });

  const distSel = el(
    'select',
    { id: nextId('dist'), class: 'select' },
    el('option', { value: 'off', text: 'Off' }),
    el('option', { value: 'constant', text: 'Constant' }),
    el('option', { value: 'pulse', text: 'Pulse' }),
  );
  distSel.addEventListener('change', () => set({ distMode: distSel.value as Config['distMode'] }));
  const distAmp = rangeControl({
    label: 'Amplitude',
    unit: 'N',
    min: -5,
    max: 5,
    step: 0.01,
    get: (c) => c.distAmp,
    set: (distAmp) => set({ distAmp }),
  });
  const distStart = rangeControl({
    label: 'Pulse start',
    unit: 's',
    min: 0,
    max: (c) => c.tEnd,
    step: 0.005,
    get: (c) => c.distStart,
    set: (distStart) => set({ distStart }),
  });
  const distDur = rangeControl({
    label: 'Pulse duration',
    unit: 's',
    min: 0.005,
    max: 1,
    step: 0.005,
    get: (c) => c.distDur,
    set: (distDur) => set({ distDur }),
  });
  const distBox = el('div', { class: 'subgroup' }, add(distAmp));
  const pulseBox = el('div', { class: 'subgroup' }, add(distStart), add(distDur));
  syncs.push((c) => {
    distSel.value = c.distMode;
    distBox.hidden = c.distMode === 'off';
    pulseBox.hidden = c.distMode !== 'pulse';
  });

  const inputs = section(
    'Inputs',
    wide,
    add(
      rangeControl({
        label: 'Constant torque τ',
        unit: 'N·m',
        min: -2,
        max: 2,
        step: 0.0001,
        hardMin: -100,
        hardMax: 100,
        get: (c) => c.tau,
        set: (tau) => set({ tau }),
        hint: 'Positive = counter-clockwise.',
      }),
    ),
    el('div', { class: 'btn-row' }, holdBtn),
    holdNote,
    el(
      'div',
      { class: 'field' },
      el(
        'div',
        { class: 'field-row' },
        el('label', { for: distSel.id, text: 'Disturbance F_d on slider' }),
        distSel,
      ),
    ),
    distBox,
    pulseBox,
  );

  // ---- Model ----
  const model = section(
    'Model',
    true,
    el('p', { class: 'label', text: 'Show' }),
    add(
      segmented<ModelChoice>(
        'model',
        'Model',
        [
          { value: 'nonlinear', label: 'Nonlinear' },
          { value: 'linear', label: 'Linear' },
          { value: 'both', label: 'Both' },
        ],
        (c) => c.model,
        (v) => set({ model: v }),
      ),
    ),
    add(
      rangeControl({
        label: 'Simulation length',
        unit: 's',
        min: 1,
        max: 20,
        step: 0.5,
        get: (c) => c.tEnd,
        set: (tEnd) => set({ tEnd }),
      }),
    ),
  );

  // ---- Display ----
  const display = section(
    'Display',
    wide,
    add(
      checkbox(
        'Trail (last 0.3 s)',
        (c) => c.showTrail,
        (v) => set({ showTrail: v }),
      ),
    ),
    add(
      checkbox(
        'Angle arc θ',
        (c) => c.showAngle,
        (v) => set({ showAngle: v }),
      ),
    ),
    add(
      checkbox(
        'Torque arrow τ',
        (c) => c.showTorque,
        (v) => set({ showTorque: v }),
      ),
    ),
    add(
      checkbox(
        'Gravity arrow m·g',
        (c) => c.showGravity,
        (v) => set({ showGravity: v }),
      ),
    ),
  );

  // ---- Demo controller (optional, section 8) ----
  const kInputs = ['r', 'ṙ', 'θ', 'θ̇'].map((name, i) => {
    const id = nextId('k');
    const input = el('input', {
      type: 'number',
      id,
      step: 0.001,
      class: 'num',
      inputmode: 'decimal',
    });
    input.addEventListener('change', () => {
      const v = Number(input.value);
      if (!Number.isFinite(v)) return;
      const K = [...store.get().K] as Config['K'];
      K[i] = v;
      set({ K });
    });
    return {
      input,
      node: el('div', { class: 'k-cell' }, el('label', { for: id, text: `k_${name}` }), input),
    };
  });
  const resetK = el('button', { type: 'button', class: 'btn small', text: 'Reset gains' });
  resetK.addEventListener('click', () => set({ K: [...DEMO_K] }));
  const demoNote = el('p', { class: 'hint warn', role: 'status' });
  syncs.push((c) => {
    kInputs.forEach((k, i) => {
      if (document.activeElement !== k.input) k.input.value = String(c.K[i]);
    });
    demoNote.textContent =
      c.ctrl && !isDefaultPhysics(c)
        ? 'Demo gains tuned for default parameters. See what happens anyway!'
        : '';
  });
  const demo = section(
    'Demo: state-feedback controller',
    false,
    el(
      'p',
      { class: 'hint' },
      'Demo only. Controller design is another part of the project. τ = τ_const − K·x, saturated to |τ| ≤ τ_max. Default K is an LQR design for the Case 1 parameters (Q = diag(100, 1, 10, 1), R = 1).',
    ),
    add(
      checkbox(
        'Enable demo controller',
        (c) => c.ctrl,
        (v) => set({ ctrl: v }),
      ),
    ),
    el('div', { class: 'k-grid' }, ...kInputs.map((k) => k.node)),
    el('div', { class: 'btn-row' }, resetK),
    add(
      rangeControl({
        label: 'Torque limit τ_max',
        unit: 'N·m',
        min: 0.1,
        max: 10,
        step: 0.1,
        get: (c) => c.tauMax,
        set: (tauMax) => set({ tauMax }),
      }),
    ),
    demoNote,
  );
  demo.classList.add('demo');

  root.append(presets, ic, model, inputs, phys, display, demo);

  const syncAll: Sync = (c) => {
    for (const s of syncs) s(c);
  };
  syncAll(store.get());
  return syncAll;
}
