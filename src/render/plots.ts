/**
 * Live plots of r(t), θ(t) and (optionally) τ(t) using uPlot, with a
 * playback-time cursor, click/drag-to-seek, ±L/2 lines and tFall markers.
 */
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { sampleAt, sampleIndex, type Trajectory } from '../physics';
import type { SimResult } from '../sim';
import type { Palette } from './scene';

type Key = 'r' | 'th' | 'tau';

interface PlotEntry {
  key: Key;
  wrap: HTMLElement;
  host: HTMLElement;
  cursor: HTMLElement;
  legend: HTMLElement;
  u: uPlot | null;
}

const RAD2DEG = 180 / Math.PI;

const TITLES: Record<Key, { title: string; unit: string; aria: string }> = {
  r: { title: 'r(t)', unit: 'm', aria: 'Slider position r against time' },
  th: { title: 'θ(t)', unit: '°', aria: 'Beam angle θ in degrees against time' },
  tau: { title: 'τ(t)', unit: 'N·m', aria: 'Motor torque τ against time' },
};

export class Plots {
  private root: HTMLElement;
  private entries: PlotEntry[] = [];
  private palette: Palette;
  private sim: SimResult | null = null;
  private showTau = false;
  private onSeek: (t: number) => void;
  private time = 0;
  private ro: ResizeObserver;

  constructor(root: HTMLElement, palette: Palette, onSeek: (t: number) => void) {
    this.root = root;
    this.palette = palette;
    this.onSeek = onSeek;
    for (const key of ['r', 'th', 'tau'] as Key[]) this.entries.push(this.makeEntry(key));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(root);
  }

  private makeEntry(key: Key): PlotEntry {
    const wrap = document.createElement('figure');
    wrap.className = 'plot';
    wrap.setAttribute('aria-label', TITLES[key].aria);
    const head = document.createElement('figcaption');
    head.className = 'plot-head';
    const title = document.createElement('span');
    title.className = 'plot-title';
    title.textContent = `${TITLES[key].title}`;
    const unit = document.createElement('span');
    unit.className = 'plot-unit';
    unit.textContent = TITLES[key].unit;
    title.append(' ', unit);
    const legend = document.createElement('span');
    legend.className = 'plot-legend';
    head.append(title, legend);
    const host = document.createElement('div');
    host.className = 'plot-host';
    const cursor = document.createElement('div');
    cursor.className = 'plot-cursor';
    wrap.append(head, host);
    this.root.append(wrap);
    return { key, wrap, host, cursor, legend, u: null };
  }

  setPalette(p: Palette): void {
    this.palette = p;
    if (this.sim) this.setData(this.sim, this.showTau);
  }

  setData(sim: SimResult, showTau: boolean): void {
    this.sim = sim;
    this.showTau = showTau;
    const data = buildData(sim);
    for (const e of this.entries) {
      const visible = e.key !== 'tau' || showTau;
      e.wrap.hidden = !visible;
      if (e.u) {
        e.u.destroy();
        e.u = null;
      }
      if (!visible) continue;
      e.u = this.makePlot(e, sim, data);
      e.u.over.append(e.cursor);
      this.renderLegend(e, sim);
    }
    this.setTime(this.time);
  }

  private renderLegend(e: PlotEntry, sim: SimResult) {
    const P = this.palette;
    const items: string[] = [];
    if (sim.nl) items.push(`<span class="lg"><i style="background:${P.nl}"></i>nonlinear</span>`);
    if (sim.li)
      items.push(`<span class="lg"><i style="background:${P.li};opacity:.8"></i>linear</span>`);
    if (e.key === 'r')
      items.push(
        `<span class="lg"><i class="dash" style="border-color:${P.danger}"></i>±L/2</span>`,
      );
    e.legend.innerHTML = items.join('');
  }

  private makePlot(e: PlotEntry, sim: SimResult, data: PlotData): uPlot {
    const P = this.palette;
    const width = Math.max(200, e.host.clientWidth || this.root.clientWidth || 300);
    const height = e.key === 'tau' ? 120 : 150;
    const L = sim.params.L;
    const ys = e.key === 'r' ? data.r : e.key === 'th' ? data.th : data.tau;

    const series: uPlot.Series[] = [{}];
    const arrays: (number | null)[][] = [];
    if (sim.nl) {
      series.push({
        label: 'nonlinear',
        stroke: P.nl,
        width: 2,
        spanGaps: false,
        points: { show: false },
      });
      arrays.push(ys.nl);
    }
    if (sim.li) {
      series.push({
        label: 'linear',
        stroke: P.li,
        width: 2,
        dash: sim.nl ? [6, 4] : undefined,
        spanGaps: false,
        points: { show: false },
      });
      arrays.push(ys.li);
    }
    const aligned = [data.x, ...arrays] as unknown as uPlot.AlignedData;

    const axis = (label?: string): uPlot.Axis => ({
      stroke: P.muted,
      grid: { stroke: P.grid, width: 1 },
      ticks: { stroke: P.grid, width: 1, size: 4 },
      font: '11px system-ui, sans-serif',
      label,
      labelFont: '11px system-ui, sans-serif',
      labelSize: label ? 14 : 0,
      labelGap: 0,
      size: label ? 34 : 44,
      gap: 3,
    });

    const yRange: uPlot.Range.Function = (_u, min, max) => {
      if (e.key === 'r') {
        const lim = (L / 2) * 1.12;
        return [Math.min(min, -lim), Math.max(max, lim)];
      }
      if (!Number.isFinite(min) || !Number.isFinite(max) || max - min < 1e-9) {
        const c = Number.isFinite(min) ? min : 0;
        const pad = e.key === 'th' ? 5 : 0.5;
        return [c - pad, c + pad];
      }
      const pad = (max - min) * 0.08;
      return [min - pad, max + pad];
    };

    const pal = () => this.palette;
    const opts: uPlot.Options = {
      width,
      height,
      padding: [8, 10, 0, 0],
      legend: { show: false },
      cursor: {
        drag: { x: false, y: false, setScale: false },
        points: { show: false },
        y: false,
      },
      scales: {
        x: { time: false, range: () => [0, sim.horizon] },
        y: { range: yRange },
      },
      axes: [axis('t (s)'), axis()],
      series,
      hooks: {
        draw: [
          (u) => {
            const ctx = u.ctx;
            const { left, top, width: w, height: h } = u.bbox;
            ctx.save();
            ctx.beginPath();
            ctx.rect(left, top, w, h);
            ctx.clip();
            const dpr = uPlot.pxRatio;
            if (e.key === 'r') {
              ctx.strokeStyle = pal().danger;
              ctx.lineWidth = 1.25 * dpr;
              ctx.setLineDash([5 * dpr, 4 * dpr]);
              for (const yv of [L / 2, -L / 2]) {
                const y = u.valToPos(yv, 'y', true);
                ctx.beginPath();
                ctx.moveTo(left, y);
                ctx.lineTo(left + w, y);
                ctx.stroke();
              }
            }
            // tFall markers.
            const marks: [Trajectory | null, string][] = [
              [sim.nl, pal().nl],
              [sim.li, pal().li],
            ];
            for (const [tr, color] of marks) {
              if (!tr || tr.tFall === null || !tr.xFall) continue;
              const x = u.valToPos(tr.tFall, 'x', true);
              ctx.strokeStyle = color;
              ctx.lineWidth = 1 * dpr;
              ctx.setLineDash([2 * dpr, 3 * dpr]);
              ctx.beginPath();
              ctx.moveTo(x, top);
              ctx.lineTo(x, top + h);
              ctx.stroke();
              const yv =
                e.key === 'r'
                  ? tr.xFall[0]
                  : e.key === 'th'
                    ? tr.xFall[2] * RAD2DEG
                    : tr.tau[tr.n - 1];
              const y = u.valToPos(yv, 'y', true);
              ctx.setLineDash([]);
              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.arc(x, y, 4 * dpr, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          },
        ],
      },
    };
    const u = new uPlot(opts, aligned, e.host);
    // Click or drag on the plot to seek.
    const seekFrom = (ev: PointerEvent) => {
      const rect = u.over.getBoundingClientRect();
      const t = u.posToVal(ev.clientX - rect.left, 'x');
      this.onSeek(Math.min(sim.horizon, Math.max(0, t)));
    };
    u.over.addEventListener('pointerdown', (ev) => {
      u.over.setPointerCapture(ev.pointerId);
      seekFrom(ev);
      const move = (m: PointerEvent) => seekFrom(m);
      const up = () => {
        u.over.removeEventListener('pointermove', move);
        u.over.removeEventListener('pointerup', up);
        u.over.removeEventListener('pointercancel', up);
      };
      u.over.addEventListener('pointermove', move);
      u.over.addEventListener('pointerup', up);
      u.over.addEventListener('pointercancel', up);
    });
    return u;
  }

  /** Move the playback cursor (cheap: positions a div, no redraw). */
  setTime(t: number): void {
    this.time = t;
    for (const e of this.entries) {
      if (!e.u) continue;
      const x = e.u.valToPos(t, 'x');
      e.cursor.style.transform = `translateX(${x}px)`;
    }
  }

  resize(): void {
    for (const e of this.entries) {
      if (!e.u) continue;
      const w = Math.max(200, e.host.clientWidth);
      if (Math.abs(w - e.u.width) > 1) e.u.setSize({ width: w, height: e.u.height });
    }
    this.setTime(this.time);
  }
}

interface PlotData {
  x: number[];
  r: { nl: (number | null)[]; li: (number | null)[] };
  th: { nl: (number | null)[]; li: (number | null)[] };
  tau: { nl: (number | null)[]; li: (number | null)[] };
}

/** Common x grid: integration grid (every 2 ms for long runs) plus exact crossing times. */
function buildData(sim: SimResult): PlotData {
  const trs = [sim.nl, sim.li].filter((t): t is Trajectory => !!t);
  const longest = trs.reduce((a, b) => (b.tStop > a.tStop ? b : a));
  const stride = longest.n > 6000 ? 2 : 1;
  const xs: number[] = [];
  const nGrid = longest.tFall !== null ? longest.n - 1 : longest.n;
  for (let i = 0; i < nGrid; i += stride) xs.push(longest.t[i]);
  if (nGrid > 0 && (nGrid - 1) % stride !== 0) xs.push(longest.t[nGrid - 1]);
  for (const tr of trs) if (tr.tFall !== null) xs.push(tr.tFall);
  xs.sort((a, b) => a - b);
  const x = xs.filter((v, i) => i === 0 || v - xs[i - 1] > 1e-12);

  const col = (tr: Trajectory | null, pick: (s: number[], i: number) => number) => {
    if (!tr) return [];
    return x.map((t) => {
      if (t > tr.tStop + 1e-12) return null;
      const s = sampleAt(tr, t);
      return pick(s, sampleIndex(tr, t));
    });
  };
  return {
    x,
    r: { nl: col(sim.nl, (s) => s[0]), li: col(sim.li, (s) => s[0]) },
    th: {
      nl: col(sim.nl, (s) => s[2] * RAD2DEG),
      li: col(sim.li, (s) => s[2] * RAD2DEG),
    },
    tau: {
      nl: col(sim.nl, (_s, i) => sim.nl!.tau[i]),
      li: col(sim.li, (_s, i) => sim.li!.tau[i]),
    },
  };
}
