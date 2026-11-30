# Slider-on-a-Beam Simulator: build brief

This file is the complete brief for this repository. Read all of it before writing code. Everything you need (physics, numbers, sign conventions, UI, tests, deployment) is here; there is no other source to look up.

## 1. What we are building

An interactive, animated, good-looking web app that simulates a **slider on a beam pivoted at its centre** (a classic unstable control-engineering plant). The user changes physical parameters and initial conditions, presses play, and watches the beam tip and the slider run off the end. Live plots show r(t) and θ(t). A toggle compares the full nonlinear model with the linearised model, so you can see where the linear approximation breaks down.

It is a teaching and presentation tool for a university control project (System 2, Case 1). It must be physically correct first and beautiful second. Both matter.

Hard requirements:
- Static site, no backend. Deployed to **GitHub Pages** from this repo by a GitHub Actions workflow.
- Physics must match the equations in section 3 exactly, including signs.
- The acceptance tests in section 9 must pass in CI.
- Runs smoothly (60 fps) on a normal laptop and is usable on a phone.

## 2. The physical system

```
              slider (mass m), position r along the beam
                    ▼
   ●━━━━━━━━━━━━━━━━■━━━━━━━━━━   beam: mass M, length L, angle θ
   -L/2             ▲ O (pivot, motor torque τ)        +L/2
```

- The beam is rigid and uniform, rotates about a fixed pivot **O at its centre**. A motor at O can apply torque τ.
- The slider is a **point mass** that slides along the beam's centre line with **no friction**.
- The beam's own weight acts through O, so it makes no torque.
- The slider **falls off** when |r| > L/2.

### Sign conventions (do not change these)

| Symbol | Meaning | Unit | Positive direction |
|---|---|---|---|
| r | slider position along the beam, measured from O | m | to the right |
| ṙ | slider velocity along the beam | m/s | to the right |
| θ | beam angle from horizontal | rad | counter-clockwise (right end goes **up**) |
| θ̇ | beam angular velocity | rad/s | counter-clockwise |
| τ | motor torque on the beam | N·m | counter-clockwise |
| F_d | disturbance force on the slider, along the beam | N | towards +r |

State vector `x = [r, ṙ, θ, θ̇]` (always this order). Inputs `u = [τ, F_d]`. Outputs `y = [r, θ]`.

Screen drawing: the world uses y-up, the canvas uses y-down. A positive θ must draw the **right end higher** on screen. Get this right once in a single world-to-screen transform and never flip signs anywhere else.

### Default parameters (Case 1)

| Parameter | Symbol | Default |
|---|---|---|
| beam mass | M | 1 kg |
| beam length | L | 1 m |
| slider mass | m | 0.1 kg |
| gravity | g | 9.81 m/s² |
| beam inertia about O | J = M·L²/12 | 0.083333 kg·m² (derived, not a separate input) |
| initial state | x0 | r = 0.4 m, ṙ = 0, θ = 0, θ̇ = 0 |
| inputs | τ, F_d | 0, 0 |

J must always be recomputed from M and L. Do not expose J as an independent slider (show its value as read-only).

## 3. Equations of motion

Derived with Lagrange's method from T = ½·m·ṙ² + ½·(J + m·r²)·θ̇² and V = m·g·r·sin θ, with generalised forces Q_r = F_d, Q_θ = τ. These are verified (symbolically and numerically). Implement them **exactly**.

### 3.1 Nonlinear model (the "truth")

```
r̈ = r·θ̇² − g·sin θ + F_d/m
θ̈ = (τ − 2·m·r·ṙ·θ̇ − m·g·r·cos θ) / (J + m·r²)
```

As code (TypeScript):

```ts
export function fNonlinear(x: State, u: Input, p: Params): State {
  const [r, rd, th, thd] = x;
  const { m, g, J } = p;
  const rdd  = r * thd * thd - g * Math.sin(th) + u.Fd / m;
  const thdd = (u.tau - 2 * m * r * rd * thd - m * g * r * Math.cos(th)) / (J + m * r * r);
  return [rd, rdd, thd, thdd];
}
```

What each term means (useful for tooltips / an "explain" panel):
- `r·θ̇²`: centrifugal. A spinning beam flings the slider outward.
- `−g·sin θ`: gravity along the tilted beam. Right end up (θ > 0) pushes the slider left.
- `−m·g·r·cos θ`: the slider's weight on lever arm r·cos θ. Slider on the right tips the right end down.
- `−2·m·r·ṙ·θ̇`: Coriolis. Angular momentum (J + m·r²)·θ̇ changes as r changes.
- `J + m·r²`: total inertia felt by the motor; grows as the slider moves out.
- τ never appears in the r equation: the motor can only move the slider by tilting the beam.

### 3.2 Linear model (about r = 0, θ = 0, τ = 0)

```
r̈ = −g·θ + F_d/m
θ̈ = (τ − m·g·r) / J
```

State-space form `ẋ = A·x + B·u`:

```
A = [   0     1   0   0 ]        B = [  0    0  ]
    [   0     0  −g   0 ]            [  0   1/m ]
    [   0     0   0   1 ]            [  0    0  ]
    [ −mg/J   0   0   0 ]            [ 1/J   0  ]
```

With defaults: A[1][2] = −9.81, A[3][0] = −11.772, B[1][1] = 10, B[3][0] = 12.

Poles: roots of J·s⁴ − m·g² = 0, i.e. s = ±ω₀ and ±j·ω₀ with **ω₀ = (m·g²/J)^(1/4) = 3.2782 rad/s** for the defaults. The pole at +ω₀ is in the right half-plane, so the open loop is **unstable**. Show ω₀ and the four poles live in the UI (they change with the parameters).

Transfer functions (for an optional info panel):
- R/T = −g / (J·s⁴ − m·g²) = −117.72 / (s⁴ − 115.48)
- Θ/T = s² / (J·s⁴ − m·g²) = 12·s² / (s⁴ − 115.48)

Closed form for the open-loop linear case with x0 = [r0, 0, 0, 0], τ = F_d = 0 (use it as a test oracle):

```
r(t) = r0 · ½ · (cosh(ω₀t) + cos(ω₀t))
```

### 3.3 Why it is unstable (put this one-liner in the UI's info panel)

"The slider's weight tilts the beam towards itself, and the tilt makes it slide further the same way. That positive feedback is the pole at +ω₀ in the right half-plane."

### 3.4 Equilibria

With θ̇ = ṙ = 0 and F_d = 0, any r* is an equilibrium if θ* = 0 and τ* = m·g·r*. With τ = 0 the only equilibrium is r* = 0. Test: starting exactly at r = 0.3, θ = 0 at rest with constant τ = m·g·0.3 = 0.2943 N·m, the state must stay put (to integrator precision) for at least 3 s.

## 4. Numerical integration

- Use a hand-written **classic 4th-order Runge–Kutta (RK4)**, fixed step **dt = 1 ms**. No dependencies for this.
- Integrate in a pure, framework-free module (`src/physics/`) with no DOM access, so it is unit-testable in Node.
- **Precompute the whole trajectory** when the user presses play or changes anything, rather than integrating frame by frame. 10 s at 1 ms is 10 000 RK4 steps, which takes well under 10 ms. Store samples (every step, or every 2 ms) in typed arrays. Playback then just indexes into the arrays by time, which makes the time scrubber, pause, slow-motion and the linear/nonlinear overlay trivial and frame-rate independent.
- If a user-driven live input is added later (manual torque, see section 8), switch to a fixed-step accumulator loop (integrate in 1 ms steps to catch up with wall-clock time each frame) for that mode only.
- **Fall-off detection**: after each step, if |r| ≥ L/2, find the crossing time by linear interpolation between the last two steps, record `tFall` and the state at the crossing, and stop integrating that model. Report `tFall` to 3 decimals (e.g. "Slider left the beam at t = 0.465 s").
- Also stop and flag if any state becomes non-finite, or if |θ| exceeds 90° (the model does not include the beam hitting anything; say "beam past vertical, model no longer meaningful").
- Integrate nonlinear and linear models side by side from the same x0 and inputs, so the comparison is always available.
- Optional nice touch: a conserved-energy readout for the nonlinear model with τ = F_d = 0: E = ½·m·ṙ² + ½·(J + m·r²)·θ̇² + m·g·r·sin θ. It must stay constant (drift < 1e-9 J over the run with RK4 at 1 ms). Good as a test and as a "the integrator is correct" badge in the UI.

## 5. Recommended stack and repository layout

- **Vite + TypeScript** (strict mode), no UI framework required. If you want components, use **Preact** or **Svelte**; keep the bundle small. No React-plus-a-dozen-libraries setups.
- Rendering of the beam scene: **HTML Canvas 2D** with devicePixelRatio scaling (crisp on retina). SVG is acceptable if you prefer, but Canvas makes the trails and glow cheaper.
- Plots: **uPlot** (tiny, fast, handles 10 000 points and live cursors well). Hand-drawn canvas plots are also fine.
- Tests: **Vitest**.
- Lint/format: ESLint + Prettier, default-ish configs.
- Deploy: GitHub Actions → GitHub Pages (`actions/upload-pages-artifact` + `actions/deploy-pages`). Set Vite `base` to `'./'` (or to `'/<repo-name>/'`) so assets load from the Pages sub-path.

```
.
├── CLAUDE.md                  ← this file
├── README.md                  ← short: what it is, screenshot/GIF, live link, how to run
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── .github/workflows/
│   ├── ci.yml                 ← install, lint, typecheck, test, build (on push + PR)
│   └── deploy.yml             ← build and deploy to Pages on push to main
├── src/
│   ├── main.ts                ← wires everything together
│   ├── physics/
│   │   ├── types.ts           ← State, Input, Params, derived J and ω₀
│   │   ├── model.ts           ← fNonlinear, fLinear, A/B matrices, poles, energy
│   │   ├── rk4.ts             ← generic RK4 step
│   │   ├── simulate.ts        ← simulate(x0, params, inputs, tEnd) → Trajectory (+ tFall)
│   │   └── controller.ts      ← OPTIONAL demo controller (section 8)
│   ├── render/
│   │   ├── scene.ts           ← beam, pivot, slider, trails, ghost, fall animation
│   │   └── plots.ts           ← r(t), θ(t) (+ optional τ(t)) with a time cursor
│   ├── ui/
│   │   ├── controls.ts        ← sliders, number inputs, presets, toggles
│   │   ├── playback.ts        ← play/pause/reset/scrub/speed
│   │   └── info.ts            ← equations panel, poles, explanation
│   ├── state/store.ts         ← single source of truth for params + UI state; URL sync
│   └── styles/
└── tests/
    ├── physics.test.ts        ← section 9 numbers
    └── conventions.test.ts    ← sign tests
```

Keep `physics/` free of any DOM, rendering or framework imports.

## 6. UI and interaction

### Layout

Desktop: a large scene canvas on the left/top (about 60 % of the width), controls panel on the right, plots below the scene. Mobile: scene on top, playback bar, then plots, then controls in collapsible sections. No horizontal scrolling on a phone.

### Controls

Group them in labelled sections. Every slider has a paired number input showing the value with units; both stay in sync. Changing anything recomputes the trajectory immediately (debounced ~50 ms) and resets playback to t = 0 unless the user is scrubbing.

**Physical parameters**
| Control | Range | Step | Default |
|---|---|---|---|
| Beam mass M | 0.1 – 5 kg | 0.05 | 1 |
| Beam length L | 0.3 – 3 m | 0.05 | 1 |
| Slider mass m | 0.01 – 2 kg | 0.01 | 0.1 |
| Gravity g | 0.5 – 30 m/s² | 0.01 | 9.81 (presets: Moon 1.62, Mars 3.71, Earth 9.81, Jupiter 24.79) |
| J (read-only) | = M·L²/12 | | 0.0833 |

**Initial conditions**
| Control | Range | Default |
|---|---|---|
| r0 | −L/2 … +L/2 (clamped when L changes) | 0.4 m |
| ṙ0 | −2 … 2 m/s | 0 |
| θ0 | −30° … +30° (UI in degrees, physics in radians) | 0° |
| θ̇0 | −180 … 180 °/s | 0 |

Also allow setting r0 by **dragging the slider block on the beam** in the scene while paused/reset. Nice touch: dragging the beam's end sets θ0.

**Inputs**
| Control | Range | Default |
|---|---|---|
| Constant torque τ | −2 … 2 N·m | 0 |
| Disturbance F_d: off / constant / pulse (amplitude, start time, duration) | −5 … 5 N | off |
| Button "Hold torque" | sets τ = m·g·r0 so the slider starts in equilibrium | |

**Model**
- Model selector: **Nonlinear**, **Linear**, or **Both** (default Both). In Both, the nonlinear system is drawn solid and the linear one as a translucent "ghost" beam and slider in a second colour. Plots show both curves.
- Simulation length: 1 – 20 s (default 3 s).

**Presets** (one click each): "Case 1 default (r0 = 0.4 m)", "Small nudge (r0 = 0.05 m)", "Balanced (r0 = 0, everything 0)", "Holding torque at r = 0.3", "Big tilt (θ0 = 20°)", "Moon".

### Playback

- Play / Pause (space bar), Reset (R), step frame (← / →).
- **Time scrubber** across the full simulated horizon; dragging it moves the scene and the plot cursors together.
- Speed: 0.1×, 0.25×, 0.5×, 1×, 2×. Default **0.5×** because the default run is only half a second long; make that visible.
- Show the current time, r, θ (in degrees), ṙ, θ̇ as a compact live readout.
- When the slider falls off: freeze the physics at tFall, show a clear badge ("Slider left the beam at t = 0.465 s"), and play a short, purely visual animation of the slider continuing off the end on a ballistic arc and fading out (not part of the model; label it as such in a comment). In Both mode, show both fall times, e.g. "Nonlinear 0.465 s · Linear 0.477 s".

### Plots

- r(t) with dashed horizontal lines at ±L/2 (the beam ends).
- θ(t) in degrees.
- Optional third plot τ(t) when a controller or torque is active.
- A vertical cursor at the current playback time. Clicking a plot seeks to that time.
- Mark tFall with a dot/vertical line.
- Legend: nonlinear vs linear. Use the same two colours as the scene.

### Info panel (collapsible)

- The nonlinear and linear equations (render with KaTeX if you like; plain Unicode is fine).
- Live values of J, ω₀ and the four poles, plus a tiny s-plane plot with the poles as ×, the right-half-plane one highlighted.
- The one-line instability explanation from section 3.3.
- A "linearisation quality" hint: when |θ| > 10° or |r| > 0.2·L the linear model is drifting, say so.

### Shareable state

Encode all parameters, initial conditions and toggles in the URL query string (or hash) so a configuration can be shared as a link. "Copy link" button. "Export CSV" button that downloads t, r, ṙ, θ, θ̇ (and τ) for the current run, for use in a report.

## 7. Visual style

Goal: looks like a polished physics demo you would show in a defence presentation, not a homework form.

- Dark theme by default (deep navy/charcoal background, e.g. `#0f1320`), with a light theme toggle that respects `prefers-color-scheme`. Define colours as CSS custom properties.
- The scene: a subtle grid or ground line, the pivot as a triangular stand with a bearing circle, the beam as a rounded bar with a soft gradient, the slider as a rounded block with a slight shadow. Small tick marks along the beam every 0.1 m, end markers at ±L/2.
- Accent colours: one for the nonlinear system (e.g. cyan/teal), one for the linear ghost (e.g. amber/orange, ~40 % opacity). Danger red only for the fall-off badge and the ±L/2 lines.
- A fading **trail** behind the slider (last ~0.3 s of world positions).
- Optional, togglable overlays: gravity arrow on the slider, torque arc arrow at the pivot (size ∝ τ), angle arc showing θ.
- Scale the scene so the beam always fills ~80 % of the canvas width whatever L is, and show a scale bar ("0.1 m").
- Smooth: draw with `requestAnimationFrame`, interpolate between stored samples for the current time, no jank when scrubbing.
- Typography: one clean sans (system UI stack or Inter from Google Fonts), tabular numbers for readouts.
- Small, tasteful motion in the UI (transitions on panels), nothing that distracts from the physics.
- Accessible: labelled inputs, visible focus rings, keyboard operable, contrast ≥ 4.5:1 for text.

## 8. OPTIONAL: torque input and demo controller

Controller design belongs to another part of the project, so this section is **optional and must be clearly labelled "Demo" in the UI**. Do it only after everything above works and is tested.

- **Manual torque mode**: user holds ←/→ keys (or on-screen buttons) to apply ±τ_manual (adjustable, default 1 N·m) in real time. Uses the live accumulator loop from section 4.
- **Demo state-feedback controller** `τ = −K·x`, with saturation |τ| ≤ τ_max (default 5 N·m). Default gain (an LQR design for the default parameters with Q = diag(100, 1, 10, 1), R = 1):

  ```
  K = [ −11.029, −5.341, 13.438, 1.800 ]      // acts on [r, ṙ, θ, θ̇]
  ```

  Closed-loop linear poles with these gains: −11.63, −4.97, −2.50 ± 3.77j. On the **nonlinear** model from x0 = [0.4, 0, 0, 0] with |τ| ≤ 5, the slider stays on the beam (max |r| ≈ 0.401 m), the peak torque is about 4.34 N·m, and the state settles to ~0 within 5 s. Use this as a test.
- The gain is only valid for the default parameters. When the user changes M, L, m or g, show a note "demo gains tuned for default parameters" (and let them see what happens; that is educational). Stretch goal: recompute K by pole placement (Ackermann's formula on the 4×4 linear model) for user-chosen pole locations.
- Show τ(t) in the third plot when the controller is on.

## 9. Acceptance tests (must pass in CI)

Implement these in `tests/` with Vitest. Use the default parameters unless stated. Simulation: RK4, dt = 1 ms, fall-off time found by linear interpolation of the crossing.

### Numbers (verified independently with a Python RK4 at dt = 1 ms)

| # | Case | Model | Expected |
|---|---|---|---|
| T1 | x0 = [0.4, 0, 0, 0], τ = F_d = 0 | nonlinear | slider leaves at r = +0.5, **tFall = 0.465 s** (±0.002) |
| T2 | same | linear | **tFall = 0.477 s** (±0.002) |
| T3 | same, at tFall | nonlinear | ṙ ≈ 0.859 m/s, θ ≈ −0.420 rad (−24.1°), θ̇ ≈ −1.736 rad/s (each ±2 %) |
| T4 | same, at tFall | linear | ṙ ≈ 0.842 m/s, θ ≈ −0.545 rad (−31.2°), θ̇ ≈ −2.358 rad/s (each ±2 %) |
| T5 | x0 = [0.1, 0, 0, 0] | nonlinear / linear | tFall ≈ 0.938 s / 0.942 s (±0.003) |
| T6 | x0 = [0.2, 0, 0, 0] | nonlinear / linear | tFall ≈ 0.735 s / 0.743 s (±0.003) |
| T7 | x0 = [−0.4, 0, 0, 0] | both | mirror of T1–T4: leaves at r = −0.5 at the same times, θ > 0 (all of r, ṙ, θ, θ̇ flip sign) |
| T8 | linear model, open loop | linear | r(t) matches r0·½·(cosh ω₀t + cos ω₀t) within 1e-6 m for t ∈ [0, 0.45] |
| T9 | defaults | linear | eigenvalues of A are ±3.2782 and ±3.2782j (±1e-3); ω₀ = (m·g²/J)^(1/4) = 3.2782 |
| T10 | x0 = [0, 0, 0, 0] | both | nothing moves for 5 s (all states exactly 0) |
| T11 | x0 = [0.3, 0, 0, 0], τ = m·g·0.3 = 0.2943 N·m | nonlinear | state stays at x0 for 3 s (|Δ| < 1e-9), no fall |
| T12 | x0 = [0.4, 0, 0, 0], τ = F_d = 0 | nonlinear | energy E stays constant to < 1e-9 J until tFall |
| T13 | J recomputes | params | M = 2, L = 1.5 → J = 0.375; changing L changes the fall-off threshold to L/2 |
| T14 | (optional, section 8) controller with default K, |τ| ≤ 5 | nonlinear | no fall-off in 5 s, max |r| < 0.41, final |r| < 1e-3 |

### Sign / convention tests (`conventions.test.ts`)

- From x0 = [0.4, 0, 0, 0] with τ = 0: in the first 50 ms r increases and θ becomes **negative** (beam turns clockwise, right end down, slider slides outward to the right).
- At rest at r = 0, θ = 0 with a positive constant τ: θ becomes positive (beam turns CCW) and then r becomes **negative** (slider slides left, downhill). This is the minus sign in R/T.
- With positive F_d and everything else 0: r̈ > 0 at t = 0.
- World-to-screen transform: a beam at θ = +10° draws its right end at a **smaller** canvas y (higher on screen) than its left end.

### UI checks (manual or Playwright, before calling it done)

- Default page load shows the Case 1 configuration; pressing play shows the slider running right and off the end, with the "0.465 s" badge (and "0.477 s" for linear in Both mode).
- Scrubbing back and forth is smooth and the scene, readouts and plot cursors agree.
- Changing L to 2 m rescales the scene and the ±L/2 lines; r0 is clamped into range.
- Works at 375 px wide with no horizontal scroll.
- Lighthouse performance and accessibility ≥ 90.

## 10. Working agreement for the build

1. Scaffold the project (Vite + TS + Vitest + ESLint/Prettier), CI workflow, and Pages deploy workflow first. Commit.
2. Write `physics/` and the tests in section 9 **before** any UI. All tests green. Commit.
3. Build the scene renderer and playback against the precomputed trajectory. Commit.
4. Add controls, presets, plots, URL state, CSV export. Commit.
5. Polish the visual style, mobile layout, accessibility. Commit.
6. Write README.md with a GIF/screenshot and the live Pages link.
7. Only then, optionally, section 8.

Rules:
- Never change the equations, signs, state order or default numbers in this file. If something seems off, stop and say so rather than "fixing" the physics.
- Keep physics deterministic and pure; keep rendering separate.
- Prefer small, readable modules with comments on any physics line, citing which term it is.
- Commit after each working step with a clear message.
- GitHub Pages must be enabled in the repo settings with "Source: GitHub Actions" for the deploy workflow to work; mention this in the README if the first deploy fails.
