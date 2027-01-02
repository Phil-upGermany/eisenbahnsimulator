/**
 * Talent 2 als eigene Pixelgrafik in DB-Regio-ähnlichen Farben, ohne Logo.
 * Gezeichnet mit 16 Bildpunkten je Meter; ein Wagenkasten ist 80 Punkte hoch.
 */
type Ctx = CanvasRenderingContext2D;

const RED = "#c41e24";
const RED_DARK = "#8e1419";
const GLASS = "#161f2b";
const SHINE = "#4d6580";
const DOOR = "#d7dbe0";
const DARK = "#2a2d33";

function box(ctx: Ctx, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Drehgestell. An den Wagenübergängen liegt die Mitte auf der Kante (Jakobsdrehgestell). */
function bogie(ctx: Ctx, centre: number, h: number) {
  box(ctx, DARK, centre - 26, h - 16, 52, 7);
  box(ctx, "#454a52", centre - 8, h - 19, 16, 5);
  for (const x of [centre - 16, centre + 16]) {
    ctx.fillStyle = "#101114";
    ctx.beginPath();
    ctx.arc(x, h - 8, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#777d86";
    ctx.beginPath();
    ctx.arc(x, h - 8, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function door(ctx: Ctx, x: number) {
  box(ctx, RED_DARK, x - 2, 20, 30, 50);
  box(ctx, DOOR, x, 22, 26, 48);
  box(ctx, GLASS, x + 3, 26, 9, 30);
  box(ctx, GLASS, x + 14, 26, 9, 30);
  box(ctx, "#8d939b", x + 12, 22, 2, 48);
}

function windows(ctx: Ctx, from: number, to: number) {
  box(ctx, GLASS, from, 25, to - from, 21);
  for (let x = from + 24; x < to - 4; x += 26) box(ctx, RED_DARK, x, 25, 2, 21);
  box(ctx, SHINE, from + 2, 27, to - from - 4, 2);
}

/** `raised`: 0 = liegt auf dem Dach, 1 = am Fahrdraht. */
function pantograph(ctx: Ctx, x: number, raised: number) {
  const top = Math.round(7 - 6 * raised);
  ctx.strokeStyle = "#1b1b1b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 16, 9);
  ctx.lineTo(x + 6, (9 + top) / 2);
  ctx.lineTo(x - 8, top);
  ctx.moveTo(x - 20, top);
  ctx.lineTo(x + 4, top);
  ctx.stroke();
}

/** Seitenwand mit Dach, Schürze und zwei Türen. */
function body(ctx: Ctx, w: number, h: number, end: number) {
  box(ctx, "#8b9097", 18, 8, end - 40, 7);
  for (let x = 30; x < end - 60; x += 44) box(ctx, "#646a72", x, 9, 30, 4);
  box(ctx, RED, 0, 14, end, h - 28);
  box(ctx, "#e05a5f", 0, 14, end, 3);
  box(ctx, "#eef0f2", 0, 49, end, 3);
  box(ctx, DARK, 26, h - 18, end - 52, 6);
  const doors = [Math.round(w * 0.2), Math.round(w * 0.62)];
  windows(ctx, 8, doors[0]! - 6);
  windows(ctx, doors[0]! + 32, doors[1]! - 6);
  windows(ctx, doors[1]! + 32, end - 6);
  for (const x of doors) door(ctx, x);
}

/** Wagenkasten ohne Führerstand. */
export function talentCar(ctx: Ctx, w: number, h: number) {
  body(ctx, w, h, w);
  box(ctx, DARK, 0, 16, 4, h - 30);
  box(ctx, DARK, w - 4, 16, 4, h - 30);
  bogie(ctx, 0, h);
  bogie(ctx, w, h);
}

/** Endwagen mit rundem Bug; die Spitze zeigt nach rechts. */
export function talentHead(ctx: Ctx, w: number, h: number, powered: boolean, raised = 1) {
  const cab = w - 62;
  body(ctx, w, h, cab);

  // Bug: gewölbtes Dach, pralle „Wangen“, unten zurückgezogen.
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(cab - 1, 14);
  ctx.bezierCurveTo(w - 30, 15, w - 12, 30, w - 4, 48);
  ctx.bezierCurveTo(w, 58, w - 4, 66, w - 16, 68);
  ctx.lineTo(cab - 1, 68);
  ctx.fill();
  // Frontscheibe
  ctx.fillStyle = GLASS;
  ctx.beginPath();
  ctx.moveTo(w - 46, 20);
  ctx.bezierCurveTo(w - 28, 22, w - 16, 32, w - 10, 45);
  ctx.lineTo(w - 36, 45);
  ctx.bezierCurveTo(w - 40, 36, w - 44, 28, w - 46, 20);
  ctx.fill();
  box(ctx, SHINE, w - 34, 27, 8, 3);
  // Fenster der Führerraumtür und Wange
  box(ctx, GLASS, cab + 2, 25, 12, 20);
  ctx.strokeStyle = RED_DARK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w - 38, 50);
  ctx.quadraticCurveTo(w - 20, 66, w - 6, 56);
  ctx.stroke();
  box(ctx, "#eef0f2", cab, 49, 24, 3);
  box(ctx, "#fff3b0", w - 9, 52, 6, 5);
  box(ctx, DARK, w - 32, 66, 24, 6);
  box(ctx, "#777d86", w - 6, 66, 6, 4);

  box(ctx, DARK, 0, 16, 4, h - 30);
  if (powered) pantograph(ctx, Math.round(w * 0.42), raised);
  bogie(ctx, 0, h);
  bogie(ctx, w - 58, h);
}
