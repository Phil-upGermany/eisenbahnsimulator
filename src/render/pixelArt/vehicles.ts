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
import { carCarrier, hopper, logs, tank } from "./specialWagons";
import { talentCar, talentHead } from "./talent2";

export const VEHICLE_HEIGHT_M = 5;
/** Farben der Fensterscheiben; bei einem Zug vor dem eigenen werden sie durchsichtig. */
export const WINDOW_COLORS = ["#161f2b", "#1d2b3a"];

type Ctx = CanvasRenderingContext2D;

type Drawer = (ctx: Ctx, w: number, h: number, turned: boolean, raised: number) => void;

const DRAWERS: Record<SpriteName, Drawer> = {
  locomotive: electricLoco,
  emuHead: (ctx, w, h, _turned, raised) => talentHead(ctx, w, h, true, raised),
  emuCar: talentCar,
  emuTail: (ctx, w, h) => {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    talentHead(ctx, w, h, false);
  },
  gondolaEmpty: (ctx, w, h) => gondola(ctx, w, h, false),
  gondolaLoaded: (ctx, w, h) => gondola(ctx, w, h, true),
  iceHead: (ctx, w, h, _turned, raised) => iceHead(ctx, w, h, true, raised),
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
  tank,
  carCarrierEmpty: (ctx, w, h) => carCarrier(ctx, w, h, false),
  carCarrierLoaded: (ctx, w, h) => carCarrier(ctx, w, h, true),
  hopperEmpty: (ctx, w, h) => hopper(ctx, w, h, false),
  hopperLoaded: (ctx, w, h) => hopper(ctx, w, h, true),
  logsEmpty: (ctx, w, h) => logs(ctx, w, h, false),
  logsLoaded: (ctx, w, h) => logs(ctx, w, h, true),
};

/** Wagen mit Bug werden für die Fahrt nach links im Ganzen gespiegelt. */
export const isMirrored = (sprite: SpriteName) => /Head|Tail/.test(sprite);
/** Trägt Schrift und darf deshalb nicht gespiegelt werden, hat aber vorn ein anderes Licht. */
export const hasTurnedImage = (sprite: SpriteName) => sprite === "locomotive";

/** Auf diesen Wagen sitzt der Stromabnehmer, der sich beim eigenen Zug bewegt. */
export const hasPantograph = (sprite: SpriteName) =>
  sprite === "locomotive" || sprite === "emuHead" || sprite === "iceHead";

/** `raised`: Stellung des Stromabnehmers, 0 = unten, 1 = am Fahrdraht. */
export function drawVehicle(
  ctx: Ctx,
  sprite: SpriteName,
  w: number,
  h: number,
  turned = false,
  raised = 1,
) {
  DRAWERS[sprite](ctx, w, h, turned, raised);
}
