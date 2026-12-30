import { Container, Graphics, Sprite } from "pixi.js";
import type { TrackFile } from "../data/schema";
import { elevationAtM } from "../sim/track";
import { PIXELS_PER_M, type Atlas } from "./atlas";
import { SCENERY, type SceneryName } from "./pixelArt/scenery";

export const CHUNK_M = 200;
const SAMPLE_M = 20;
const SCENERY_SLOTS = 9;
const NAMES = Object.keys(SCENERY) as SceneryName[];

/** Feste „Zufallszahl“ zwischen 0 und 1: derselbe Ort sieht immer gleich aus. */
export function noise(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** Ein wiederverwendbarer Streckenabschnitt. Einheiten im Bild: Meter. */
export function createChunk(atlas: Atlas) {
  const view = new Container();
  const ground = new Graphics();
  const trees = Array.from({ length: SCENERY_SLOTS }, () => {
    const sprite = new Sprite();
    sprite.anchor.set(0.5, 1);
    sprite.scale.set(1 / PIXELS_PER_M);
    return sprite;
  });
  const track = new Graphics();
  view.addChild(...trees, ground, track);

  function build(index: number, data: TrackFile) {
    const startM = index * CHUNK_M;
    const y = (x: number) => -elevationAtM(data.grades, x);
    const points: number[] = [];
    for (let x = startM; x <= startM + CHUNK_M; x += SAMPLE_M) points.push(x, y(x));
    const bottom = y(startM) + 300;
    const endM = startM + CHUNK_M;

    ground.clear().poly([...points, endM, bottom, startM, bottom]).fill(0x4f8a3c);

    track.clear();
    // Schotter und Schwellen
    for (let x = startM; x < endM; x += 1.2) track.rect(x, y(x) - 0.05, 0.5, 0.25).fill(0x4a3a2c);
    track.moveTo(startM, y(startM));
    for (let i = 2; i < points.length; i += 2) track.lineTo(points[i]!, points[i + 1]!);
    track.stroke({ width: 0.18, color: 0x8b8680 });
    // Oberleitung mit Masten
    for (let x = startM; x < endM; x += 50) {
      track.rect(x, y(x) - 6.6, 0.25, 6.6).fill(0x6a6f75);
    }
    // Höhe passend zum Stromabnehmer der Fahrzeugbilder
    track.moveTo(startM, y(startM) - 4.95);
    for (let i = 2; i < points.length; i += 2) track.lineTo(points[i]!, points[i + 1]! - 4.95);
    track.stroke({ width: 0.06, color: 0x333333 });
    // Bahnsteige hinter dem Gleis
    for (const station of data.stations) {
      const from = Math.max(startM, station.positionM - station.platformLengthM);
      const to = Math.min(endM, station.positionM + 10);
      if (to > from) {
        track.rect(from, y(from) - 0.5, to - from, 0.45).fill(0xb9b6ae);
        track.rect(from, y(from) - 0.6, to - from, 0.12).fill(0xf2f2f2);
      }
    }

    trees.forEach((sprite, i) => {
      const seed = index * 100 + i;
      const x = startM + (i + noise(seed)) * (CHUNK_M / SCENERY_SLOTS);
      const nearStation = data.stations.some((s) => Math.abs(s.positionM - x) < 500);
      // In Bahnhofsnähe stehen Häuser, sonst Bäume.
      const name = nearStation && noise(seed + 1) < 0.6 ? "house" : NAMES[noise(seed + 2) < 0.5 ? 0 : 1]!;
      sprite.texture = atlas(name);
      sprite.position.set(x, y(x) + 0.5);
      sprite.visible = noise(seed + 3) < 0.8;
    });
  }

  return { view, build };
}
