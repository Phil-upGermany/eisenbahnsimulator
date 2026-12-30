import type { SpriteName } from "../../data/spriteNames";
import { talentCar, talentHead } from "./talent2";

export const VEHICLE_HEIGHT_M = 5;
/** Farben der Fensterscheiben; bei einem Zug vor dem eigenen werden sie durchsichtig. */
export const WINDOW_COLORS = ["#161f2b", "#1d2b3a"];

type Ctx = CanvasRenderingContext2D;

function box(ctx: Ctx, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Zwei Achsen mit Drehgestellrahmen; die Schienenoberkante ist der untere Bildrand. */
function bogie(ctx: Ctx, centre: number, h: number) {
  box(ctx, "#2b2b2b", centre - 14, h - 9, 28, 4);
  for (const x of [centre - 9, centre + 9]) {
    ctx.fillStyle = "#151515";
    ctx.beginPath();
    ctx.arc(x, h - 4, 4, 0, Math.PI * 2);
    ctx.fill();
    box(ctx, "#8d8d8d", x - 1, h - 5, 2, 2);
  }
}

function pantograph(ctx: Ctx, x: number, roofY: number) {
  ctx.strokeStyle = "#222";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - 8, roofY);
  ctx.lineTo(x + 2, roofY - 4);
  ctx.lineTo(x - 4, 1);
  ctx.moveTo(x - 9, 1);
  ctx.lineTo(x + 1, 1);
  ctx.stroke();
}

function locomotive(ctx: Ctx, w: number, h: number) {
  const roof = 10;
  // Kasten mit abgeschrägten Führerständen an beiden Enden
  ctx.fillStyle = "#c8332b";
  ctx.beginPath();
  ctx.moveTo(3, h - 9);
  ctx.lineTo(3, roof + 9);
  ctx.lineTo(12, roof);
  ctx.lineTo(w - 12, roof);
  ctx.lineTo(w - 3, roof + 9);
  ctx.lineTo(w - 3, h - 9);
  ctx.fill();
  box(ctx, "#8e8e8e", 14, roof - 3, w - 28, 3);
  box(ctx, "#1d2b3a", 8, roof + 5, 10, 8);
  box(ctx, "#1d2b3a", w - 18, roof + 5, 10, 8);
  for (let x = 36; x < w - 44; x += 14) box(ctx, "#8f231d", x, roof + 5, 9, 10);
  box(ctx, "#eee", 3, h - 14, w - 6, 2);
  box(ctx, "#ffe9a0", w - 6, h - 17, 3, 2);
  pantograph(ctx, 34, roof - 3);
  pantograph(ctx, w - 30, roof - 3);
  bogie(ctx, 30, h);
  bogie(ctx, w - 30, h);
}

/** Offener Güterwagen; beladen mit sichtbarem Schüttgut. */
function gondola(ctx: Ctx, w: number, h: number, loaded: boolean) {
  const top = h - 27;
  if (loaded) {
    ctx.fillStyle = "#3a3a3a";
    ctx.beginPath();
    ctx.moveTo(6, top);
    ctx.lineTo(w * 0.28, top - 7);
    ctx.lineTo(w * 0.5, top - 3);
    ctx.lineTo(w * 0.72, top - 7);
    ctx.lineTo(w - 6, top);
    ctx.fill();
  }
  box(ctx, "#8a5a3b", 5, top, w - 10, 17);
  box(ctx, "#6d442b", 5, top, w - 10, 2);
  for (let x = 6; x < w - 8; x += 12) box(ctx, "#6d442b", x, top, 2, 17);
  box(ctx, "#b07a55", w / 2 - 8, top + 3, 16, 14);
  box(ctx, "#2b2b2b", 2, h - 10, w - 4, 2);
  box(ctx, "#777", 0, h - 11, 2, 3);
  box(ctx, "#777", w - 2, h - 11, 2, 3);
  bogie(ctx, 20, h);
  bogie(ctx, w - 20, h);
}

type Drawer = (ctx: Ctx, w: number, h: number) => void;

/** Für einfachere Bilder, die noch mit 8 Bildpunkten je Meter gezeichnet sind. */
const coarse =
  (draw: Drawer): Drawer =>
  (ctx, w, h) => {
    ctx.scale(2, 2);
    draw(ctx, w / 2, h / 2);
  };

const DRAWERS: Record<SpriteName, Drawer> = {
  locomotive: coarse(locomotive),
  emuHead: (ctx, w, h) => talentHead(ctx, w, h, true),
  emuCar: talentCar,
  emuTail: (ctx, w, h) => {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    talentHead(ctx, w, h, false);
  },
  gondolaEmpty: coarse((ctx, w, h) => gondola(ctx, w, h, false)),
  gondolaLoaded: coarse((ctx, w, h) => gondola(ctx, w, h, true)),
};

export function drawVehicle(ctx: Ctx, sprite: SpriteName, w: number, h: number) {
  DRAWERS[sprite](ctx, w, h);
}
