import { CanvasSource, Rectangle, Texture } from "pixi.js";
import { drawScenery, SCENERY, type SceneryName } from "./pixelArt/scenery";
import {
  drawVehicle,
  hasPantograph,
  hasTurnedImage,
  VEHICLE_HEIGHT_M,
  WINDOW_COLORS,
} from "./pixelArt/vehicles";
import type { VehicleLook } from "../data/toTrain";

/** Bildpunkte je Meter in den Platzhaltergrafiken. */
export const PIXELS_PER_M = 16;

export const lookKey = (look: VehicleLook) => `${look.sprite}:${look.lengthM}`;
/** Dasselbe Bild mit durchsichtigen Fenstern. */
export const glassKey = (look: VehicleLook) => `glass:${lookKey(look)}`;
/** Dasselbe Bild für die Fahrt nach links, wo es eines gibt. */
export const turnedKey = (key: string, look: VehicleLook) =>
  hasTurnedImage(look.sprite) ? `turned:${key}` : key;
/** Gezeichnete Stellungen des Stromabnehmers unterhalb des Fahrdrahts. */
const LOWERED = [0, 0.5];
/** Dasselbe Bild mit ganz oder halb gesenktem Stromabnehmer; nur für den eigenen Zug. */
export const pantographKey = (key: string, look: VehicleLook, level: number) =>
  level >= 1 || !hasPantograph(look.sprite) ? key : `arm${level > 0 ? 0.5 : 0}:${key}`;
/** Breite der gemeinsamen Fläche; so groß darf eine Textur auf jedem Gerät sein. */
const ATLAS_WIDTH = 2048;
/** Deckkraft einer durchsichtigen Scheibe (0 bis 255). */
const GLASS_ALPHA = 120;

function clearWindows(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const image = ctx.getImageData(x, y, w, h);
  const colours = WINDOW_COLORS.map((c) => parseInt(c.slice(1), 16));
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const colour = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
    if (data[i + 3] === 255 && colours.includes(colour)) data[i + 3] = GLASS_ALPHA;
  }
  ctx.putImageData(image, x, y);
}

const distinct = (looks: VehicleLook[]) => [
  ...new Map(looks.map((look) => [lookKey(look), look])).values(),
];

/**
 * Malt alle benötigten Bilder auf eine gemeinsame Fläche (Texturatlas), damit
 * die Grafikkarte sie in einem Zug zeichnen kann. Später ersetzbar durch echte Bilder.
 */
export function createAtlas(
  looks: VehicleLook[],
  seeThrough: VehicleLook[] = [],
  own: VehicleLook[] = [],
  scenery: readonly SceneryName[] = ["tree", "fir", "house"],
) {
  const gap = 2;
  const vehicleRows = (look: VehicleLook, glass: boolean, level = 1) => {
    const key = glass ? glassKey(look) : lookKey(look);
    return (hasTurnedImage(look.sprite) ? [false, true] : [false]).map((turned) => ({
      key: pantographKey(turned ? turnedKey(key, look) : key, look, level),
      glass,
      w: Math.round(look.lengthM * PIXELS_PER_M),
      h: VEHICLE_HEIGHT_M * PIXELS_PER_M,
      draw: (ctx: CanvasRenderingContext2D, w: number, h: number) =>
        drawVehicle(ctx, look.sprite, w, h, turned, level),
    }));
  };
  const rows = [
    ...distinct(looks).flatMap((look) => vehicleRows(look, false)),
    ...distinct(own)
      .filter((look) => hasPantograph(look.sprite))
      .flatMap((look) => LOWERED.flatMap((level) => vehicleRows(look, false, level))),
    ...distinct(seeThrough).flatMap((look) => vehicleRows(look, true)),
    ...[...new Set(scenery)].map((name) => ({
      key: name as string,
      glass: false,
      w: SCENERY[name].widthM * PIXELS_PER_M,
      h: SCENERY[name].heightM * PIXELS_PER_M,
      draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => drawScenery(ctx, name, w, h),
    })),
  ];

  // Regalweise anordnen: Hohe Bilder zuerst, damit die Fläche klein bleibt.
  rows.sort((a, b) => b.h - a.h);
  const places: { x: number; y: number }[] = [];
  let x = 0;
  let y = 0;
  let shelf = 0;
  for (const row of rows) {
    if (x > 0 && x + row.w > ATLAS_WIDTH) {
      y += shelf + gap;
      x = 0;
      shelf = 0;
    }
    places.push({ x, y });
    x += row.w + gap;
    shelf = Math.max(shelf, row.h);
  }

  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_WIDTH;
  canvas.height = y + shelf;
  // Für die Fensterscheiben werden Bildpunkte zurückgelesen.
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  const source = new CanvasSource({ resource: canvas, scaleMode: "nearest" });
  const textures = new Map<string, Texture>();
  rows.forEach((row, i) => {
    const place = places[i]!;
    ctx.save();
    ctx.translate(place.x, place.y);
    // Nichts darf in das Nachbarbild ragen.
    ctx.beginPath();
    ctx.rect(0, 0, row.w, row.h);
    ctx.clip();
    row.draw(ctx, row.w, row.h);
    ctx.restore();
    if (row.glass) clearWindows(ctx, place.x, place.y, row.w, row.h);
    const frame = new Rectangle(place.x, place.y, row.w, row.h);
    textures.set(row.key, new Texture({ source, frame }));
  });
  source.update();

  return {
    get(key: string): Texture {
      const texture = textures.get(key);
      if (!texture) throw new Error(`Keine Grafik für "${key}"`);
      return texture;
    },
    /** Gibt den Speicher frei. PixiJS behält Verweise auf `source`, deshalb kein `destroy`. */
    release() {
      source.unload();
      canvas.width = canvas.height = 1;
    },
  };
}

export type Atlas = ReturnType<typeof createAtlas>;
