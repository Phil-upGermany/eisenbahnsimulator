/** Zeichnet Züge und Wagen in ein gewöhnliches Bild, für die Zugauswahl. */
import type { ResolvedPart } from "../data/formation";
import { looksFrom, type VehicleLook } from "../data/toTrain";
import { drawVehicle, VEHICLE_HEIGHT_M } from "../render/pixelArt/vehicles";
import { make } from "./dom";

/** In dieser Auflösung sind die Fahrzeuge gezeichnet. */
const PIXELS_PER_M = 16;
/** Breiter darf ein Bild nicht auf jedem Gerät sein. */
const MAX_WIDTH_PX = 8192;

const drawn = new Map<string, HTMLCanvasElement>();
function pictureOf({ sprite, lengthM }: VehicleLook): HTMLCanvasElement {
  const key = `${sprite}:${lengthM}`;
  let picture = drawn.get(key);
  if (!picture) {
    picture = make("canvas");
    picture.width = Math.round(lengthM * PIXELS_PER_M);
    picture.height = VEHICLE_HEIGHT_M * PIXELS_PER_M;
    drawVehicle(picture.getContext("2d")!, sprite, picture.width, picture.height);
    drawn.set(key, picture);
  }
  return picture;
}

/** `scale`: Bildpunkte der Seite je Meter. Die Spitze des Zuges steht rechts. */
export function drawTrain(canvas: HTMLCanvasElement, parts: ResolvedPart[], scale: number) {
  const looks = looksFrom(parts);
  const lengthM = looks.reduce((sum, l) => sum + l.lengthM, 0);
  const width = Math.max(lengthM * scale, 1);
  const height = VEHICLE_HEIGHT_M * scale;
  const sharp = Math.min(window.devicePixelRatio || 1, MAX_WIDTH_PX / width, PIXELS_PER_M / scale);
  canvas.width = Math.ceil(width * sharp);
  canvas.height = Math.ceil(height * sharp);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d")!;
  let rightM = lengthM;
  for (const look of looks) {
    rightM -= look.lengthM;
    const perM = scale * sharp;
    ctx.drawImage(pictureOf(look), rightM * perM, 0, look.lengthM * perM, height * sharp);
  }
}

/** Der ganze Zug in einem schiebbaren Streifen: kurze Züge groß, lange klein; die Spitze im Blick. */
export function showTrain(canvas: HTMLCanvasElement, parts: ResolvedPart[]) {
  const strip = canvas.parentElement!;
  const lengthM = looksFrom(parts).reduce((sum, l) => sum + l.lengthM, 0);
  drawTrain(canvas, parts, Math.min(Math.max((strip.clientWidth - 16) / lengthM, 3), 9));
  strip.scrollLeft = strip.scrollWidth;
}

export function trainPicture(parts: ResolvedPart[], scale: number): HTMLCanvasElement {
  const canvas = make("canvas", "zugbild");
  drawTrain(canvas, parts, scale);
  return canvas;
}
