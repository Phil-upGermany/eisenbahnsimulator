/**
 * Elektrolok und offener Güterwagen als eigene Pixelgrafik in DB-ähnlichen Farben,
 * ohne Logo. Gezeichnet mit 16 Bildpunkten je Meter, Schienenoberkante am unteren Rand.
 */
type Ctx = CanvasRenderingContext2D;

const RED = "#d3231f";
const RED_LIGHT = "#ec5f52";
const RED_DARK = "#9c1717";
const GLASS = "#161f2b";
const SHINE = "#5b7694";
const DARK = "#26292e";
const FRAME = "#4b515a";
const ROOF = "#6a717b";
const STEEL = "#8b929b";

function box(ctx: Ctx, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function shape(ctx: Ctx, color: string, points: [number, number][]) {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.fill();
}

function disc(ctx: Ctx, color: string, x: number, y: number, radius: number) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/** Drehgestell mit Rahmen, Federn und zwei Radsätzen im Abstand von zwei `half`. */
function bogie(ctx: Ctx, centre: number, h: number, half: number, radius: number) {
  const axle = h - radius;
  for (const x of [centre - half, centre + half]) {
    disc(ctx, "#121316", x, axle, radius);
    disc(ctx, "#3a3e45", x, axle, radius - 2);
  }
  box(ctx, DARK, centre - half - 7, axle - 5, half * 2 + 14, 5);
  box(ctx, DARK, centre - 8, axle - 7, 16, 11);
  for (let y = axle - 5; y < axle + 3; y += 2) box(ctx, STEEL, centre - 4, y, 8, 1);
  for (const x of [centre - half, centre + half]) {
    box(ctx, FRAME, x - 4, axle - 4, 8, 7);
    box(ctx, STEEL, x - 1, axle - 2, 3, 3);
  }
}

function buffer(ctx: Ctx, w: number, y: number) {
  box(ctx, DARK, w - 7, y, 5, 4);
  box(ctx, STEEL, w - 2, y - 3, 2, 10);
}

/** Zeichnet beide Fahrzeugenden: das rechte direkt, das linke gespiegelt. */
function bothEnds(ctx: Ctx, w: number, draw: (front: boolean) => void) {
  draw(true);
  ctx.save();
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  draw(false);
  ctx.restore();
}

function pantograph(ctx: Ctx, x: number, raised: boolean) {
  for (const foot of [-12, 8]) box(ctx, "#b8a38c", x + foot, 13, 3, 4);
  box(ctx, DARK, x - 14, 12, 28, 2);
  ctx.strokeStyle = "#7c2b26";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 10, 12);
  ctx.lineTo(x + 12, raised ? 7 : 11);
  ctx.lineTo(x - 4, raised ? 2 : 9);
  ctx.stroke();
  box(ctx, "#1b1b1b", x - 13, raised ? 0 : 8, 18, 2);
}

export function electricLoco(ctx: Ctx, w: number, h: number) {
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
    box(ctx, front ? "#fff3b0" : "#ff4b3e", w - 14, 47, 6, 3);
    buffer(ctx, w, h - 23);
    bogie(ctx, middle + 76, h, 24, 10);
  });

  pantograph(ctx, 70, true);
  pantograph(ctx, w - 70, false);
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
