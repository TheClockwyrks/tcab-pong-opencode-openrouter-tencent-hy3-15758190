// The deterministic, render-free simulation core.
//
// This module contains all gameplay state and the fixed-timestep physics. It
// never touches the canvas, the DOM, the audio system, or wall-clock time, so
// it can be stepped and reproduced exactly from code (see specs/balls.md and
// specs/instrumentation.md).

import {
  BALL_R,
  COUNTDOWN_TIME,
  DT,
  FIELD_H,
  FIELD_W,
  LEFT_PADDLE_CX,
  OB_AMP,
  OB_A_BASE,
  OB_B_BASE,
  OB_HALF_H,
  OB_HALF_W,
  OB_PERIOD,
  OB_ROT_DEG_PER_S,
  PADDLE_CLAMP_MAX,
  PADDLE_CLAMP_MIN,
  PADDLE_HALF_H,
  PADDLE_SPEED,
  PADDLE_W,
  RIGHT_PADDLE_CX,
  SERVE_MAX_ANGLE,
  SERVE_SPEED,
  SPEED_CAP,
  SPEED_MULT,
  SPIN_GAIN,
  SPIN_HALF_LIFE,
  SPIN_MAX,
  TRAIL_TIME,
  WIN_MARGIN,
  WIN_SCORE,
  AI_SPEED,
} from "./constants";
import { Rng } from "./rng";

export type Screen =
  | "title"
  | "howto"
  | "countdown"
  | "playing"
  | "paused"
  | "matchover";
export type Mode = "solo" | "versus";
export type Side = "left" | "right";

export interface Paddle {
  cy: number;
  vy: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  held: boolean;
}

export interface ObstaclePose {
  cx: number;
  cy: number;
  theta: number;
}

export interface Snapshot {
  version: number;
  screen: Screen;
  mode: Mode;
  score: { p1: number; p2: number };
  winner: Side | null;
  muted: boolean;
  paddles: { left: { cy: number; vy: number }; right: { cy: number; vy: number } };
  ball: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    speed: number;
    spin: number;
    held: boolean;
  };
  obstacles: ObstaclePose[];
  simTime: number;
}

export type SimEvent = "paddle" | "wall" | "obstacle" | "score";

const TITLE_ITEMS = ["SOLO", "VERSUS", "HOW TO PLAY"] as const;
const PAUSED_ITEMS = ["RESUME", "RESTART", "QUIT TO MENU"] as const;
const MATCHOVER_ITEMS = ["PLAY AGAIN", "MENU"] as const;

const DEG = Math.PI / 180;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function isUp(code: string): boolean {
  return code === "ArrowUp" || code === "KeyW";
}
function isDown(code: string): boolean {
  return code === "ArrowDown" || code === "KeyS";
}
function isConfirm(code: string): boolean {
  return code === "Enter" || code === "Space";
}
function isBack(code: string): boolean {
  return code === "Escape";
}
function isMovement(code: string): boolean {
  return isUp(code) || isDown(code);
}

export class Sim {
  // Match / screen state.
  mode: Mode | null = null;
  screen: Screen = "title";
  score = { p1: 0, p2: 0 };
  winner: Side | null = null;
  muted = false;

  // Paddles.
  paddles: { left: Paddle; right: Paddle } = {
    left: { cy: FIELD_H / 2, vy: 0 },
    right: { cy: FIELD_H / 2, vy: 0 },
  };

  // Ball.
  ball: Ball = {
    x: FIELD_W / 2,
    y: FIELD_H / 2,
    vx: 0,
    vy: 0,
    spin: 0,
    held: true,
  };

  // Motion trail: a fixed recent slice of travel, in simulation time.
  trail: { x: number; y: number; t: number }[] = [];

  // Obstacle clock and freeze flag.
  obstacleClock = 0;
  obstacleFrozen = false;

  // Serve direction and countdown.
  private serveToward: Side = "left";
  countdownTimer = 0;

  // Randomness (seedable).
  seed = 0x1234abcd;
  private rng = new Rng(this.seed);

  // Accumulated simulation time.
  simTime = 0;

  // Input: held movement keys.
  held = new Set<string>();

  // Debug control state.
  driverControl = false;
  aiEnabled = false;
  forcedVy = { left: 0, right: 0 };

  // AI smoothing target.
  private aiTarget = FIELD_H / 2;

  // Menu selection indices.
  titleIndex = 0;
  pausedIndex = 0;
  matchoverIndex = 0;
  private prevScreen: Screen = "playing";

  // Per-tick previous ball position (for plane-crossing paddle detection).
  private prevX = FIELD_W / 2;
  private prevY = FIELD_H / 2;

  // ---- Public API -------------------------------------------------------

  reset(options?: { seed?: number }): void {
    if (options && typeof options.seed === "number") {
      this.seed = options.seed >>> 0;
    }
    this.rng = new Rng(this.seed);
    this.mode = null;
    this.screen = "title";
    this.score = { p1: 0, p2: 0 };
    this.winner = null;
    this.paddles.left = { cy: FIELD_H / 2, vy: 0 };
    this.paddles.right = { cy: FIELD_H / 2, vy: 0 };
    this.ball = {
      x: FIELD_W / 2,
      y: FIELD_H / 2,
      vx: 0,
      vy: 0,
      spin: 0,
      held: true,
    };
    this.trail = [];
    this.obstacleClock = 0;
    this.obstacleFrozen = false;
    this.serveToward = "left";
    this.countdownTimer = 0;
    this.simTime = 0;
    this.held.clear();
    this.driverControl = false;
    this.aiEnabled = false;
    this.forcedVy = { left: 0, right: 0 };
    this.aiTarget = FIELD_H / 2;
    this.titleIndex = 0;
    this.pausedIndex = 0;
    this.matchoverIndex = 0;
    this.prevScreen = "playing";
    this.prevX = FIELD_W / 2;
    this.prevY = FIELD_H / 2;
  }

  // Advance the simulation by exactly `ticks` fixed steps. Returns the events
  // that occurred (for audio). Only live screens (countdown/playing) move the
  // physics; menus, pause, and match-over are inert to stepping.
  step(ticks: number): SimEvent[] {
    if (!Number.isInteger(ticks) || ticks < 0) {
      throw new Error("step(ticks) requires a non-negative integer number of ticks");
    }
    const events: SimEvent[] = [];
    for (let i = 0; i < ticks; i++) {
      this.tickOnce(events);
    }
    return events;
  }

  startMatch(mode: Mode): void {
    this.mode = mode;
    this.score = { p1: 0, p2: 0 };
    this.winner = null;
    this.paddles.left = { cy: FIELD_H / 2, vy: 0 };
    this.paddles.right = { cy: FIELD_H / 2, vy: 0 };
    this.aiTarget = FIELD_H / 2;
    this.serveToward = "left";
    this.obstacleClock = 0;
    this.obstacleFrozen = false;
    this.resetBallToCenter();
    this.screen = "countdown";
    this.countdownTimer = COUNTDOWN_TIME;
  }

  serve(): void {
    if (this.screen === "countdown") {
      this.serveBall();
      this.screen = "playing";
    } else if (this.screen === "playing") {
      this.serveBall();
    }
  }

  setScore(p1: number, p2: number): void {
    this.score.p1 = Math.max(0, Math.floor(p1));
    this.score.p2 = Math.max(0, Math.floor(p2));
  }

  setPaddle(side: Side, state: { cy?: number; vy?: number }): void {
    this.engageDriver();
    const p = this.paddles[side];
    if (typeof state.cy === "number") {
      p.cy = clamp(state.cy, PADDLE_CLAMP_MIN, PADDLE_CLAMP_MAX);
    }
    if (typeof state.vy === "number") {
      this.forcedVy[side] = state.vy;
      p.vy = state.vy;
    }
  }

  setBall(_index: number, state: {
    x?: number;
    y?: number;
    vx?: number;
    vy?: number;
    spin?: number;
  }): void {
    this.engageDriver();
    const b = this.ball;
    if (typeof state.x === "number") b.x = state.x;
    if (typeof state.y === "number") b.y = state.y;
    if (typeof state.vx === "number") b.vx = state.vx;
    if (typeof state.vy === "number") b.vy = state.vy;
    if (typeof state.spin === "number") b.spin = state.spin;
    b.held = false;
    this.prevX = b.x;
    this.prevY = b.y;
  }

  setAiControl(enabled: boolean): void {
    this.engageDriver();
    this.aiEnabled = !!enabled;
  }

  setObstacleClock(t: number): void {
    this.obstacleFrozen = true;
    this.obstacleClock = t;
  }

  // Keyboard handling (shared by the real keyboard and the debug injection).
  handleKeyDown(code: string): void {
    if (code === "KeyM") {
      this.muted = !this.muted;
      return;
    }
    switch (this.screen) {
      case "title":
        if (isUp(code)) this.titleIndex = (this.titleIndex + TITLE_ITEMS.length - 1) % TITLE_ITEMS.length;
        else if (isDown(code)) this.titleIndex = (this.titleIndex + 1) % TITLE_ITEMS.length;
        else if (isConfirm(code)) this.confirmTitle();
        break;
      case "howto":
        if (isBack(code) || isConfirm(code)) this.screen = "title";
        break;
      case "countdown":
      case "playing":
        if (isMovement(code)) this.held.add(code);
        if (code === "Escape" || code === "KeyP") {
          this.prevScreen = this.screen;
          this.screen = "paused";
          this.pausedIndex = 0;
        }
        break;
      case "paused":
        if (isUp(code)) this.pausedIndex = (this.pausedIndex + PAUSED_ITEMS.length - 1) % PAUSED_ITEMS.length;
        else if (isDown(code)) this.pausedIndex = (this.pausedIndex + 1) % PAUSED_ITEMS.length;
        else if (isConfirm(code)) this.confirmPaused();
        else if (isBack(code)) this.resumeFromPause();
        break;
      case "matchover":
        if (isUp(code)) this.matchoverIndex = (this.matchoverIndex + MATCHOVER_ITEMS.length - 1) % MATCHOVER_ITEMS.length;
        else if (isDown(code)) this.matchoverIndex = (this.matchoverIndex + 1) % MATCHOVER_ITEMS.length;
        else if (isConfirm(code)) this.confirmMatchover();
        else if (isBack(code)) this.screen = "title";
        break;
    }
  }

  handleKeyUp(code: string): void {
    this.held.delete(code);
  }

  snapshot(): Snapshot {
    const b = this.ball;
    return {
      version: 1,
      screen: this.screen,
      mode: this.mode ?? "versus",
      score: { p1: this.score.p1, p2: this.score.p2 },
      winner: this.winner,
      muted: this.muted,
      paddles: {
        left: { cy: this.paddles.left.cy, vy: this.paddles.left.vy },
        right: { cy: this.paddles.right.cy, vy: this.paddles.right.vy },
      },
      ball: {
        x: b.x,
        y: b.y,
        vx: b.vx,
        vy: b.vy,
        speed: Math.hypot(b.vx, b.vy),
        spin: b.spin,
        held: b.held,
      },
      obstacles: this.getObstacles(),
      simTime: this.simTime,
    };
  }

  getObstacles(): ObstaclePose[] {
    const t = this.obstacleClock;
    const phase = Math.sin((2 * Math.PI * t) / OB_PERIOD);
    let deg = (OB_ROT_DEG_PER_S * t) % 360;
    if (deg < 0) deg += 360;
    const theta = deg * DEG;
    const aCy = OB_A_BASE.y + OB_AMP * phase;
    const bCy = OB_B_BASE.y - OB_AMP * phase;
    return [
      { cx: OB_A_BASE.x, cy: aCy, theta },
      { cx: OB_B_BASE.x, cy: bCy, theta },
    ];
  }

  // ---- Internals --------------------------------------------------------

  private engageDriver(): void {
    this.driverControl = true;
    this.obstacleFrozen = true;
    this.aiEnabled = false;
  }

  private resetBallToCenter(): void {
    const b = this.ball;
    b.x = FIELD_W / 2;
    b.y = FIELD_H / 2;
    b.vx = 0;
    b.vy = 0;
    b.spin = 0;
    b.held = true;
    this.trail = [];
    this.prevX = b.x;
    this.prevY = b.y;
  }

  private serveBall(): void {
    const b = this.ball;
    const angle = this.rng.signed(SERVE_MAX_ANGLE) * DEG;
    const dir = this.serveToward === "left" ? -1 : 1;
    b.x = FIELD_W / 2;
    b.y = FIELD_H / 2;
    b.vx = dir * SERVE_SPEED * Math.cos(angle);
    b.vy = SERVE_SPEED * Math.sin(angle);
    b.spin = 0;
    b.held = false;
    this.trail = [];
    this.prevX = b.x;
    this.prevY = b.y;
  }

  private confirmTitle(): void {
    const item = TITLE_ITEMS[this.titleIndex];
    if (item === "SOLO") this.startMatch("solo");
    else if (item === "VERSUS") this.startMatch("versus");
    else this.screen = "howto";
  }

  private confirmPaused(): void {
    const item = PAUSED_ITEMS[this.pausedIndex];
    if (item === "RESUME") this.resumeFromPause();
    else if (item === "RESTART") {
      if (this.mode) this.startMatch(this.mode);
    } else this.screen = "title";
  }

  private resumeFromPause(): void {
    this.screen = this.prevScreen === "paused" ? "playing" : this.prevScreen;
  }

  private confirmMatchover(): void {
    const item = MATCHOVER_ITEMS[this.matchoverIndex];
    if (item === "PLAY AGAIN" && this.mode) this.startMatch(this.mode);
    else this.screen = "title";
  }

  private inputVy(up: boolean, down: boolean): number {
    if (up && !down) return -PADDLE_SPEED;
    if (down && !up) return PADDLE_SPEED;
    return 0;
  }

  private leftVy(): number {
    if (this.driverControl) return this.forcedVy.left;
    const up = this.held.has("KeyW") || (this.mode === "solo" && this.held.has("ArrowUp"));
    const down = this.held.has("KeyS") || (this.mode === "solo" && this.held.has("ArrowDown"));
    return this.inputVy(up, down);
  }

  private rightVy(): number {
    if (this.driverControl && this.aiEnabled && this.mode === "solo") return this.aiVy();
    if (this.driverControl) return this.forcedVy.right;
    if (this.mode === "versus") {
      return this.inputVy(this.held.has("ArrowUp"), this.held.has("ArrowDown"));
    }
    return this.aiVy();
  }

  private aiVy(): number {
    let target = FIELD_H / 2;
    const b = this.ball;
    if (!b.held && b.vx > 0) {
      const tHit = (RIGHT_PADDLE_CX - b.x) / b.vx;
      let predicted = b.y + b.vy * tHit;
      predicted = this.foldWalls(predicted);
      target = predicted;
    }
    const k = 1 - Math.exp(-DT / 0.12);
    this.aiTarget += (target - this.aiTarget) * k;
    const diff = this.aiTarget - this.paddles.right.cy;
    if (Math.abs(diff) <= 10) return 0;
    return Math.sign(diff) * AI_SPEED;
  }

  private foldWalls(v: number): number {
    const lo = PADDLE_CLAMP_MIN;
    const hi = PADDLE_CLAMP_MAX;
    const span = hi - lo;
    let x = v - lo;
    if (x < 0) x = -x;
    x = x % (2 * span);
    if (x > span) x = 2 * span - x;
    return lo + x;
  }

  private tickOnce(events: SimEvent[]): void {
    if (this.screen !== "countdown" && this.screen !== "playing") return;
    this.simTime += DT;
    if (!this.obstacleFrozen) this.obstacleClock += DT;

    // Paddles.
    const lvy = this.leftVy();
    const rvy = this.rightVy();
    this.integratePaddle(this.paddles.left, lvy);
    this.integratePaddle(this.paddles.right, rvy);

    if (this.screen === "countdown") {
      this.countdownTimer -= DT;
      if (this.countdownTimer <= 0) {
        this.serveBall();
        this.screen = "playing";
      }
      return;
    }

    // Playing: move the ball.
    this.stepBall(events);
  }

  private integratePaddle(p: Paddle, vy: number): void {
    p.vy = vy;
    p.cy += vy * DT;
    if (p.cy < PADDLE_CLAMP_MIN) p.cy = PADDLE_CLAMP_MIN;
    if (p.cy > PADDLE_CLAMP_MAX) p.cy = PADDLE_CLAMP_MAX;
  }

  private stepBall(events: SimEvent[]): void {
    const b = this.ball;
    this.prevX = b.x;
    this.prevY = b.y;

    // 1. Spin acceleration: lateral, perpendicular to travel, magnitude |spin|.
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 1e-6 && Math.abs(b.spin) > 1e-9) {
      const dx = b.vx / speed;
      const dy = b.vy / speed;
      // Perpendicular (rotate direction +90deg): (-dy, dx).
      b.vx += -dy * b.spin * DT;
      b.vy += dx * b.spin * DT;
    }
    // Spin decays exponentially (half-life).
    b.spin *= Math.pow(0.5, DT / SPIN_HALF_LIFE);

    // 2. Advance.
    b.x += b.vx * DT;
    b.y += b.vy * DT;

    // 3. Collisions.
    this.resolveWalls(events);
    this.resolvePaddle(this.paddles.left, true, events);
    this.resolvePaddle(this.paddles.right, false, events);
    const obs = this.getObstacles();
    this.resolveObstacle(obs[0].cx, obs[0].cy, obs[0].theta, events);
    this.resolveObstacle(obs[1].cx, obs[1].cy, obs[1].theta, events);

    // Record trail.
    this.pushTrail();

    // 4. Goal check.
    this.checkGoal(events);
  }

  private pushTrail(): void {
    const b = this.ball;
    this.trail.push({ x: b.x, y: b.y, t: this.simTime });
    const cutoff = this.simTime - TRAIL_TIME;
    while (this.trail.length && this.trail[0].t < cutoff) this.trail.shift();
  }

  private resolveWalls(events: SimEvent[]): void {
    const b = this.ball;
    if (b.y - BALL_R < 0) {
      b.y = BALL_R;
      b.vy = Math.abs(b.vy);
      events.push("wall");
    } else if (b.y + BALL_R > FIELD_H) {
      b.y = FIELD_H - BALL_R;
      b.vy = -Math.abs(b.vy);
      events.push("wall");
    }
  }

  private resolvePaddle(p: Paddle, isLeft: boolean, events: SimEvent[]): void {
    const b = this.ball;
    const face = isLeft
      ? LEFT_PADDLE_CX + PADDLE_W / 2
      : RIGHT_PADDLE_CX - PADDLE_W / 2;
    const y0 = p.cy - PADDLE_HALF_H;
    const y1 = p.cy + PADDLE_HALF_H;
    const withinY = b.y >= y0 - BALL_R && b.y <= y1 + BALL_R;
    if (!withinY) return;

    if (isLeft) {
      if (
        this.prevX - BALL_R > face &&
        b.x - BALL_R <= face &&
        b.vx < 0
      ) {
        this.doPaddleBounce(p, true, face, events);
      }
    } else {
      if (
        this.prevX + BALL_R < face &&
        b.x + BALL_R >= face &&
        b.vx > 0
      ) {
        this.doPaddleBounce(p, false, face, events);
      }
    }
  }

  private doPaddleBounce(p: Paddle, isLeft: boolean, face: number, events: SimEvent[]): void {
    const b = this.ball;
    const offset = clamp((b.y - p.cy) / PADDLE_HALF_H, -1, 1);
    const theta = offset * (55 * DEG);
    const speed = Math.min(Math.hypot(b.vx, b.vy) * SPEED_MULT, SPEED_CAP);
    const dir = isLeft ? 1 : -1; // toward the opponent
    b.vx = dir * speed * Math.cos(theta);
    b.vy = speed * Math.sin(theta);
    b.spin = clamp(b.spin + p.vy * SPIN_GAIN, -SPIN_MAX, SPIN_MAX);
    // Park the ball just off the front face so it cannot re-trigger.
    b.x = face + (isLeft ? BALL_R + 0.5 : -(BALL_R + 0.5));
    events.push("paddle");
  }

  private resolveObstacle(cx: number, cy: number, theta: number, events: SimEvent[]): void {
    const b = this.ball;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const dx = b.x - cx;
    const dy = b.y - cy;
    // Into local frame (rotate by -theta).
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;
    const qx = clamp(lx, -OB_HALF_W, OB_HALF_W);
    const qy = clamp(ly, -OB_HALF_H, OB_HALF_H);
    const ddx = lx - qx;
    const ddy = ly - qy;
    const d2 = ddx * ddx + ddy * ddy;
    if (d2 >= BALL_R * BALL_R) return;

    let nlx: number;
    let nly: number;
    if (d2 > 1e-9) {
      const d = Math.sqrt(d2);
      nlx = ddx / d;
      nly = ddy / d;
    } else {
      // Center inside: use least-penetration axis.
      const penX = OB_HALF_W - Math.abs(lx);
      const penY = OB_HALF_H - Math.abs(ly);
      if (penX < penY) {
        nlx = lx < 0 ? -1 : 1;
        nly = 0;
      } else {
        nlx = 0;
        nly = ly < 0 ? -1 : 1;
      }
    }
    // Back to world frame (rotate by +theta).
    const nx = nlx * cos - nly * sin;
    const ny = nlx * sin + nly * cos;
    const vdotn = b.vx * nx + b.vy * ny;
    if (vdotn < 0) {
      b.vx -= 2 * vdotn * nx;
      b.vy -= 2 * vdotn * ny;
      events.push("obstacle");
    }
    // Push out along the normal so it no longer overlaps.
    const d = Math.sqrt(Math.max(d2, 1e-9));
    const overlap = BALL_R - d;
    b.x += nx * (overlap + 0.01);
    b.y += ny * (overlap + 0.01);
  }

  private checkGoal(events: SimEvent[]): void {
    const b = this.ball;
    if (b.x > FIELD_W) {
      this.scorePoint("p1", "right", events);
    } else if (b.x < 0) {
      this.scorePoint("p2", "left", events);
    }
  }

  private scorePoint(scorer: Side, scoredOn: Side, events: SimEvent[]): void {
    events.push("score");
    if (scorer === "p1") this.score.p1++;
    else this.score.p2++;

    const win =
      (this.score.p1 >= WIN_SCORE && this.score.p1 - this.score.p2 >= WIN_MARGIN) ||
      (this.score.p2 >= WIN_SCORE && this.score.p2 - this.score.p1 >= WIN_MARGIN);

    if (win) {
      this.winner = this.score.p1 > this.score.p2 ? "left" : "right";
      this.screen = "matchover";
      return;
    }

    // Re-serve toward the player who was just scored on.
    this.serveToward = scoredOn;
    this.resetBallToCenter();
    this.screen = "countdown";
    this.countdownTimer = COUNTDOWN_TIME;
  }
}
