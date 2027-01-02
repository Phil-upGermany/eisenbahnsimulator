import type { SpriteName } from "../../data/spriteNames";
import {
  containerBlue,
  containerEmpty,
  containerMixed,
  containerRed,
  electricLoco,
  gondola,
} from "./freight";
import { doubleDecker, iceCar, iceHead } from "./passenger";
import { talentCar, talentHead } from "./talent2";

export const VEHICLE_HEIGHT_M = 5;
/** Farben der Fensterscheiben; bei einem Zug vor dem eigenen werden sie durchsichtig. */
export const WINDOW_COLORS = ["#161f2b", "#1d2b3a"];

type Ctx = CanvasRenderingContext2D;

type Drawer = (ctx: Ctx, w: number, h: number, turned?: boolean) => void;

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
  containerEmpty,
  containerRed,
  containerBlue,
  containerMixed,
};

/** Wagen mit Bug werden für die Fahrt nach links im Ganzen gespiegelt. */
export const isMirrored = (sprite: SpriteName) => /Head|Tail/.test(sprite);
/** Trägt Schrift und darf deshalb nicht gespiegelt werden, hat aber vorn ein anderes Licht. */
export const hasTurnedImage = (sprite: SpriteName) => sprite === "locomotive";

export function drawVehicle(ctx: Ctx, sprite: SpriteName, w: number, h: number, turned = false) {
  DRAWERS[sprite](ctx, w, h, turned);
}
