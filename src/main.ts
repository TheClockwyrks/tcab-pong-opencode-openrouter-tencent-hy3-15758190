import { Game } from "./game";
import { installDebugApi } from "./debug/api";

const canvas = document.getElementById("stage") as HTMLCanvasElement | null;
if (!canvas) throw new Error("#stage canvas not found");

const game = new Game(canvas);
installDebugApi(game.sim, game);
