import { Container } from "pixi.js";
import type { TrackFile } from "../data/schema";
import type { VehicleLook } from "../data/toTrain";
import { elevationAtM } from "../sim/track";
import { createAtlas } from "./atlas";
import { cameraCentreM } from "./camera";
import { createStationSigns } from "./stationSigns";
import { createTrainView } from "./trainView";
import { createWorld } from "./world";

/** `screenH` ist die Höhe über dem Führerpult. Setzt Welt, Zug und Schilder zusammen und richtet sie nach der Kamera aus. */
export function createScene(track: TrackFile, looks: VehicleLook[]) {
  const atlas = createAtlas(looks);
  const world = createWorld(track, atlas);
  const train = createTrainView(looks, atlas);
  const signs = createStationSigns(track);
  const meters = new Container();
  meters.addChild(world.view, train.view);
  const view = new Container();
  view.addChild(meters, signs.view);
  const trainLengthM = looks.reduce((sum, l) => sum + l.lengthM, 0);

  return {
    view,
    update(screenW: number, screenH: number, frontM: number, viewWidthM: number) {
      const scale = screenW / viewWidthM;
      const centreM = cameraCentreM(frontM, trainLengthM, viewWidthM);
      const centreY = -elevationAtM(track.grades, centreM);
      const offsetX = screenW / 2 - centreM * scale;
      const offsetY = Math.max(screenH * 0.75, screenH - 36) - centreY * scale;
      meters.scale.set(scale);
      meters.position.set(offsetX, offsetY);

      const leftM = centreM - viewWidthM / 2;
      const rightM = centreM + viewWidthM / 2;
      world.update(leftM, rightM);
      train.update(frontM, track.grades, leftM, rightM);
      signs.update((x, y) => ({ x: offsetX + x * scale, y: offsetY + y * scale }));
    },
  };
}
