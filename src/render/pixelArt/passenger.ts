/** Reisezüge fremder Fahrten: ICE und Doppelstockwagen, eigene Zeichnung ohne Logo. */
import {
  bogie,
  bothEnds,
  box,
  DARK,
  disc,
  FRAME,
  GLASS,
  pantograph,
  RED,
  RED_DARK,
  RED_LIGHT,
  ROOF,
  SHINE,
  STEEL,
  type Ctx,
} from "./parts";

const WHITE = "#f1f2f3";
const SHADE = "#c9cdd3";
const STRIPE = "#d8262b";

function iceDoor(ctx: Ctx, x: number, h: number) {
  box(ctx, SHADE, x, 22, 20, h - 38);
  box(ctx, WHITE, x + 1, 23, 18, h - 40);
  box(ctx, GLASS, x + 5, 28, 10, 15);
}

/** Wand, Dach und Schürze zwischen `from` und `to`; Türen und Fenster kommen danach. */
function iceBody(ctx: Ctx, from: number, to: number, h: number) {
  box(ctx, WHITE, from, 18, to - from, h - 32);
  box(ctx, "#ffffff", from, 18, to - from, 2);
  box(ctx, SHADE, from, 22, to - from, 1);
  box(ctx, STRIPE, from, 47, to - from, 4);
  box(ctx, SHADE, from, h - 21, to - from, 2);
  box(ctx, FRAME, from, h - 19, to - from, 8);
  box(ctx, DARK, from, h - 12, to - from, 1);
  for (let x = from + 90; x < to - 90; x += 46) {
    box(ctx, DARK, x, h - 17, 26, 1);
    box(ctx, DARK, x, h - 14, 26, 1);
  }
}

function iceWindows(ctx: Ctx, from: number, to: number) {
  box(ctx, "#2d3643", from - 2, 27, to - from + 4, 15);
  box(ctx, GLASS, from, 28, to - from, 13);
  for (let x = from + 30; x < to - 6; x += 32) box(ctx, "#2d3643", x, 28, 3, 13);
  box(ctx, SHINE, from + 2, 29, to - from - 4, 1);
}

export function iceCar(ctx: Ctx, w: number, h: number) {
  iceBody(ctx, 3, w - 3, h);
  for (let x = 50; x < w - 60; x += 74) box(ctx, SHADE, x, 15, 46, 3);
  iceWindows(ctx, 44, w - 44);
  iceDoor(ctx, 14, h);
  iceDoor(ctx, w - 34, h);
  box(ctx, DARK, 0, 20, 3, h - 34);
  box(ctx, DARK, w - 3, 20, 3, h - 34);
  bogie(ctx, 60, h, 20, 7.5);
  bogie(ctx, w - 60, h, 20, 7.5);
}

/** Endwagen; die Spitze zeigt nach rechts. */
export function iceHead(ctx: Ctx, w: number, h: number, front: boolean, raised = 1) {
  const cab = w - 128;
  iceBody(ctx, 3, cab, h);
  const nose = () => {
    ctx.beginPath();
    ctx.moveTo(cab - 1, 18);
    ctx.bezierCurveTo(w - 84, 18, w - 44, 34, w - 7, 51);
    ctx.bezierCurveTo(w, 55, w - 2, 63, w - 14, h - 12);
    ctx.lineTo(cab - 1, h - 12);
    ctx.closePath();
  };
  ctx.fillStyle = WHITE;
  nose();
  ctx.fill();
  ctx.save();
  nose();
  ctx.clip();
  // Der rote Streifen senkt sich zur Spitze hin.
  ctx.fillStyle = STRIPE;
  ctx.beginPath();
  ctx.moveTo(cab - 1, 47);
  ctx.bezierCurveTo(w - 80, 47, w - 40, 50, w, 58);
  ctx.lineTo(w, 62);
  ctx.bezierCurveTo(w - 40, 55, w - 80, 51, cab - 1, 51);
  ctx.fill();
  box(ctx, SHADE, cab - 1, h - 21, 90, 2);
  box(ctx, FRAME, cab - 1, h - 19, 128, 8);
  // Frontscheibe, die sich in die Dachlinie schmiegt
  ctx.fillStyle = GLASS;
  ctx.beginPath();
  ctx.moveTo(w - 98, 24);
  ctx.bezierCurveTo(w - 76, 22, w - 54, 31, w - 38, 40);
  ctx.bezierCurveTo(w - 56, 44, w - 84, 42, w - 98, 40);
  ctx.fill();
  box(ctx, SHINE, w - 90, 27, 20, 2);
  ctx.restore();
  disc(ctx, front ? "#fff3b0" : "#ff4b3e", w - 21, 52, 2.5);
  box(ctx, SHADE, cab - 6, 21, 1, h - 36);

  box(ctx, SHADE, 96, 14, 130, 4);
  box(ctx, STEEL, 96, 17, 130, 1);
  pantograph(ctx, 130, front ? raised : 0);
  iceWindows(ctx, 44, cab - 40);
  iceDoor(ctx, 14, h);
  iceDoor(ctx, cab - 32, h);
  box(ctx, DARK, 0, 20, 3, h - 34);
  bogie(ctx, 60, h, 20, 7.5);
  bogie(ctx, w - 92, h, 20, 7.5);
}

function windowRow(ctx: Ctx, from: number, to: number, y: number, height: number) {
  const count = Math.max(Math.round((to - from) / 27), 1);
  const step = (to - from) / count;
  for (let i = 0; i < count; i++) {
    const x = from + i * step;
    box(ctx, RED_DARK, x, y - 1, step - 4, height + 2);
    box(ctx, GLASS, x + 1, y, step - 6, height);
    box(ctx, SHINE, x + 2, y + 1, step - 9, 1);
  }
}

export function doubleDecker(ctx: Ctx, w: number, h: number) {
  // Zwischen den Drehgestellen hängt das untere Stockwerk tiefer.
  box(ctx, RED, 3, 10, w - 6, h - 25);
  box(ctx, RED, 92, h - 16, w - 184, 6);
  box(ctx, FRAME, 92, h - 11, w - 184, 3);
  box(ctx, ROOF, 8, 6, w - 16, 5);
  box(ctx, STEEL, 8, 6, w - 16, 1);
  for (let x = 40; x < w - 60; x += 96) box(ctx, FRAME, x, 4, 44, 3);
  box(ctx, RED_LIGHT, 3, 11, w - 6, 1);
  box(ctx, "#eef0f2", 3, 34, w - 6, 2);
  box(ctx, FRAME, 3, h - 17, 89, 3);
  box(ctx, FRAME, w - 92, h - 17, 89, 3);
  windowRow(ctx, 98, w - 94, 17, 12);
  windowRow(ctx, 136, w - 132, 44, 13);
  bothEnds(ctx, w, () => {
    windowRow(ctx, w - 84, w - 22, 38, 12);
    // Doppeltür im Einstiegsraum
    box(ctx, RED_DARK, w - 128, 38, 31, h - 47);
    box(ctx, "#d7dbe0", w - 126, 40, 27, h - 50);
    box(ctx, GLASS, w - 123, 43, 9, 15);
    box(ctx, GLASS, w - 111, 43, 9, 15);
    box(ctx, "#8d939b", w - 113, 40, 1, h - 50);
    box(ctx, DARK, w - 3, 14, 3, h - 31);
    bogie(ctx, w - 52, h, 20, 7.5);
  });
}
