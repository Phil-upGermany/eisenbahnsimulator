/**
 * Farben und Bauteile, aus denen die Fahrzeuge gezeichnet sind: 16 Bildpunkte je Meter,
 * Schienenoberkante am unteren Rand.
 */
export type Ctx = CanvasRenderingContext2D;

export const RED = "#d3231f";
export const RED_LIGHT = "#ec5f52";
export const RED_DARK = "#9c1717";
export const GLASS = "#161f2b";
export const SHINE = "#5b7694";
export const DARK = "#26292e";
export const FRAME = "#4b515a";
export const ROOF = "#6a717b";
export const STEEL = "#8b929b";

export function box(ctx: Ctx, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function shape(ctx: Ctx, color: string, points: [number, number][]) {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.fill();
}

export function disc(ctx: Ctx, color: string, x: number, y: number, radius: number) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/** Drehgestell mit Rahmen, Federn und zwei Radsätzen im Abstand von zwei `half`. */
export function bogie(ctx: Ctx, centre: number, h: number, half: number, radius: number) {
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

export function buffer(ctx: Ctx, w: number, y: number) {
  box(ctx, DARK, w - 7, y, 5, 4);
  box(ctx, STEEL, w - 2, y - 3, 2, 10);
}

/** Zeichnet beide Fahrzeugenden: das rechte direkt, das linke gespiegelt. */
export function bothEnds(ctx: Ctx, w: number, draw: (front: boolean) => void) {
  draw(true);
  ctx.save();
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  draw(false);
  ctx.restore();
}

/** `raised`: 0 = liegt auf dem Dach, 1 = am Fahrdraht. */
export function pantograph(ctx: Ctx, x: number, raised: number) {
  for (const foot of [-12, 8]) box(ctx, "#b8a38c", x + foot, 13, 3, 4);
  box(ctx, DARK, x - 14, 12, 28, 2);
  ctx.strokeStyle = "#7c2b26";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 10, 12);
  ctx.lineTo(x + 12, 11 - 4 * raised);
  ctx.lineTo(x - 4, 9 - 7 * raised);
  ctx.stroke();
  box(ctx, "#1b1b1b", x - 13, 8 - 8 * raised, 18, 2);
}

