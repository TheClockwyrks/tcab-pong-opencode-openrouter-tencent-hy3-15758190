// Orchestrates the simulation, rendering, audio, and the real-time loop.
// Owns the auto-step flag that the debug API can override.

import { DT } from "./core/constants";
import { Sim, type SimEvent } from "./core/sim";
import { Renderer } from "./render/renderer";
import { AudioEngine } from "./audio/audio";

export class Game {
  sim = new Sim();
  renderer: Renderer;
  audio = new AudioEngine();

  autoStep = true;
  overlayOn = false;

  private acc = 0;
  private last = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new Renderer(canvas);
    this.attachKeyboard();
    window.addEventListener("resize", () => this.renderer.resize());
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  setAutoStep(enabled: boolean): void {
    this.autoStep = enabled;
  }

  private attachKeyboard(): void {
    const prevent = new Set([
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "Space",
    ]);
    window.addEventListener("keydown", (e) => {
      if (prevent.has(e.code)) e.preventDefault();
      this.audio.unlock();
      if (e.code === "Backquote") {
        this.overlayOn = !this.overlayOn;
        return;
      }
      this.sim.handleKeyDown(e.code);
    });
    window.addEventListener("keyup", (e) => {
      this.sim.handleKeyUp(e.code);
    });
  }

  private frame = (now: number): void => {
    const dtReal = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;

    if (this.autoStep) {
      this.acc += dtReal;
      let ticks = 0;
      while (this.acc >= DT && ticks < 30) {
        this.acc -= DT;
        ticks++;
      }
      if (ticks > 0) this.advance(ticks);
    }

    this.audio.setMuted(this.sim.muted);
    this.renderer.draw(this.sim, this.overlayOn);
    requestAnimationFrame(this.frame);
  };

  private advance(ticks: number): void {
    const events = this.sim.step(ticks);
    this.playEvents(events);
  }

  private playEvents(events: SimEvent[]): void {
    for (const e of events) {
      if (e === "paddle") this.audio.paddleHit();
      else if (e === "wall") this.audio.wallBounce();
      else if (e === "obstacle") this.audio.obstacleBounce();
      else if (e === "score") this.audio.score();
    }
  }
}
