// The window.__carom debugging and automation API (specs/instrumentation.md).
// It drives the same systems normal play uses, so scenarios are reproducible.

import type { Game } from "../game";
import type { Mode, Side } from "../core/sim";

interface GameController {
  setAutoStep(enabled: boolean): void;
}

export function installDebugApi(sim: Game["sim"], game: GameController): void {
  const manual = () => game.setAutoStep(false);

  const api = {
    version: 1,

    reset(options?: { seed?: number }): void {
      manual();
      sim.reset(options);
    },

    step(ticks: number): unknown {
      manual();
      return sim.step(ticks);
    },

    setAutoStep(enabled: boolean): void {
      game.setAutoStep(enabled);
    },

    snapshot(): ReturnType<typeof sim.snapshot> {
      return sim.snapshot();
    },

    startMatch(mode: Mode): void {
      manual();
      sim.startMatch(mode);
    },

    serve(): void {
      manual();
      sim.serve();
    },

    setScore(p1: number, p2: number): void {
      manual();
      sim.setScore(p1, p2);
    },

    setPaddle(side: Side, state: { cy?: number; vy?: number }): void {
      manual();
      sim.setPaddle(side, state);
    },

    setBall(
      index: number,
      state: {
        x?: number;
        y?: number;
        vx?: number;
        vy?: number;
        spin?: number;
      }
    ): void {
      manual();
      sim.setBall(index, state);
    },

    setAiControl(enabled: boolean): void {
      manual();
      sim.setAiControl(enabled);
    },

    setObstacleClock(t: number): void {
      manual();
      sim.setObstacleClock(t);
    },

    keyDown(code: string): void {
      sim.handleKeyDown(code);
    },

    keyUp(code: string): void {
      sim.handleKeyUp(code);
    },

    press(code: string): void {
      sim.handleKeyDown(code);
      sim.handleKeyUp(code);
    },
  };

  (window as unknown as { __carom: typeof api }).__carom = api;
}
