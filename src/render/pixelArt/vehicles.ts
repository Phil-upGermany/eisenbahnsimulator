import type { SpriteName } from "../../data/spriteNames";
import { containerBlue, containerMixed, containerRed, electricLoco, gondola } from "./freight";
import { doubleDecker, iceCar, iceHead } from "./passenger";
import { talentCar, talentHead } from "./talent2";

export const VEHICLE_HEIGHT_M = 5;
/** Farben der Fensterscheiben; bei einem Zug vor dem eigenen werden sie durchsichtig. */
export const WINDOW_COLORS = ["#161f2b", "#1d2b3a"];

type Ctx = CanvasRenderingContext2D;

type Drawer = (ctx: Ctx, w: number, h: number) => void;

const DRAWERS: Record<SpriteName, Drawer> = {
  locomotive: electricLoco,
  emuHead: (ctx, w, h) => talentHead(ctx, w, h, true),
  emuCar: talentCar,
  emuTail: (ctx, w, h) => {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    talentHead(ctx, w, h, false);
  },
  gondolaEmpty: (ctx, w, h) => gondola(ctx, w, h, false),
  gondolaLoaded: (ctx, w, h) => gondola(ctx, w, h, true),
  iceHead: (ctx, w, h) => iceHead(ctx, w, h, true),
  iceCar,
  iceTail: (ctx, w, h) => {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    iceHead(ctx, w, h, false);
  },
  doubleDecker,
  containerRed,
  containerBlue,
  containerMixed,
};

export function drawVehicle(ctx: Ctx, sprite: SpriteName, w: number, h: number) {
  DRAWERS[sprite](ctx, w, h);
}
