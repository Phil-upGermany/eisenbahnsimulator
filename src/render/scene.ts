import { Container } from "pixi.js";
import type { TrackFile } from "../data/schema";
import type { VehicleLook } from "../data/toTrain";
import { elevationAtM } from "../sim/track";
import { createAtlas } from "./atlas";
import { createBackground } from "./background";
import { createBuildingView } from "./buildingView";
import { createSignalView } from "./signalView";
import type { NpcView } from "../sim/npc";
import type { SignalState } from "../sim/signals";
import { cameraCentreM } from "./camera";
import { createStationSigns } from "./stationSigns";
import { createTrainView } from "./trainView";
import { createWorld } from "./world";

export interface Scene {
  view: Container;
  update(
    screenW: number,
    screenH: number,
    frontM: number,
    viewWidthM: number,
    signalStates: SignalState[],
    heading: number,
    frameS: number,
    npcs?: NpcView[],
    lookAhead?: number,
  ): void;
}

/** `screenH` ist die Höhe über dem Führerpult. Setzt Welt, Zug und Schilder zusammen und richtet sie nach der Kamera aus. */
export async function createScene(
  track: TrackFile,
  looks: VehicleLook[],
  graphics: Record<string, string>,
) {
  const atlas = createAtlas(looks);
  const world = createWorld(track, atlas);
  const train = createTrainView(looks, atlas);
  const signs = createStationSigns(track);
  const meters = new Container();
  const buildings = await createBuildingView(track, graphics);
  const signals = createSignalView(track.signals, track.grades);
  meters.addChild(world.view, buildings, signals.view, train.view);
  const view = new Container();
  const background = createBackground();
  view.addChild(background.view, meters, signs.view);
  const trainLengthM = looks.reduce((sum, l) => sum + l.lengthM, 0);

  return {
    view,
    update(
      screenW: number,
      screenH: number,
      frontM: number,
      viewWidthM: number,
      signalStates: SignalState[],
      heading: number,
    ) {
      signals.update(signalStates);
      const scale = screenW / viewWidthM;
      const centreM = cameraCentreM(frontM, trainLengthM, viewWidthM, heading);
      const centreY = -elevationAtM(track.grades, centreM);
      const offsetX = screenW / 2 - centreM * scale;
      const railY = Math.max(screenH * 0.75, screenH - 36);
      const offsetY = railY - centreY * scale;
      // Der Weg wird mit festem Maßstab gezählt, damit Zoomen den Hintergrund nicht verschiebt.
      background.update(screenW, railY, centreM * 10, viewWidthM);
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
