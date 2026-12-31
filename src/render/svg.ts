/** Bilder aus SVG-Dateien. Eine Zeichnung hat 16 Bildpunkte je Meter. */
import { Texture } from "pixi.js";

export async function textureFromSvg(svg: string): Promise<Texture> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  // Über eine Zeichenfläche, damit WebGPU und WebGL das Bild gleich behandeln.
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d")!.drawImage(image, 0, 0);
  const texture = Texture.from(canvas);
  texture.source.scaleMode = "nearest";
  return texture;
}
