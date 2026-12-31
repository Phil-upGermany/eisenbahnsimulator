/** Gebäude und Landschaft neben der Strecke, 16 Bildpunkte je Meter. */
import { box, disc, shape, type Ctx } from "./parts";

const PANE = "#35506b";
const PANE_LIGHT = "#7f9db8";
const LIT = "#f2d98a";

/** Fensterraster; einzelne Fenster sind beleuchtet. */
function windowGrid(
  ctx: Ctx,
  [x, y, w, h]: [number, number, number, number],
  [columns, rows]: [number, number],
  [paneW, paneH]: [number, number],
  frame: string,
) {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const left = Math.round(x + ((c + 0.5) * w) / columns - paneW / 2);
      const top = Math.round(y + ((r + 0.5) * h) / rows - paneH / 2);
      box(ctx, frame, left - 1, top - 1, paneW + 2, paneH + 3);
      box(ctx, (r * 7 + c * 5) % 11 === 0 ? LIT : PANE, left, top, paneW, paneH);
      box(ctx, PANE_LIGHT, left, top, paneW, 2);
      box(ctx, frame, left + Math.floor(paneW / 2), top, 1, paneH);
    }
  }
}

function tower(ctx: Ctx, w: number, h: number) {
  box(ctx, "#5f6b7a", 40, 0, 4, 24);
  box(ctx, "#8793a1", w * 0.3, 16, w * 0.4, 24);
  box(ctx, "#a9b4c0", 0, 36, w, h - 36);
  box(ctx, "#c4cdd6", 0, 36, w, 6);
  box(ctx, "#8793a1", w - 22, 42, 22, h - 42);
  for (let y = 52; y < h - 60; y += 28) {
    box(ctx, "#2f4a66", 8, y, w - 38, 16);
    box(ctx, "#7f9db8", 8, y, w - 38, 3);
    for (let x = 30; x < w - 34; x += 22) box(ctx, "#a9b4c0", x, y, 3, 16);
    if (y % 5 === 0) box(ctx, LIT, 33 + ((y * 3) % 120), y + 3, 19, 13);
    box(ctx, "#2f4a66", w - 16, y, 10, 16);
  }
  box(ctx, "#4a5562", 0, h - 40, w, 40);
  box(ctx, "#2f4a66", 12, h - 32, w - 24, 26);
  for (let x = 40; x < w - 20; x += 32) box(ctx, "#4a5562", x, h - 32, 4, 26);
}

function apartments(ctx: Ctx, w: number, h: number) {
  box(ctx, "#8b8579", 60, 0, 30, 16);
  box(ctx, "#8b8579", w - 100, 4, 24, 12);
  box(ctx, "#6f6a60", 0, 12, w, 8);
  box(ctx, "#d9cfba", 0, 20, w, h - 20);
  box(ctx, "#c3b89f", 0, h - 34, w, 34);
  windowGrid(ctx, [0, 24, w, h - 62], [9, 5], [20, 24], "#f1ece0");
  // Balkone in jeder dritten Reihe
  for (let r = 0; r < 5; r++) {
    const y = 24 + ((r + 1) * (h - 62)) / 5 - 12;
    for (const c of [1, 4, 7]) {
      const x = ((c + 0.5) * w) / 9 - 19;
      box(ctx, "#b5654a", x, y, 38, 10);
      box(ctx, "#8f4c37", x, y + 9, 38, 2);
    }
  }
  for (const x of [w * 0.25, w * 0.72]) {
    box(ctx, "#5b4636", x, h - 30, 22, 30);
    box(ctx, PANE, x + 4, h - 26, 14, 12);
  }
}

function townhouse(ctx: Ctx, w: number, h: number) {
  const eaves = 62;
  shape(ctx, "#5d4a4a", [[6, eaves], [22, 16], [w - 22, 16], [w - 6, eaves]]);
  box(ctx, "#7a6262", 22, 16, w - 44, 4);
  box(ctx, "#8a5a45", w - 50, 0, 16, 24);
  for (const x of [38, w / 2 - 11, w - 60]) {
    box(ctx, "#efe6d2", x - 3, 30, 28, 30);
    box(ctx, PANE, x + 2, 35, 18, 22);
    shape(ctx, "#5d4a4a", [[x - 6, 31], [x + 11, 20], [x + 28, 31]]);
  }
  box(ctx, "#d9a679", 0, eaves + 6, w, h - eaves - 6);
  box(ctx, "#efe6d2", 0, eaves, w, 7);
  windowGrid(ctx, [4, eaves + 12, w - 8, h - eaves - 66], [5, 3], [18, 30], "#efe6d2");
  box(ctx, "#efe6d2", 0, h - 56, w, 4);
  // Laden im Erdgeschoss
  box(ctx, "#b88a62", 0, h - 52, w, 52);
  box(ctx, PANE, 14, h - 40, 60, 32);
  box(ctx, PANE_LIGHT, 14, h - 40, 60, 3);
  box(ctx, "#a33a34", 10, h - 48, 68, 9);
  box(ctx, "#5b3b2a", w - 92, h - 42, 24, 42);
  box(ctx, PANE, w - 56, h - 40, 42, 32);
}

function timbered(ctx: Ctx, w: number, h: number) {
  const beam = "#6b4a33";
  const eaves = 92;
  box(ctx, "#8a5a45", w - 52, 12, 14, 34);
  shape(ctx, "#9c4a35", [[0, eaves], [w * 0.5, 2], [w, eaves]]);
  shape(ctx, "#ece1c8", [[16, eaves], [w * 0.5, 20], [w - 16, eaves]]);
  box(ctx, "#ece1c8", 10, eaves, w - 20, h - eaves);
  box(ctx, "#a89a86", 10, h - 16, w - 20, 16);
  ctx.strokeStyle = beam;
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (const y of [58, eaves, 128]) {
    const inset = y < eaves ? ((eaves - y) / 72) * (w / 2 - 16) + 16 : 12;
    ctx.moveTo(inset, y);
    ctx.lineTo(w - inset, y);
  }
  for (const x of [13, 48, 84, w - 48, w - 13]) {
    ctx.moveTo(x, eaves);
    ctx.lineTo(x, h - 16);
  }
  ctx.moveTo(w / 2, 22);
  ctx.lineTo(w / 2, eaves);
  for (const [a, b] of [[13, 48], [w - 13, w - 48]] as const) {
    ctx.moveTo(a, 128);
    ctx.lineTo(b, eaves);
    ctx.moveTo(a, h - 16);
    ctx.lineTo(b, 128);
  }
  ctx.stroke();
  for (const [x, y] of [[56, 100], [100, 100], [56, 134], [w / 2 - 26, 66], [w / 2 + 8, 66]] as const) {
    box(ctx, "#f7f1e2", x - 2, y - 2, 22, 22);
    box(ctx, PANE, x, y, 18, 18);
    box(ctx, "#f7f1e2", x + 8, y, 2, 18);
  }
  box(ctx, "#5b3b2a", 100, h - 44, 20, 32);
}

function barn(ctx: Ctx, w: number, h: number) {
  shape(ctx, "#8b4636", [[0, 62], [26, 4], [w - 26, 4], [w, 62]]);
  for (let y = 14; y < 60; y += 9) box(ctx, "#74382b", 26 - (y - 4) * 0.42, y, w - 52 + (y - 4) * 0.84, 1);
  box(ctx, "#8f6a47", 10, 62, w - 20, h - 62);
  for (let x = 14; x < w - 12; x += 8) box(ctx, "#79573a", x, 62, 1, h - 62);
  box(ctx, "#5e4229", w / 2 - 30, 78, 60, h - 78);
  box(ctx, "#a98258", w / 2 - 28, 80, 27, h - 80);
  box(ctx, "#a98258", w / 2 + 1, 80, 27, h - 80);
}

function church(ctx: Ctx, w: number, h: number) {
  // Schiff
  const nave = h - 130;
  shape(ctx, "#8f4536", [[92, nave], [112, nave - 74], [w - 12, nave - 74], [w, nave]]);
  box(ctx, "#e3d8c2", 96, nave, w - 100, 130);
  for (let x = 118; x < w - 24; x += 40) {
    box(ctx, "#b9ad95", x - 2, nave + 28, 20, 62);
    disc(ctx, "#b9ad95", x + 8, nave + 28, 10);
    box(ctx, "#48617d", x, nave + 28, 16, 60);
    disc(ctx, "#48617d", x + 8, nave + 28, 8);
  }
  // Turm
  shape(ctx, "#4c5563", [[10, 150], [54, 14], [98, 150]]);
  box(ctx, "#d5b04c", 52, 0, 4, 18);
  box(ctx, "#d5b04c", 47, 6, 14, 3);
  box(ctx, "#efe5d0", 16, 150, 76, h - 150);
  box(ctx, "#cfc3aa", 78, 150, 14, h - 150);
  disc(ctx, "#ffffff", 50, 186, 16);
  disc(ctx, "#2b2f36", 50, 186, 2);
  box(ctx, "#2b2f36", 49, 174, 2, 12);
  box(ctx, "#2b2f36", 50, 185, 9, 2);
  for (const y of [222, 290]) box(ctx, "#48617d", 42, y, 16, 34);
  box(ctx, "#5b3b2a", 38, h - 48, 26, 48);
}

function factory(ctx: Ctx, w: number, h: number) {
  const eaves = h - 118;
  // Schornstein
  box(ctx, "#9a5a47", w - 74, 0, 24, h);
  for (let y = 14; y < 90; y += 34) box(ctx, "#e9e4da", w - 74, y, 24, 9);
  for (let x = 0; x < w - 90; x += 78) {
    shape(ctx, "#69717b", [[x, eaves], [x, eaves - 38], [x + 78, eaves]]);
    box(ctx, PANE_LIGHT, x, eaves - 34, 5, 32);
  }
  box(ctx, "#a8674f", 0, eaves, w, 118);
  box(ctx, "#8b523e", 0, eaves, w, 6);
  windowGrid(ctx, [6, eaves + 12, w - 12, 56], [13, 1], [28, 34], "#d9d2c4");
  box(ctx, "#8b523e", 0, h - 40, w, 4);
  for (const x of [50, 240, 430]) {
    box(ctx, "#5c646e", x, h - 48, 60, 48);
    for (let y = h - 44; y < h; y += 7) box(ctx, "#79828d", x, y, 60, 2);
  }
}

function silo(ctx: Ctx, w: number, h: number) {
  for (const x of [4, 66, 128]) {
    shape(ctx, "#8d949c", [[x, 40], [x + 29, 14], [x + 58, 40]]);
    box(ctx, "#c3c8ce", x, 40, 58, h - 40);
    box(ctx, "#e1e4e8", x + 8, 40, 9, h - 40);
    box(ctx, "#9aa1a9", x + 44, 40, 14, h - 40);
    for (let y = 64; y < h; y += 28) box(ctx, "#9aa1a9", x, y, 58, 2);
  }
  box(ctx, "#5c646e", 20, 6, w - 44, 7);
  box(ctx, "#5c646e", w - 26, 6, 6, h - 6);
}

function windmill(ctx: Ctx, w: number, h: number) {
  const [x, y] = [w / 2, 210];
  shape(ctx, "#e7ebef", [[x - 5, y], [x + 5, y], [x + 10, h], [x - 10, h]]);
  shape(ctx, "#c3cad2", [[x + 1, y], [x + 5, y], [x + 10, h], [x + 3, h]]);
  for (const angle of [-1.45, 0.65, 2.74]) {
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    shape(ctx, "#f4f6f8", [
      [x - dy * 5, y + dx * 5], [x + dx * 60 - dy * 8, y + dy * 60 + dx * 8],
      [x + dx * 200, y + dy * 200], [x + dy * 4, y - dx * 4],
    ]);
  }
  disc(ctx, "#aeb6bf", x, y, 9);
}

function bush(ctx: Ctx, w: number, h: number) {
  disc(ctx, "#35692e", w * 0.3, h * 0.65, h * 0.4);
  disc(ctx, "#3d7a35", w * 0.62, h * 0.6, h * 0.45);
  disc(ctx, "#4c9140", w * 0.52, h * 0.42, h * 0.3);
  box(ctx, "#35692e", w * 0.1, h * 0.8, w * 0.8, h * 0.2);
}

/** Bewaldeter Hügel, hinter dem Gleise verschwinden; am Rand steil, damit er einen Zug verdeckt. */
function hill(ctx: Ctx, w: number, h: number) {
  const STEP = 8;
  const top = h * 0.62;
  const heightAt = (x: number) => {
    const t = Math.abs((2 * x) / w - 1);
    return top * (1 - t ** 5) * (0.88 + 0.12 * Math.sin(x / 90)) * Math.min((w / 2 - Math.abs(x - w / 2)) / 30, 1);
  };
  const fir = (x: number, y: number, size: number) => {
    box(ctx, "#5a3b22", x - 3, y - 12, 6, 14);
    shape(ctx, "#24563a", [[x - size * 0.42, y - 10], [x + size * 0.42, y - 10], [x, y - size * 0.75]]);
    shape(ctx, "#2f7049", [[x - size * 0.3, y - size * 0.45], [x + size * 0.3, y - size * 0.45], [x, y - size]]);
  };
  // Waldrand auf der Kuppe, danach der Hang davor.
  for (let x = 44; x < w - 40; x += 23) fir(x, h - heightAt(x) + 6, 62 + ((x * 7) % 34));
  for (let x = 0; x < w; x += STEP) {
    const high = Math.round(heightAt(x + STEP / 2) / 4) * 4;
    box(ctx, "#4f8a42", x, h - high, STEP, high);
    box(ctx, "#6aa353", x, h - high, STEP, 6);
    box(ctx, "#437a3a", x, h - high * 0.45, STEP, high * 0.45);
  }
  for (let i = 0; i < 34; i++) {
    const x = 60 + ((i * 197) % (w - 120));
    const y = h - heightAt(x) * (0.15 + ((i * 37) % 60) / 100);
    const r = 9 + ((i * 5) % 9);
    disc(ctx, "#35692e", x, y, r);
    disc(ctx, "#4c9140", x + 3, y - 4, r * 0.6);
  }
}

export const BUILDINGS = {
  tower, apartments, townhouse, timbered, barn, church, factory, silo, windmill, bush, hill,
};
export type BuildingName = keyof typeof BUILDINGS;
