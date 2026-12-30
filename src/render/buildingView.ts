/** Gebäude aus SVG-Dateien. Eine Zeichnung hat 16 Bildpunkte je Meter. */
import { Container, Sprite, Texture } from "pixi.js";
import type { TrackFile } from "../data/schema";
import { elevationAtM } from "../sim/track";
import { PIXELS_PER_M } from "./atlas";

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

export async function createBuildingView(track: TrackFile, graphics: Record<string, string>) {
  const view = new Container();
  for (const station of track.stations) {
    const svg = station.building ? graphics[station.building] : undefined;
    if (!svg) continue;
    const sprite = new Sprite(await textureFromSvg(svg));
    sprite.anchor.set(0.5, 1);
    sprite.scale.set(1 / PIXELS_PER_M);
    const positionM = station.positionM - station.platformLengthM * 0.25;
    // Auf Höhe der Bahnsteigkante.
    sprite.position.set(positionM, -elevationAtM(track.grades, positionM) - 0.55);
    view.addChild(sprite);
  }
  return view;
}
