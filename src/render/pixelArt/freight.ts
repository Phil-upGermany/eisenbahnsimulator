/**
 * Elektrolok und offener Güterwagen als eigene Pixelgrafik in DB-ähnlichen Farben,
 * ohne Logo. Gezeichnet mit 16 Bildpunkten je Meter, Schienenoberkante am unteren Rand.
 */
import {
  bogie,
  bothEnds,
  box,
  buffer,
  DARK,
  FRAME,
  GLASS,
  pantograph,
  RED,
  RED_DARK,
  RED_LIGHT,
  ROOF,
  shape,
  SHINE,
  STEEL,
  type Ctx,
} from "./parts";

/** `turned`: Die Lok fährt nach links, also gehört das weiße Licht dorthin. */
export function electricLoco(ctx: Ctx, w: number, h: number, turned = false, raised = 1) {
  const middle = w / 2;
  // Trafo und Behälter zwischen den Drehgestellen
  box(ctx, DARK, middle - 38, h - 18, 76, 11);
  for (let x = middle - 34; x < middle + 30; x += 17) box(ctx, FRAME, x, h - 16, 13, 6);

  bothEnds(ctx, w, (front) => {
    // Schienenräumer
    shape(ctx, DARK, [[w - 26, h - 18], [w - 9, h - 18], [w - 12, h - 6], [w - 22, h - 6]]);
    // Kasten bis zur Mitte, vorn schräg
    shape(ctx, RED, [
      [middle - 1, 21], [w - 31, 21], [w - 23, 24], [w - 10, 42], [w - 7, 50], [w - 8, h - 17],
      [middle - 1, h - 17],
    ]);
    // Schatten an der Stirnseite, damit die Schräge plastisch wirkt
    shape(ctx, RED_DARK, [[w - 14, 43], [w - 10, 43], [w - 7, 50], [w - 8, h - 23], [w - 14, h - 23]]);
    box(ctx, RED_LIGHT, middle - 1, 21, middle - 30, 2);
    // Dach mit Aufbauten
    box(ctx, ROOF, middle - 1, 16, middle - 37, 5);
    box(ctx, STEEL, middle - 1, 16, middle - 37, 1);
    box(ctx, FRAME, w - 38, 18, 8, 3);
    box(ctx, FRAME, middle + 4, 12, 26, 4);
    box(ctx, STEEL, middle + 6, 13, 22, 1);
    // Lüftungsgitter unter der Dachkante
    for (let x = middle + 6; x < w - 84; x += 23) {
      box(ctx, RED_DARK, x, 26, 19, 8);
      for (let y = 27; y < 33; y += 2) box(ctx, "#5f0f10", x + 1, y, 17, 1);
    }
    // Rahmen
    box(ctx, "#eef0f2", middle - 1, h - 25, middle - 7, 1);
    box(ctx, FRAME, middle - 1, h - 24, middle - 8, 7);
    box(ctx, DARK, middle - 1, h - 18, middle - 8, 1);
    for (let x = middle + 12; x < w - 40; x += 31) box(ctx, "#c9ced4", x, h - 22, 5, 2);
    // Tür mit Griffstangen
    box(ctx, RED_DARK, w - 72, 25, 17, h - 49);
    box(ctx, RED, w - 71, 26, 15, h - 50);
    box(ctx, GLASS, w - 68, 28, 9, 11);
    box(ctx, "#e8eaec", w - 75, 32, 1, h - 57);
    box(ctx, "#e8eaec", w - 53, 32, 1, h - 57);
    for (const y of [h - 15, h - 10]) box(ctx, STEEL, w - 72, y, 17, 1);
    // Seitenfenster und Frontscheibe
    shape(ctx, GLASS, [[w - 48, 26], [w - 34, 26], [w - 27, 38], [w - 48, 38]]);
    box(ctx, SHINE, w - 46, 28, 11, 1);
    shape(ctx, GLASS, [[w - 30, 23], [w - 24, 25], [w - 12, 41], [w - 19, 41]]);
    ctx.strokeStyle = SHINE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w - 25, 27);
    ctx.lineTo(w - 17, 38);
    ctx.stroke();
    // Vorn weißes, hinten rotes Licht
    box(ctx, DARK, w - 16, 46, 8, 5);
    box(ctx, front !== turned ? "#fff3b0" : "#ff4b3e", w - 14, 47, 6, 3);
    buffer(ctx, w, h - 23);
    bogie(ctx, middle + 76, h, 24, 10);
  });

  pantograph(ctx, 70, raised);
  pantograph(ctx, w - 70, 0);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 13px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("193", middle, 49);
}

/** Offener Güterwagen; beladen mit sichtbarem Schüttgut. */
export function gondola(ctx: Ctx, w: number, h: number, loaded: boolean) {
  const top = h - 53;
  const bottom = h - 19;
  if (loaded) {
    const heap = [0, 0.1, 0.2, 0.28, 0.36, 0.5, 0.63, 0.72, 0.81, 0.92, 1];
    const rise = [0, 6, 11, 13, 10, 5, 10, 14, 11, 5, 0];
    const at = (t: number) => 12 + t * (w - 24);
    shape(ctx, "#33353a", [
      ...heap.map((t, i): [number, number] => [at(t), top - rise[i]!]),
      [w - 12, top + 2], [12, top + 2],
    ]);
    // Einzelne hellere Brocken
    for (let i = 0; i < 26; i++) {
      const t = (i * 0.618) % 1;
      const n = heap.findIndex((v) => v >= t);
      box(ctx, i % 2 ? "#4c4f56" : "#25272b", at(t), top - Math.min(rise[n]!, rise[Math.max(n - 1, 0)]!) * 0.7, 4, 2);
    }
  }
  box(ctx, "#8a4f36", 10, top, w - 20, bottom - top);
  box(ctx, "#a9684a", 10, top, w - 20, 2);
  box(ctx, "#5f3322", 10, top + 2, w - 20, 1);
  box(ctx, "#6f3d29", 10, bottom - 5, w - 20, 5);
  // Rungen mit heller Kante
  for (let i = 0; i <= 8; i++) {
    const x = 10 + (i * (w - 24)) / 8;
    box(ctx, "#6f3d29", x, top, 4, bottom - top);
    box(ctx, "#a9684a", x, top + 2, 1, bottom - top - 2);
  }
  // Flügeltüren in der Mitte
  for (const x of [w / 2 - 22, w / 2 + 1]) {
    box(ctx, "#5f3322", x, top + 5, 21, bottom - top - 7);
    box(ctx, "#9a5b3f", x + 1, top + 6, 19, bottom - top - 9);
    box(ctx, "#5f3322", x + 1, top + 16, 19, 1);
  }
  // Anschriften
  box(ctx, "#e6e1da", 42, bottom - 15, 12, 2);
  box(ctx, "#e6e1da", 42, bottom - 11, 8, 1);
  box(ctx, "#e6e1da", w - 58, bottom - 15, 9, 2);
  box(ctx, DARK, 5, bottom, w - 10, 4);
  box(ctx, FRAME, 60, bottom + 4, w - 120, 3);
  bothEnds(ctx, w, () => {
    buffer(ctx, w, bottom - 2);
    bogie(ctx, w - 40, h, 14, 7.5);
  });
}

type Paint = [base: string, light: string, dark: string];
const CONTAINER_RED: Paint = ["#a8352b", "#c65345", "#7c241d"];
const CONTAINER_BLUE: Paint = ["#2f5f8f", "#4c80b3", "#214567"];
const CONTAINER_GREY: Paint = ["#b9bbb4", "#d6d8d1", "#8d8f89"];
const CONTAINER_GREEN: Paint = ["#3f7a5a", "#5b9a77", "#2c5740"];

function container(ctx: Ctx, x: number, bottom: number, w: number, [base, light, dark]: Paint) {
  const h = 42;
  const top = bottom - h;
  box(ctx, base, x, top, w, h);
  for (let i = x + 4; i < x + w - 4; i += 5) {
    box(ctx, dark, i, top + 4, 2, h - 8);
    box(ctx, light, i + 2, top + 4, 1, h - 8);
  }
  box(ctx, light, x, top, w, 2);
  box(ctx, dark, x, bottom - 3, w, 3);
  for (const edge of [x, x + w - 3]) box(ctx, dark, edge, top, 3, h);
  box(ctx, "#eceae4", x + w - 24, top + 8, 14, 3);
  box(ctx, "#eceae4", x + w - 24, top + 13, 9, 2);
}

/** Tragwagen für 60 Fuß Container: ein langer und ein kurzer oder drei kurze. */
function containerWagon(ctx: Ctx, w: number, h: number, load: [feet: number, paint: Paint][]) {
  const deck = h - 20;
  const perFoot = (w - 26) / 60;
  let x = 13;
  for (const [feet, paint] of load) {
    container(ctx, Math.round(x), deck, Math.round(feet * perFoot) - 2, paint);
    x += feet * perFoot;
  }
  box(ctx, "#6d3a2a", 5, deck, w - 10, 5);
  box(ctx, "#8d5140", 5, deck, w - 10, 1);
  shape(ctx, "#4f2a1f", [[70, deck + 5], [w - 70, deck + 5], [w - 90, deck + 11], [90, deck + 11]]);
  box(ctx, "#e6e1da", 30, deck + 2, 12, 1);
  bothEnds(ctx, w, () => {
    buffer(ctx, w, deck + 1);
    bogie(ctx, w - 42, h, 14, 7.5);
  });
}

export const containerEmpty = (ctx: Ctx, w: number, h: number) => containerWagon(ctx, w, h, []);
export const containerRed = (ctx: Ctx, w: number, h: number) =>
  containerWagon(ctx, w, h, [[40, CONTAINER_RED], [20, CONTAINER_GREY]]);
export const containerBlue = (ctx: Ctx, w: number, h: number) =>
  containerWagon(ctx, w, h, [[20, CONTAINER_GREEN], [40, CONTAINER_BLUE]]);
export const containerMixed = (ctx: Ctx, w: number, h: number) =>
  containerWagon(ctx, w, h, [[20, CONTAINER_BLUE], [20, CONTAINER_RED], [20, CONTAINER_GREY]]);
