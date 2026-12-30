/**
 * Szene für Strecken mit Tiefe (Kurven, Nebengleise, Dinge vor dem Gleis). Alles
 * wird in jedem Bild neu in Bildschirmkoordinaten gerechnet. Vorerst ein Prototyp
 * neben `scene.ts`.
 */
import { Container, Graphics, Sprite } from "pixi.js";
import type { TrackFile } from "../../data/schema";
import type { VehicleLook } from "../../data/toTrain";
import type { SignalState } from "../../sim/signals";
import { elevationAtM } from "../../sim/track";
import { createAtlas, glassKey, lookKey, PIXELS_PER_M } from "../atlas";
import { createBackground } from "../background";
import { textureFromSvg } from "../buildingView";
import { cameraCentreM } from "../camera";
import { noise } from "../chunk";
import { SCENERY, type SceneryName } from "../pixelArt/scenery";
import { VEHICLE_HEIGHT_M } from "../pixelArt/vehicles";
import { drawDistant, drawMain } from "../signalView";
import { createStationSigns } from "../stationSigns";
import { createProjection, CURVE_STRENGTHS, passViewM, type Project } from "./projection";
import { createStripMesh } from "./stripMesh";

export interface ParkedTrain {
  depthM: number;
  frontM: number;
  looks: VehicleLook[];
}

/** So weit reicht der Boden hinter das Gleis. */
const GROUND_FAR_M = 16;
const STEP_M = 4;
const SLEEPER_M = 1.2;
const BUILDING_DEPTH_M = 12;
const WIRE_M = 4.95;
/** Wie schnell etwas beim Vorbeifahren der Kamera verschwindet (je Sekunde). */
const FADE_PER_S = 3;
/** Fremde Züge etwas dunkler, damit man den eigenen erkennt. */
const OTHER_TRAIN_TINT = 0xb4bccb;

interface Span {
  fromM: number;
  toM: number;
}

/** Ein Ding in einer festen Tiefe, das sich selbst neu zeichnet. */
interface Item {
  depthM: number;
  view: Container;
  draw(project: Project, visible: Span, boost: number): void;
}

/** Zeichnet Schwellen und Schiene eines Gleises. */
function drawRails(g: Graphics, project: Project, depthM: number, span: Span, boost: number) {
  if (span.toM <= span.fromM) return;
  if (project((span.fromM + span.toM) / 2, depthM, 0, boost).size >= 5) {
    for (let x = Math.ceil(span.fromM / SLEEPER_M) * SLEEPER_M; x < span.toM; x += SLEEPER_M) {
      const p = project(x, depthM, 0, boost);
      g.rect(p.x, p.y - 0.05 * p.size, 0.5 * p.size, 0.25 * p.size);
    }
    g.fill(0x4a3a2c);
  }
  const start = project(span.fromM, depthM, 0, boost);
  g.moveTo(start.x, start.y);
  for (let x = span.fromM + STEP_M; x < span.toM + STEP_M; x += STEP_M) {
    const p = project(Math.min(x, span.toM), depthM, 0, boost);
    g.lineTo(p.x, p.y);
  }
  const middle = project((span.fromM + span.toM) / 2, depthM, 0, boost);
  g.stroke({ width: Math.max(0.18 * middle.size, 1), color: 0x8b8680 });
}

function spritesOfTrain(
  train: { view: Container },
  looks: VehicleLook[],
  texture: (look: VehicleLook) => Parameters<typeof createStripMesh>[0],
) {
  return looks.map((look) => {
    const strip = createStripMesh(texture(look), look.lengthM, VEHICLE_HEIGHT_M);
    train.view.addChild(strip.mesh);
    return strip;
  });
}

export async function createDepthScene(
  track: TrackFile,
  looks: VehicleLook[],
  parked: ParkedTrain[],
  graphics: Record<string, string>,
) {
  const front = parked.filter((p) => p.depthM < 0);
  const behind = parked.filter((p) => p.depthM >= 0);
  const atlas = createAtlas(
    [...looks, ...behind.flatMap((p) => p.looks)],
    front.flatMap((p) => p.looks),
  );
  const items: Item[] = [];

  /** Zug, dessen Spitze bei `frontM` steht; gibt eine Funktion zum Ausrichten zurück. */
  function createTrain(vehicles: VehicleLook[], depthM: number, seeThrough: boolean) {
    const view = new Container();
    const strips = spritesOfTrain({ view }, vehicles, (look) =>
      atlas(seeThrough ? glassKey(look) : lookKey(look)),
    );
    if (depthM !== 0) for (const strip of strips) strip.mesh.tint = OTHER_TRAIN_TINT;
    const update = (frontM: number, project: Project, visible: Span, boost: number) => {
      let offsetM = 0;
      vehicles.forEach((look, i) => {
        const rearM = frontM - offsetM - look.lengthM;
        offsetM += look.lengthM;
        const strip = strips[i]!;
        strip.mesh.visible = rearM < visible.toM && rearM + look.lengthM > visible.fromM;
        if (strip.mesh.visible) strip.update(rearM, (x) => project(x, depthM, 0, boost));
      });
    };
    return { view, update };
  }

  for (const side of track.sideTracks) {
    const rails = new Graphics();
    items.push({
      depthM: side.depthM,
      view: rails,
      draw(project, visible, boost) {
        const span = {
          fromM: Math.max(side.startM, visible.fromM),
          toM: Math.min(side.endM, visible.toM),
        };
        drawRails(rails.clear(), project, side.depthM, span, boost);
      },
    });
  }
  for (const train of parked) {
    const view = createTrain(train.looks, train.depthM, train.depthM < 0);
    items.push({
      // Knapp vor dem eigenen Gleis, damit der Zug nach den Schienen gezeichnet wird.
      depthM: train.depthM - 0.01,
      view: view.view,
      draw: (project, visible, boost) => view.update(train.frontM, project, visible, boost),
    });
  }

  const standing = (name: SceneryName, positionM: number, depthM: number) => {
    const sprite = new Sprite(atlas(name));
    sprite.anchor.set(0.5, 1);
    items.push({
      depthM,
      view: sprite,
      draw(project, visible, boost) {
        const half = SCENERY[name].widthM / 2;
        sprite.renderable = positionM + half > visible.fromM && positionM - half < visible.toM;
        const p = project(positionM, depthM, 0, boost);
        sprite.position.set(p.x, p.y);
        sprite.scale.set(p.size / PIXELS_PER_M);
      },
    });
  };
  for (const thing of track.scenery) standing(thing.kind, thing.positionM, thing.depthM);
  // Hinter dem Gleis stehen wie auf den anderen Strecken zufällige Bäume und Häuser.
  for (let i = 0, x = track.startM; x < track.endM; i++, x += 17) {
    const nearStation = track.stations.some((s) => Math.abs(s.positionM - x) < 400);
    const name: SceneryName =
      nearStation && noise(i + 1) < 0.5 ? "house" : noise(i + 2) < 0.5 ? "tree" : "fir";
    if (noise(i + 3) < 0.7) standing(name, x + noise(i) * 14, 8 + noise(i + 4) * 7);
  }

  for (const station of track.stations) {
    const svg = station.building ? graphics[station.building] : undefined;
    if (!svg) continue;
    const sprite = new Sprite(await textureFromSvg(svg));
    sprite.anchor.set(0.5, 1);
    const positionM = station.positionM - station.platformLengthM * 0.25;
    items.push({
      depthM: BUILDING_DEPTH_M,
      view: sprite,
      draw(project) {
        const p = project(positionM, BUILDING_DEPTH_M, 0.55);
        sprite.position.set(p.x, p.y);
        sprite.scale.set(p.size / PIXELS_PER_M);
      },
    });
  }

  const view = new Container();
  const background = createBackground();
  const ground = new Graphics();
  const backLayer = new Container();
  const ownRails = new Graphics();
  const ownTrain = createTrain(looks, 0, false);
  const frontLayer = new Container();
  const signalLayer = new Container();
  const signs = createStationSigns(track);
  // Von hinten nach vorn; die Signale liegen immer obenauf.
  view.addChild(
    background.view,
    ground,
    backLayer,
    ownRails,
    ownTrain.view,
    frontLayer,
    signalLayer,
    signs.view,
  );
  items.sort((a, b) => b.depthM - a.depthM);
  for (const item of items) (item.depthM < -0.5 ? frontLayer : backLayer).addChild(item.view);

  const signals = track.signals.map((signal) => {
    const place = (positionM: number) => {
      const g = new Graphics();
      signalLayer.addChild(g);
      return { g, positionM };
    };
    return {
      main: place(signal.positionM),
      distant: signal.distantPositionM === null ? null : place(signal.distantPositionM),
      drawn: undefined as boolean | undefined,
    };
  });

  /** 1 = sichtbar, 0 = die Kamera ist daran vorbei. */
  const shown = items.map(() => 1);
  const trainLengthM = looks.reduce((sum, l) => sum + l.lengthM, 0);
  let curveStrength = CURVE_STRENGTHS[""]!;

  function drawGround(project: Project, visible: Span, bottomY: number) {
    const points: number[] = [];
    for (let x = visible.fromM; x < visible.toM + STEP_M; x += STEP_M) {
      const p = project(x, GROUND_FAR_M, 0);
      points.push(p.x, p.y);
    }
    points.push(points[points.length - 2]!, bottomY, points[0]!, bottomY);
    ground.clear().poly(points).fill(0x4f8a3c);
  }

  /** Eigenes Gleis mit Bahnsteigen dahinter, Masten und Fahrdraht. */
  function drawOwnTrack(project: Project, span: Span) {
    const g = ownRails.clear();
    for (const station of track.stations) {
      const fromM = Math.max(span.fromM, station.positionM - station.platformLengthM);
      const toM = Math.min(span.toM, station.positionM + 10);
      if (toM <= fromM) continue;
      const band = (depthA: number, heightA: number, depthB: number, heightB: number) => {
        const a: number[] = [];
        const b: number[] = [];
        for (let x = fromM; x < toM + STEP_M; x += STEP_M) {
          const at = Math.min(x, toM);
          const low = project(at, depthA, heightA);
          const high = project(at, depthB, heightB);
          a.push(low.x, low.y);
          b.unshift(high.x, high.y);
        }
        return [...a, ...b];
      };
      g.poly(band(1.8, 0, 1.8, 0.55)).fill(0x8f8c85);
      g.poly(band(1.8, 0.55, 4.5, 0.55)).fill(0xb9b6ae);
      g.poly(band(1.8, 0.5, 1.8, 0.62)).fill(0xf2f2f2);
    }
    // Masten hinter dem Gleis
    for (let x = Math.ceil(span.fromM / 50) * 50; x < span.toM; x += 50) {
      const p = project(x, 2, 0);
      g.rect(p.x, p.y - 6.6 * p.size, Math.max(0.25 * p.size, 1), 6.6 * p.size);
    }
    g.fill(0x6a6f75);
    drawRails(g, project, 0, span, 1);
    const start = project(span.fromM, 0, WIRE_M);
    g.moveTo(start.x, start.y);
    for (let x = span.fromM + STEP_M; x < span.toM + STEP_M; x += STEP_M) {
      const p = project(x, 0, WIRE_M);
      g.lineTo(p.x, p.y);
    }
    const middle = project((span.fromM + span.toM) / 2, 0, WIRE_M);
    g.stroke({ width: Math.max(0.06 * middle.size, 1), color: 0x333333 });
  }

  return {
    view,
    setCurveStrength(name: string) {
      curveStrength = CURVE_STRENGTHS[name] ?? CURVE_STRENGTHS[""]!;
    },
    update(
      screenW: number,
      screenH: number,
      frontM: number,
      viewWidthM: number,
      signalStates: SignalState[],
      heading: number,
      frameS: number,
    ) {
      const centreM = cameraCentreM(frontM, trainLengthM, viewWidthM, heading);
      // Unter dem Gleis bleibt etwas Platz für das, was davor steht.
      const railY = screenH - Math.max(36, screenH * 0.16);
      const dropPx = railY * 0.42;
      const { project, visibleSpan } = createProjection({
        screenW,
        railY,
        dropPx,
        scale: screenW / viewWidthM,
        viewWidthM,
        centreM,
        curveStrength,
        curves: track.curves,
        grades: track.grades,
      });
      // Feste Höhe, damit der Hintergrund beim Zoomen nicht neu gezeichnet wird.
      background.update(screenW, Math.round(railY - dropPx * 0.2), centreM * 10, viewWidthM);

      /** Sichtbarer Abschnitt in einer Tiefe, mit etwas Rand. */
      const visibleAt = (depthM: number, boost: number): Span => {
        const { fromM, toM } = visibleSpan(depthM, boost);
        // Auf ein festes Raster gerundet, damit Linienpunkte nicht wandern.
        return {
          fromM: (Math.floor(fromM / STEP_M) - 2) * STEP_M,
          toM: (Math.ceil(toM / STEP_M) + 2) * STEP_M,
        };
      };

      drawGround(project, visibleAt(GROUND_FAR_M, 1), screenH + 600);
      drawOwnTrack(project, visibleAt(0, 1));
      ownTrain.update(frontM, project, visibleAt(0, 1), 1);

      items.forEach((item, i) => {
        const wanted = viewWidthM >= passViewM(item.depthM) ? 1 : 0;
        const stepS = FADE_PER_S * frameS;
        shown[i] = Math.min(Math.max(shown[i]! + (wanted ? stepS : -stepS), 0), 1);
        const alpha = shown[i]!;
        item.view.visible = alpha > 0;
        if (!item.view.visible) return;
        item.view.alpha = alpha;
        // Beim Verschwinden wächst es zusätzlich: Die Kamera zieht daran vorbei.
        const boost = 1 + 0.4 * (1 - alpha);
        item.draw(project, visibleAt(item.depthM, boost), boost);
      });

      signals.forEach((signal, i) => {
        const { stop } = signalStates[i]!;
        const redraw = signal.drawn !== stop;
        signal.drawn = stop;
        for (const [part, draw] of [
          [signal.main, drawMain],
          [signal.distant, drawDistant],
        ] as const) {
          if (!part) continue;
          if (redraw) draw(part.g.clear(), stop);
          const p = project(part.positionM, 0, 0);
          part.g.position.set(p.x, p.y);
          part.g.scale.set(p.size);
        }
      });

      signs.update((x, y) => project(x, 6, -y - elevationAtM(track.grades, x)));
    },
  };
}
