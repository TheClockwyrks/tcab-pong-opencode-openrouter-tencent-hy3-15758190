// Canvas 2D renderer. Reads simulation state and draws the field, furniture,
// ball (with motion trail), HUD, menus, and the debug overlay. It never mutates
// simulation state.

import {
  BALL_R,
  COLORS,
  FIELD_H,
  FIELD_W,
  LEFT_PADDLE_CX,
  PADDLE_HALF_H,
  RIGHT_PADDLE_CX,
} from "../core/constants";
import type { Sim, Screen } from "../core/sim";

const MONO =
  'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace';

export class Renderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private scale = 1;
  private offX = 0;
  private offY = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    this.ctx = ctx;
    this.resize();
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(w * dpr));
    this.canvas.height = Math.max(1, Math.floor(h * dpr));
    this.canvas.style.width = w + "px";
    this.canvas.style.height = h + "px";
    this.scale = Math.min(this.canvas.width / FIELD_W, this.canvas.height / FIELD_H);
    this.offX = (this.canvas.width - FIELD_W * this.scale) / 2;
    this.offY = (this.canvas.height - FIELD_H * this.scale) / 2;
  }

  draw(sim: Sim, overlayOn: boolean): void {
    const ctx = this.ctx;
    // Full-canvas background (also the letterbox).
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    ctx.save();
    ctx.setTransform(this.scale, 0, 0, this.scale, this.offX, this.offY);

    // Clip to the field.
    ctx.beginPath();
    ctx.rect(0, 0, FIELD_W, FIELD_H);
    ctx.clip();

    const screen = sim.screen;
    const inMatch =
      screen === "countdown" ||
      screen === "playing" ||
      screen === "paused" ||
      screen === "matchover";

    if (inMatch) {
      this.drawFurniture(sim, false);
      this.drawScores(sim);
      this.drawModeLabel(sim);
      if (screen === "countdown") this.drawCountdown(sim);
      if (screen === "paused") this.drawPaused(sim);
      if (screen === "matchover") this.drawMatchOver(sim);
    } else {
      // Title / how-to: dim the field furniture behind the menu.
      this.drawFurniture(sim, true);
      if (screen === "title") this.drawTitle(sim);
      else if (screen === "howto") this.drawHowTo();
    }

    if (overlayOn) this.drawOverlay(sim);

    ctx.restore();
  }

  // ---- Furniture --------------------------------------------------------

  private drawFurniture(sim: Sim, dim: boolean): void {
    const ctx = this.ctx;
    if (dim) ctx.globalAlpha = 0.35;

    this.drawNet();
    for (const o of sim.getObstacles()) {
      this.drawObstacle(o.cx, o.cy, o.theta);
    }
    this.drawPaddle(LEFT_PADDLE_CX, sim.paddles.left.cy, COLORS.p1);
    this.drawPaddle(RIGHT_PADDLE_CX, sim.paddles.right.cy, COLORS.p2);
    if (!sim.ball.held) this.drawTrail(sim);
    this.drawBall(sim.ball.x, sim.ball.y);

    ctx.globalAlpha = 1;
  }

  private drawNet(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = COLORS.net;
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 18]);
    ctx.beginPath();
    ctx.moveTo(FIELD_W / 2, 0);
    ctx.lineTo(FIELD_W / 2, FIELD_H);
    ctx.stroke();
    ctx.restore();
  }

  private drawObstacle(cx: number, cy: number, theta: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(theta);
    ctx.shadowColor = COLORS.obstacle;
    ctx.shadowBlur = 22;
    ctx.fillStyle = COLORS.obstacle;
    ctx.beginPath();
    ctx.roundRect(-10, -70, 20, 140, 8);
    ctx.fill();
    ctx.restore();
  }

  private drawPaddle(cx: number, cy: number, color: string): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 20;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(cx - 8, cy - PADDLE_HALF_H, 16, PADDLE_HALF_H * 2, 7);
    ctx.fill();
    ctx.restore();
  }

  private drawTrail(sim: Sim): void {
    const ctx = this.ctx;
    const tr = sim.trail;
    if (tr.length < 2) return;
    ctx.save();
    ctx.shadowColor = COLORS.ball;
    ctx.shadowBlur = 12;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const n = tr.length;
    for (let i = 1; i < n; i++) {
      const a = tr[i - 1];
      const b = tr[i];
      const f = i / (n - 1); // 0 = oldest, 1 = newest (at the ball)
      ctx.strokeStyle = COLORS.ball;
      ctx.globalAlpha = 0.04 + 0.55 * f;
      ctx.lineWidth = 1 + BALL_R * 1.7 * f;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBall(x: number, y: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = COLORS.ball;
    ctx.shadowBlur = 18;
    ctx.fillStyle = COLORS.ball;
    ctx.beginPath();
    ctx.arc(x, y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawScores(sim: Sim): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = `700 76px ${MONO}`;
    ctx.shadowColor = COLORS.p1;
    ctx.shadowBlur = 14;
    ctx.fillStyle = COLORS.p1;
    ctx.fillText(String(sim.score.p1), 520, 36);
    ctx.shadowColor = COLORS.p2;
    ctx.fillStyle = COLORS.p2;
    ctx.fillText(String(sim.score.p2), 760, 36);
    ctx.restore();
  }

  private drawModeLabel(sim: Sim): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `600 22px ${MONO}`;
    ctx.fillStyle = COLORS.textDim;
    const label = sim.mode ? sim.mode.toUpperCase() : "";
    ctx.fillText(label, 24, 30);
    ctx.restore();
  }

  // ---- Screens ----------------------------------------------------------

  private drawTitle(sim: Sim): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.shadowColor = COLORS.p1;
    ctx.shadowBlur = 36;
    ctx.fillStyle = COLORS.text;
    ctx.font = `800 132px ${MONO}`;
    ctx.fillText("CAROM", FIELD_W / 2, 220);

    ctx.shadowBlur = 0;
    ctx.fillStyle = COLORS.textDim;
    ctx.font = `600 30px ${MONO}`;
    ctx.fillText("N E O N   P A D D L E   D U E L", FIELD_W / 2, 300);

    const items = ["SOLO", "VERSUS", "HOW TO PLAY"];
    items.forEach((item, i) => {
      const selected = i === sim.titleIndex;
      ctx.font = selected ? `700 44px ${MONO}` : `500 40px ${MONO}`;
      ctx.fillStyle = selected ? COLORS.p1 : COLORS.textDim;
      ctx.shadowColor = selected ? COLORS.p1 : "transparent";
      ctx.shadowBlur = selected ? 18 : 0;
      const text = selected ? `> ${item} <` : item;
      ctx.fillText(text, FIELD_W / 2, 400 + i * 64);
    });

    ctx.shadowBlur = 0;
    ctx.fillStyle = COLORS.textDim;
    ctx.font = `500 20px ${MONO}`;
    ctx.fillText("W/S or ↑/↓ to choose   •   ENTER to select", FIELD_W / 2, 660);
    ctx.restore();
  }

  private drawHowTo(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.text;
    ctx.font = `700 48px ${MONO}`;
    ctx.fillText("HOW TO PLAY", FIELD_W / 2, 120);

    const lines = [
      "Move your paddle with W / S (or ↑ / ↓) to keep the ball in play.",
      "",
      "A paddle hit curves the ball: swipe up or down as you strike to bend",
      "its flight with spin — shape bank shots around the obstacles.",
      "",
      "Two rotating obstacles sweep the mid-field. Read their angle and",
      "use them to bank the ball past your opponent.",
      "",
      "First to 11 wins, by 2. Press P or ESC to pause, M to mute.",
    ];
    ctx.font = `400 24px ${MONO}`;
    ctx.fillStyle = COLORS.textDim;
    lines.forEach((line, i) => {
      ctx.fillText(line, FIELD_W / 2, 210 + i * 38);
    });

    ctx.fillStyle = COLORS.text;
    ctx.font = `600 24px ${MONO}`;
    ctx.fillText("Press ESC or ENTER to go back", FIELD_W / 2, 640);
    ctx.restore();
  }

  private drawCountdown(sim: Sim): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const n = Math.max(1, Math.ceil(sim.countdownTimer));
    ctx.shadowColor = COLORS.ball;
    ctx.shadowBlur = 24;
    ctx.fillStyle = COLORS.text;
    ctx.font = `800 96px ${MONO}`;
    ctx.fillText(String(n), FIELD_W / 2, FIELD_H / 2 - 90);
    ctx.shadowBlur = 0;
    ctx.fillStyle = COLORS.textDim;
    ctx.font = `500 22px ${MONO}`;
    ctx.fillText("GET READY", FIELD_W / 2, FIELD_H / 2 - 20);
    ctx.restore();
  }

  private drawPaused(sim: Sim): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = "rgba(11,14,20,0.72)";
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.text;
    ctx.font = `700 56px ${MONO}`;
    ctx.fillText("PAUSED", FIELD_W / 2, 220);

    const items = ["RESUME", "RESTART", "QUIT TO MENU"];
    items.forEach((item, i) => {
      const selected = i === sim.pausedIndex;
      ctx.font = selected ? `700 40px ${MONO}` : `500 36px ${MONO}`;
      ctx.fillStyle = selected ? COLORS.p1 : COLORS.textDim;
      ctx.fillText(item, FIELD_W / 2, 340 + i * 60);
    });
    ctx.fillStyle = COLORS.textDim;
    ctx.font = `500 20px ${MONO}`;
    ctx.fillText("↑/↓ choose   •   ENTER select   •   ESC resume", FIELD_W / 2, 600);
    ctx.restore();
  }

  private drawMatchOver(sim: Sim): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = "rgba(11,14,20,0.78)";
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const winColor =
      sim.winner === "left" ? COLORS.p1 : sim.winner === "right" ? COLORS.p2 : COLORS.text;
    ctx.shadowColor = winColor;
    ctx.shadowBlur = 30;
    ctx.fillStyle = winColor;
    ctx.font = `800 64px ${MONO}`;
    const who =
      sim.winner === "left" ? "PLAYER ONE WINS" : sim.winner === "right" ? "PLAYER TWO WINS" : "MATCH OVER";
    ctx.fillText(who, FIELD_W / 2, 240);

    ctx.shadowBlur = 0;
    ctx.fillStyle = COLORS.text;
    ctx.font = `700 52px ${MONO}`;
    ctx.fillText(`${sim.score.p1}  —  ${sim.score.p2}`, FIELD_W / 2, 340);

    const items = ["PLAY AGAIN", "MENU"];
    items.forEach((item, i) => {
      const selected = i === sim.matchoverIndex;
      ctx.font = selected ? `700 40px ${MONO}` : `500 36px ${MONO}`;
      ctx.fillStyle = selected ? COLORS.p1 : COLORS.textDim;
      ctx.fillText(item, FIELD_W / 2, 450 + i * 60);
    });
    ctx.restore();
  }

  // ---- Debug overlay ----------------------------------------------------

  private drawOverlay(sim: Sim): void {
    const ctx = this.ctx;
    const s = sim.snapshot();
    const b = s.ball;
    const lines = [
      `screen: ${s.screen}   mode: ${s.mode}`,
      `score:  ${s.score.p1} - ${s.score.p2}   winner: ${s.winner ?? "-"}   muted: ${s.muted}`,
      `ball:   x=${b.x.toFixed(1)} y=${b.y.toFixed(1)} vx=${b.vx.toFixed(1)} vy=${b.vy.toFixed(1)}`,
      `        speed=${b.speed.toFixed(1)} spin=${b.spin.toFixed(1)} held=${b.held}`,
      `paddleL: cy=${s.paddles.left.cy.toFixed(1)} vy=${s.paddles.left.vy.toFixed(1)}`,
      `paddleR: cy=${s.paddles.right.cy.toFixed(1)} vy=${s.paddles.right.vy.toFixed(1)}`,
      `obst:   A(${s.obstacles[0].cx.toFixed(0)},${s.obstacles[0].cy.toFixed(0)},${(s.obstacles[0].theta * 180 / Math.PI).toFixed(0)}°)`,
      `        B(${s.obstacles[1].cx.toFixed(0)},${s.obstacles[1].cy.toFixed(0)},${(s.obstacles[1].theta * 180 / Math.PI).toFixed(0)}°)`,
      `simTime: ${s.simTime.toFixed(3)}`,
    ];

    ctx.save();
    ctx.setTransform(this.scale, 0, 0, this.scale, this.offX, this.offY);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(8, 8, 470, 16 + lines.length * 18);
    ctx.font = `14px ${MONO}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = COLORS.text;
    lines.forEach((line, i) => {
      ctx.fillText(line, 16, 16 + i * 18);
    });
    ctx.restore();
  }
}
