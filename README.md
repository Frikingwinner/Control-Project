# Slider on a Beam

An interactive simulator of a **slider on a beam pivoted at its centre**, the classic open-loop
unstable plant (System 2, Case 1 of the control project). Change the parameters and initial
conditions, press play, and watch the beam tip and the slider run off the end. Live plots of
r(t) and θ(t) compare the full nonlinear model with its linearisation.

**Live:** https://frikingwinner.github.io/Control-Project/

![Screenshot: default Case 1 run, slider leaving the beam at 0.465 s (nonlinear) and 0.477 s (linear)](docs/screenshot.png)

## What it does

- Nonlinear and linear models integrated side by side with hand-written RK4 at dt = 1 ms.
  The whole trajectory is precomputed, so scrubbing, pausing and slow motion are exact.
- Fall-off detection with interpolated crossing time ("Slider left the beam at t = 0.465 s").
- Scene with the linear model as a translucent ghost, trails, angle and torque arcs, and a
  purely visual fall-off arc.
- Plots with a playback cursor, click or drag to seek, ±L/2 lines and tFall markers.
- Presets, paired slider/number inputs, drag the slider block to set r₀ or a beam end to set θ₀.
- Info panel: equations, live J, ω₀, poles and s-plane, energy-conservation check,
  linearisation-quality hint.
- Shareable links (all settings live in the URL), CSV export of the current run.
- Optional, clearly labelled **demo** LQR state-feedback controller.
- Dark and light themes, keyboard operable (<kbd>Space</kbd>, <kbd>R</kbd>, <kbd>←</kbd>/<kbd>→</kbd>), works on phones.

The physics, sign conventions and acceptance numbers are specified in [`CLAUDE.md`](CLAUDE.md).

## Run locally

```bash
npm ci
npm run dev        # http://localhost:5173
npm test           # acceptance tests (section 9 of CLAUDE.md)
npm run build      # static site in dist/
```

## Layout

```
src/physics/   pure, DOM-free model: equations, RK4, simulate, poles, inputs
src/render/    canvas scene, world-to-screen transform, uPlot plots
src/ui/        controls, playback bar, info panel
src/state/     config store and URL sync
tests/         Vitest acceptance and sign-convention tests
```

## Deployment

`.github/workflows/deploy.yml` builds and deploys to GitHub Pages on every push to `main`.
`.github/workflows/ci.yml` runs lint, format check, typecheck, tests and build on every push
and pull request.

**Before the first deploy**, open the repository's **Settings → Pages** and set **Source** to
**GitHub Actions**. Without that, the deploy job fails.
