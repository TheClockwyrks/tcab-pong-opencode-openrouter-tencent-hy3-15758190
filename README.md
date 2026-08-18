# CAROM — Neon Paddle Duel

Carom is a neon, top-down paddle duel that runs entirely in the browser. Two
paddles face each other across a dark field while a ball ricochets between them,
off the top and bottom walls, and off a pair of rotating, swaying obstacles in
the middle of the field. Score by sending the ball past your opponent's edge.

Its defining mechanic is **spin**: a paddle's motion at the moment it strikes
the ball curves the ball's flight afterward, so skilled play is about shaping
the ball's path — banking shots around the obstacles and wrong-footing your
opponent — rather than simply blocking.

Everything is drawn with Canvas 2D in code: there are no art files, no network
calls, and no backend. Sound is synthesized with the Web Audio API.

## How to play

- **Solo** — you (left paddle, cyan) against a beatable AI (right paddle, pink).
- **Versus** — two players on one keyboard.
- First to **11** wins, by **2**.

| Action            | Solo                         | Versus                 |
| ----------------- | ---------------------------- | ---------------------- |
| Move left paddle  | `W` / `S` or `↑` / `↓`       | `W` / `S`              |
| Move right paddle | *(AI)*                       | `↑` / `↓`              |
| Pause             | `Esc` or `P`                 | `Esc` or `P`           |
| Mute              | `M` (any screen)             | `M` (any screen)       |

Menus use `↑` / `↓` (or `W` / `S`) to choose and `Enter` / `Space` to confirm;
`Esc` goes back. Toggle the read-only debug overlay with `` ` ``.

## Development

The project is a Node project. Install dependencies with npm:

```bash
npm install
```

Run the dev server (Vite) with hot reload:

```bash
npm run dev
```

Then open the printed local URL.

## Production build

The build is driven entirely by npm and produces a static site — no separately
installed language toolchain is required:

```bash
npm ci
npm run build
```

`npm run build` emits the static site into `dist/` (with `index.html` at its
root). Serve that directory as-is from the root of any static file server; it
runs the game unchanged. For a local preview of the production build:

```bash
npm run preview
```

## Debugging / automation API

Carom exposes `window.__carom` for driving and inspecting the game from code
(used for testing and for the proof captures). Highlights:

- `reset({ seed })` — back to the title; seeds all randomness for reproducibility.
- `step(ticks)` — advance the deterministic, fixed-timestep (120 Hz) simulation
  by exactly `ticks` steps, independent of wall-clock time.
- `setAutoStep(true)` — hand the clock back to the animation loop (real time).
- `startMatch("solo" | "versus")`, `serve()`, `setScore(p1, p2)`,
  `setPaddle(side, { cy, vy })`, `setBall(index, { x, y, vx, vy, spin })`,
  `setAiControl(bool)`, `setObstacleClock(t)` — pose an exact situation.
- `keyDown(code)` / `keyUp(code)` / `press(code)` — inject real keyboard input
  through the same handling the game uses.
- `snapshot()` — a plain JSON-serializable description of the current state.

The simulation is render-free and seedable, so a given seed plus the same
sequence of calls always reaches the same state.

## Project layout

```
src/
  core/        deterministic, render-free simulation (constants, rng, sim)
  render/      Canvas 2D renderer (field, furniture, trail, HUD, menus, overlay)
  audio/       Web Audio synth (paddle hit, wall/obstacle bounce, score)
  debug/       the window.__carom automation API
  game.ts      orchestration: real-time loop, input, audio
  main.ts      entry point
specs/         the authoritative specification this implements
reference/     illustrative reference screenshots
```
