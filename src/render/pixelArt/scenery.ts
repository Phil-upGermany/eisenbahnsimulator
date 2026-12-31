import type { SceneryName } from "../../data/spriteNames";
import { BUILDINGS, type BuildingName } from "./buildings";

export type { SceneryName };

export const SCENERY: Record<SceneryName, { widthM: number; heightM: number }> = {
  tree: { widthM: 5, heightM: 8 },
  fir: { widthM: 4, heightM: 10 },
  house: { widthM: 10, heightM: 9 },
  bush: { widthM: 3, heightM: 2 },
  tower: { widthM: 16, heightM: 34 },
  apartments: { widthM: 24, heightM: 17 },
  townhouse: { widthM: 12, heightM: 17 },
  timbered: { widthM: 11, heightM: 11 },
  barn: { widthM: 16, heightM: 9 },
  church: { widthM: 18, heightM: 28 },
  factory: { widthM: 36, heightM: 15 },
  silo: { widthM: 12, heightM: 18 },
  windmill: { widthM: 26, heightM: 46 },
  hill: { widthM: 64, heightM: 17 },
};

/** Zeichnet ein Ding in der Größe w × h (16 Bildpunkte je Meter). */
export function drawScenery(ctx: CanvasRenderingContext2D, name: SceneryName, w: number, h: number) {
  if (name in BUILDINGS) {
    BUILDINGS[name as BuildingName](ctx, w, h);
    return;
  }
  // Die ersten Bilder sind mit 8 Bildpunkten je Meter gezeichnet.
  ctx.scale(2, 2);
  drawCoarse(ctx, name, w / 2, h / 2);
}

function drawCoarse(
  ctx: CanvasRenderingContext2D,
  name: SceneryName,
  w: number,
  h: number,
) {
  const box = (color: string, x: number, y: number, bw: number, bh: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(bw), Math.round(bh));
  };
  const triangle = (color: string, topY: number, baseY: number, halfWidth: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(w / 2, topY);
    ctx.lineTo(w / 2 + halfWidth, baseY);
    ctx.lineTo(w / 2 - halfWidth, baseY);
    ctx.fill();
  };

  if (name === "fir") {
    box("#5a3b22", w / 2 - 2, h - 12, 4, 12);
    triangle("#24563a", h * 0.35, h - 10, w / 2);
    triangle("#2b6644", h * 0.15, h * 0.6, w * 0.4);
    triangle("#327750", 0, h * 0.38, w * 0.3);
  } else if (name === "tree") {
    box("#6b4527", w / 2 - 2, h - 24, 4, 24);
    for (const [x, y, r, color] of [
      [w * 0.5, h * 0.35, w * 0.45, "#3d7a35"],
      [w * 0.35, h * 0.5, w * 0.3, "#35692e"],
      [w * 0.62, h * 0.28, w * 0.28, "#4c9140"],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    box("#e6d3ac", 6, h * 0.45, w - 12, h * 0.55);
    triangle("#a4432f", 2, h * 0.47, w / 2);
    for (const x of [14, w - 26]) box("#35506b", x, h * 0.58, 12, 12);
    box("#6b4527", w / 2 - 6, h - 20, 12, 20);
  }
}
