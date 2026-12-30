import { CanvasSource, Rectangle, Texture } from "pixi.js";
import { drawScenery, SCENERY, type SceneryName } from "./pixelArt/scenery";
import { drawVehicle, VEHICLE_HEIGHT_M, WINDOW_COLORS } from "./pixelArt/vehicles";
import type { VehicleLook } from "../data/toTrain";

/** Bildpunkte je Meter in den Platzhaltergrafiken. */
export const PIXELS_PER_M = 16;

export const lookKey = (look: VehicleLook) => `${look.sprite}:${look.lengthM}`;
/** Dasselbe Bild mit durchsichtigen Fenstern. */
export const glassKey = (look: VehicleLook) => `glass:${lookKey(look)}`;
/** Deckkraft einer durchsichtigen Scheibe (0 bis 255). */
const GLASS_ALPHA = 120;

function clearWindows(ctx: CanvasRenderingContext2D, y: number, w: number, h: number) {
  const image = ctx.getImageData(0, y, w, h);
  const colours = WINDOW_COLORS.map((c) => parseInt(c.slice(1), 16));
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const colour = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
    if (data[i + 3] === 255 && colours.includes(colour)) data[i + 3] = GLASS_ALPHA;
  }
  ctx.putImageData(image, 0, y);
}

const distinct = (looks: VehicleLook[]) => [
  ...new Map(looks.map((look) => [lookKey(look), look])).values(),
];

/**
 * Malt alle benötigten Bilder auf eine gemeinsame Fläche (Texturatlas), damit
 * die Grafikkarte sie in einem Zug zeichnen kann. Später ersetzbar durch echte Bilder.
 */
export function createAtlas(looks: VehicleLook[], seeThrough: VehicleLook[] = []) {
  const gap = 2;
  const vehicleRow = (look: VehicleLook, glass: boolean) => ({
    key: glass ? glassKey(look) : lookKey(look),
    glass,
    w: Math.round(look.lengthM * PIXELS_PER_M),
    h: VEHICLE_HEIGHT_M * PIXELS_PER_M,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) =>
      drawVehicle(ctx, look.sprite, w, h),
  });
  const rows = [
    ...distinct(looks).map((look) => vehicleRow(look, false)),
    ...distinct(seeThrough).map((look) => vehicleRow(look, true)),
    ...(Object.keys(SCENERY) as SceneryName[]).map((name) => ({
      key: name as string,
      glass: false,
      w: SCENERY[name].widthM * PIXELS_PER_M,
      h: SCENERY[name].heightM * PIXELS_PER_M,
      draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => {
        // Die Landschaftsbilder sind mit 8 Bildpunkten je Meter gezeichnet.
        ctx.scale(2, 2);
        drawScenery(ctx, name, w / 2, h / 2);
      },
    })),
  ];

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(...rows.map((r) => r.w));
  canvas.height = rows.reduce((sum, r) => sum + r.h + gap, 0);
  const ctx = canvas.getContext("2d")!;

  const source = new CanvasSource({ resource: canvas, scaleMode: "nearest" });
  const textures = new Map<string, Texture>();
  let y = 0;
  for (const row of rows) {
    ctx.save();
    ctx.translate(0, y);
    row.draw(ctx, row.w, row.h);
    ctx.restore();
    if (row.glass) clearWindows(ctx, y, row.w, row.h);
    textures.set(row.key, new Texture({ source, frame: new Rectangle(0, y, row.w, row.h) }));
    y += row.h + gap;
  }
  source.update();

  return (key: string): Texture => {
    const texture = textures.get(key);
    if (!texture) throw new Error(`Keine Grafik für "${key}"`);
    return texture;
  };
}

export type Atlas = ReturnType<typeof createAtlas>;
