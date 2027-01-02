/**
 * Szene mit Tiefe: Kurven, weitere Gleise, fahrende Züge, Dinge vor dem Gleis. Alles
 * Sichtbare wird in jedem Bild neu in Bildschirmkoordinaten gerechnet.
 */
import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import type { TrackFile } from "../../data/schema";
import {
  deadEnds,
  openSideSpan,
  sideDepthM,
  type DepthAt,
  type SideTrack,
  type Span,
} from "../../data/sideTracks";
import type { VehicleLook } from "../../data/toTrain";
import type { NpcView } from "../../sim/npc";
import type { SignalState } from "../../sim/signals";
import {
  createAtlas,
  glassKey,
  lookKey,
  pantographKey,
  PIXELS_PER_M,
  turnedKey,
  type Atlas,
} from "../atlas";
import { createBackground } from "../background";
import { cameraCentreM } from "../camera";
import { SCENERY, type SceneryName } from "../pixelArt/scenery";
import { isMirrored, VEHICLE_HEIGHT_M } from "../pixelArt/vehicles";
import { drawDistantLamps, drawDistantMast, drawMainLamps, drawMainMast } from "../signalView";
import { createStationSigns } from "../stationSigns";
import { textureFromSvg } from "../svg";
import { buildingPositionM, platformSpan } from "../../data/stations";
import { drawGround, zonesOf, type Standing } from "./landscape";
import { createProjection, passViewM, type Project } from "./projection";
import { createStripMesh } from "./stripMesh";
import { createTracksView, partsWithin, stepFor, type Rails } from "./tracksView";

export interface ParkedTrain {
  /** Das Gleis, auf dem der Zug steht. */
  side: SideTrack;
  frontM: number;
  direction: 1 | -1;
  looks: VehicleLook[];
}

export interface MovingTrain {
  looks: VehicleLook[];
  direction: 1 | -1;
  depthAt: DepthAt;
  /** Kommt der Zug vor das eigene Gleis? Dann braucht er durchsichtige Fenster. */
  comesInFront: boolean;
}

const WIRE_M = 4.95;
const PLATFORM_M = 0.55;
const ROOF_M = 4.3;
const WALL_M = 3;
/** Anteil der Bildhöhe unterhalb des eigenen Gleises. */
const BELOW_RAIL = 0.1;
/** Wie steil man von oben schaut: Abstand Gleis–Horizont im Verhältnis zur Höhe darüber. */
const TILT = 0.8;
/** Der Fahrdraht hängt an Masten hinter dem eigenen Gleis, vor einem Bahnsteig dort. */
const CATENARY_DEPTH_M = 1.7;
/** Gerade so weit hinten, dass der eigene Zug die Masten seiner Signale verdeckt. */
const MAST_DEPTH_M = 0.1;
/** Wie schnell etwas beim Vorbeifahren der Kamera verschwindet (je Sekunde). */
const FADE_PER_S = 3;
/** So steil fällt der Hang hinter der Bodenkante ab; Züge versinken dahinter. */
const SLOPE = 0.4;
/** Fremde Züge etwas dunkler, damit man den eigenen erkennt. */
const OTHER_TRAIN_TINT = 0xd0d5de;

/** Etwas in einer Tiefe, das sich selbst neu zeichnet. */
interface Thing {
  view: Container;
  depthM: number;
  fromM: number;
  toM: number;
  /** 1 = sichtbar, 0 = die Kamera ist daran vorbei. */
  shown: number;
  draw(project: Project, boost: number, visible: Span, stepM: number): void;
}

/** Zusammenhängende Fläche zwischen zwei Linien in fester Tiefe und Höhe. */
function band(
  project: Project,
  span: Span,
  stepM: number,
  [depthA, heightA]: [number, number],
  [depthB, heightB]: [number, number],
): number[] {
  const a: number[] = [];
  const b: number[] = [];
  for (let x = span.fromM; x < span.toM + stepM; x += stepM) {
    const at = Math.min(x, span.toM);
    const low = project(at, depthA, heightA);
    const high = project(at, depthB, heightB);
    a.push(low.x, low.y);
    b.push(high.y, high.x);
  }
  return a.concat(b.reverse());
}

const overlap = (a: Span, b: Span): Span => ({
  fromM: Math.max(a.fromM, b.fromM),
  toM: Math.min(a.toM, b.toM),
});

/** Gebäude und Hintergrund, die es nur einmal gibt, egal welcher Zug fährt. */
export interface SceneStage {
  buildings: Map<string, Texture>;
  background: ReturnType<typeof createBackground>;
}

/** Dazu die Bilder der Züge einer Fahrt; sie bleiben beim Wechsel des Fahrwegs erhalten. */
export interface SceneKit extends SceneStage {
  atlas: Atlas;
}

export async function createSceneStage(graphics: Record<string, string>): Promise<SceneStage> {
  const buildings = await Promise.all(
    Object.entries(graphics).map(async ([name, svg]) => [name, await textureFromSvg(svg)] as const),
  );
  return { buildings: new Map(buildings), background: createBackground() };
}

export const createSceneKit = (
  stage: SceneStage,
  looks: VehicleLook[],
  otherTrains: VehicleLook[],
): SceneKit => ({
  ...stage,
  atlas: createAtlas(
    [...looks, ...otherTrains],
    otherTrains,
    looks,
    Object.keys(SCENERY) as SceneryName[],
  ),
});

export interface SceneContent {
  track: TrackFile;
  parked: ParkedTrain[];
  moving: MovingTrain[];
  scenery: Standing[];
  flipped: boolean;
}

export function createDepthScene(
  { atlas, buildings, background }: SceneKit,
  looks: VehicleLook[],
  { track, parked, moving, scenery, flipped }: SceneContent,
) {
  /** Wohin im Bild die Fahrtrichtung zeigt: 1 = rechts, -1 = links. */
  const facingRight = flipped ? -1 : 1;
  const groundM = track.groundDepthM;
  const isFront = (side: SideTrack) => side.path.some((p) => p.depthM < 0);

  /** Stellung des Stromabnehmers am eigenen Zug. */
  let pantograph = 1;
  const things: Thing[] = [];
  const world = new Container({ sortableChildren: true });
  const add = (thing: Omit<Thing, "shown">): Thing => {
    const full = { ...thing, shown: 1 };
    things.push(full);
    full.view.zIndex = -full.depthM;
    return full;
  };

  /** Ein Zug auf einem Gleis mit veränderlicher Tiefe; jeder Wagen ist ein eigenes Ding. */
  function createTrain(vehicles: VehicleLook[], depthAt: DepthAt, own: boolean, glass: boolean) {
    const cars = vehicles.map((look) => {
      const keys = { solid: lookKey(look), seeThrough: glass ? glassKey(look) : lookKey(look) };
      const strip = createStripMesh(atlas.get(keys.solid), look.lengthM, VEHICLE_HEIGHT_M);
      if (!own) strip.mesh.tint = OTHER_TRAIN_TINT;
      let leftM = 0;
      let rightM = 0;
      const thing = add({
        view: strip.mesh,
        depthM: 0,
        fromM: Infinity,
        toM: Infinity,
        draw(project, boost) {
          const [leftDepthM, rightDepthM] = [depthAt(leftM), depthAt(rightM)];
          strip.update(
            project(leftM, Math.min(leftDepthM, groundM), 0, boost),
            project(rightM, Math.min(rightDepthM, groundM), 0, boost),
            (part) => {
              const depthM = leftDepthM + (rightDepthM - leftDepthM) * part;
              return Math.max(depthM - groundM, 0) * SLOPE;
            },
          );
        },
      });
      return {
        look,
        thing,
        move(noseM: number, direction: 1 | -1) {
          const tailM = noseM - direction * look.lengthM;
          thing.fromM = Math.min(noseM, tailM);
          thing.toM = Math.max(noseM, tailM);
          const toLeft = direction * facingRight === -1;
          const turned = toLeft && isMirrored(look.sprite);
          // Linkes Bildende des Wagens; in der Gegenrichtung liegt es an der höheren Stelle.
          const swapped = turned !== flipped;
          leftM = swapped ? thing.toM : thing.fromM;
          rightM = swapped ? thing.fromM : thing.toM;
          const depths = [depthAt(noseM), depthAt(tailM)];
          // Ganz hinter der Kante: nicht mehr zeichnen.
          if ((Math.min(...depths) - groundM) * SLOPE > VEHICLE_HEIGHT_M) thing.fromM = Infinity;
          thing.depthM = (depths[0]! + depths[1]!) / 2;
          // In halben Metern, damit nicht in jedem Bild neu sortiert wird.
          const z = -Math.round(thing.depthM * 2) / 2;
          if (thing.view.zIndex !== z) thing.view.zIndex = z;
          // Durch die Fenster sieht man nur bei Zügen, die vor dem eigenen stehen.
          const key = z > 0 ? keys.seeThrough : keys.solid;
          const facing = toLeft ? turnedKey(key, look) : key;
          const texture = atlas.get(own ? pantographKey(facing, look, pantograph) : facing);
          if (strip.mesh.texture !== texture) strip.mesh.texture = texture;
        },
      };
    });
    return {
      update(frontM: number, direction: 1 | -1) {
        let noseM = frontM;
        for (const car of cars) {
          car.move(noseM, direction);
          noseM -= direction * car.look.lengthM;
        }
      },
      hide() {
        for (const { thing } of cars) thing.fromM = Infinity;
      },
    };
  }

  for (const { side, frontM, direction, looks: vehicles } of parked) {
    const train = createTrain(vehicles, (x) => sideDepthM(side, x), false, isFront(side));
    train.update(frontM, direction);
  }
  const movingTrains = moving.map((m) => createTrain(m.looks, m.depthAt, false, m.comesInFront));

  for (const { name, positionM, depthM } of scenery) {
    const sprite = new Sprite(atlas.get(name));
    sprite.anchor.set(0.5, 1);
    const half = SCENERY[name].widthM / 2;
    add({
      view: sprite,
      depthM,
      fromM: positionM - half,
      toM: positionM + half,
      draw(project, boost) {
        const p = project(positionM, depthM, 0, boost);
        sprite.position.set(p.x, p.y);
        sprite.scale.set(p.size / PIXELS_PER_M);
      },
    });
  }

  for (const station of track.stations) {
    const texture = station.building ? buildings.get(station.building) : undefined;
    if (!texture) continue;
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5, 1);
    const half = sprite.width / PIXELS_PER_M / 2;
    const positionM = buildingPositionM(station);
    const depthM = station.buildingDepthM;
    add({
      view: sprite,
      depthM,
      fromM: positionM - half,
      toM: positionM + half,
      draw(project) {
        const p = project(positionM, depthM, PLATFORM_M);
        sprite.position.set(p.x, p.y);
        sprite.scale.set(p.size / PIXELS_PER_M);
      },
    });
  }

  const ownPlatforms = track.stations.map((s) => ({
    ...platformSpan(s),
    depthM: s.platformDepthM,
    widthM: s.platformWidthM,
    roof: s.platformRoof,
  }));
  for (const { startM, endM, depthM, widthM, roof } of [...ownPlatforms, ...track.platforms]) {
    const g = new Graphics();
    const farM = depthM + widthM;
    add({
      view: g,
      depthM,
      fromM: startM,
      toM: endM,
      draw(project, _boost, visible, stepM) {
        const span = overlap({ fromM: startM, toM: endM }, visible);
        g.clear();
        if (span.toM <= span.fromM) return;
        const area = (near: [number, number], far: [number, number], color: number) =>
          g.poly(band(project, span, stepM, near, far)).fill(color);
        area([depthM, 0], [depthM, PLATFORM_M], 0x8f8c85);
        area([depthM, PLATFORM_M], [farM, PLATFORM_M], 0xb9b6ae);
        area([depthM, PLATFORM_M], [depthM + 0.35, PLATFORM_M], 0xf2f2f2);
        // Ein Dach vor dem eigenen Zug würde ihn die ganze Zeit verdecken.
        if (!roof || depthM < 0) return;
        // Das Dach endet vor den Bahnsteigenden.
        const covered = overlap({ fromM: startM + 15, toM: endM - 25 }, span);
        if (covered.toM <= covered.fromM) return;
        const middleM = depthM + widthM / 2;
        for (let x = Math.ceil(covered.fromM / 12) * 12; x < covered.toM; x += 12) {
          const foot = project(x, middleM, PLATFORM_M);
          const top = project(x, middleM, ROOF_M);
          g.rect(foot.x, top.y, Math.max(0.3 * foot.size, 1), foot.y - top.y);
        }
        g.fill(0x5b646e);
        const cover = (near: [number, number], far: [number, number], color: number) =>
          g.poly(band(project, covered, stepM, near, far)).fill(color);
        cover([depthM + 0.5, ROOF_M], [farM - 0.5, ROOF_M], 0x7d8791);
        cover([depthM + 0.5, ROOF_M - 0.35], [depthM + 0.5, ROOF_M], 0x4b545e);
      },
    });
  }

  for (const wall of track.walls) {
    const g = new Graphics();
    const { depthM } = wall;
    add({
      view: g,
      depthM,
      fromM: wall.startM,
      toM: wall.endM,
      draw(project, _boost, visible, stepM) {
        const span = overlap({ fromM: wall.startM, toM: wall.endM }, visible);
        g.clear();
        if (span.toM <= span.fromM) return;
        g.poly(band(project, span, stepM, [depthM, 0], [depthM, WALL_M])).fill(0x8fa08f);
        g.poly(band(project, span, stepM, [depthM, 1], [depthM, 1.7])).fill(0x6f8a78);
        for (let x = Math.ceil(span.fromM / 5) * 5; x < span.toM; x += 5) {
          const p = project(x, depthM, 0);
          g.rect(p.x, p.y - WALL_M * p.size, Math.max(0.2 * p.size, 1), WALL_M * p.size);
        }
        g.fill(0x5d6b62);
      },
    });
  }

  for (const side of track.sideTracks) {
    for (const { positionM, stop } of side.signals) {
      const g = new Graphics();
      drawMainMast(g);
      drawMainLamps(g, stop);
      // Rechts neben seinem Gleis, also etwas davor.
      const depthM = sideDepthM(side, positionM) - 1.2;
      add({
        view: g,
        depthM,
        fromM: positionM - 1,
        toM: positionM + 1,
        draw(project, boost) {
          const p = project(positionM, depthM, 0, boost);
          g.position.set(p.x, p.y);
          g.scale.set(p.size);
        },
      });
    }
  }

  // Prellböcke, wo ein Gleis sichtbar aufhört
  for (const { side, positionM, facing } of deadEnds(track)) {
    const g = new Graphics();
    // Der Balken steht am Gleisende, die Stütze dahinter.
    g.poly([0, 0, 0, -1.1, facing * facingRight * 1.4, 0]).fill(0x4b515a);
    g.rect(-0.25, -1.45, 0.5, 0.6).fill(0xc8322b);
    g.rect(-0.25, -1.25, 0.5, 0.2).fill(0xf2f2f2);
    const depthM = sideDepthM(side, positionM) + 0.4;
    add({
      view: g,
      depthM,
      fromM: positionM - 2,
      toM: positionM + 2,
      draw(project, boost) {
        const p = project(positionM, depthM, 0, boost);
        g.position.set(p.x, p.y);
        g.scale.set(p.size);
      },
    });
  }

  // Masten und Fahrdraht des eigenen Gleises, vor dem Bahnsteig und hinter dem Zug
  const catenary = new Graphics();
  add({
    view: catenary,
    depthM: CATENARY_DEPTH_M,
    fromM: -Infinity,
    toM: Infinity,
    draw(project, _boost, visible, stepM) {
      const g = catenary.clear();
      for (let x = Math.ceil(visible.fromM / 50) * 50; x < visible.toM; x += 50) {
        const p = project(x, 2.6, 0);
        g.rect(p.x, p.y - 6.6 * p.size, Math.max(0.25 * p.size, 1), 6.6 * p.size);
      }
      g.fill(0x6a6f75);
      const start = project(visible.fromM, 0, WIRE_M);
      g.moveTo(start.x, start.y);
      for (let x = visible.fromM + stepM; x < visible.toM + stepM; x += stepM) {
        const p = project(x, 0, WIRE_M);
        g.lineTo(p.x, p.y);
      }
      const middle = project((visible.fromM + visible.toM) / 2, 0, WIRE_M);
      g.stroke({ width: Math.max(0.06 * middle.size, 1), color: 0x333333 });
    },
  });

  const ownTrain = createTrain(looks, () => 0, true, false);

  const view = new Container();
  const ground = new Graphics();
  const rails = createTracksView();
  const signalLayer = new Container();
  const signs = createStationSigns(track);
  // Von hinten nach vorn; die Lampen der Signale liegen immer obenauf.
  view.addChild(background.view, ground, rails.view, world, signalLayer, signs.view);

  const bridges = zonesOf(track)
    .filter((z) => z.kind === "fluss")
    .map((z) => z.span);

  const signals = track.signals.map((signal) => {
    const place = (positionM: number, drawMast: (g: Graphics) => void) => {
      const g = new Graphics();
      signalLayer.addChild(g);
      const mast = new Graphics();
      drawMast(mast);
      add({
        view: mast,
        depthM: MAST_DEPTH_M,
        fromM: positionM - 1,
        toM: positionM + 1,
        draw(project) {
          const p = project(positionM, 0, 0);
          mast.position.set(p.x, p.y);
          mast.scale.set(p.size);
        },
      });
      return { g, positionM };
    };
    return {
      main: place(signal.positionM, drawMainMast),
      distant:
        signal.distantPositionM === null ? null : place(signal.distantPositionM, drawDistantMast),
      drawn: undefined as boolean | undefined,
    };
  });

  /** Nur was im Bild ist, hängt im Szenenbaum; der Rest eines langen Fahrwegs kostet nichts. */
  const setInWorld = (shape: Container, wanted: boolean) => {
    if (wanted === (shape.parent === world)) return;
    if (wanted) world.addChild(shape);
    else world.removeChild(shape);
  };

  const trainLengthM = looks.reduce((sum, l) => sum + l.lengthM, 0);

  return {
    view,
    /** 0 = Stromabnehmer unten, 1 = am Fahrdraht. */
    setPantograph(level: number) {
      pantograph = level;
    },
    /** Räumt auf, wenn eine Szene für einen neuen Fahrweg übernimmt. */
    destroy() {
      view.removeChild(background.view);
      for (const thing of things) thing.view.destroy();
      view.destroy({ children: true });
    },
    update(
      screenW: number,
      screenH: number,
      frontM: number,
      viewWidthM: number,
      signalStates: SignalState[],
      heading: number,
      frameS: number,
      npcs: NpcView[] = [],
      lookAhead = 0,
    ) {
      const centreM = cameraCentreM(frontM, trainLengthM, viewWidthM, heading, lookAhead);
      // Unter dem Gleis nur so viel Platz, wie die Gleise davor brauchen: Oben gibt es mehr zu sehen.
      const railY = screenH - Math.max(28, screenH * BELOW_RAIL);
      // Hohe Kamera, damit Nebengleise und Weichen gut zu unterscheiden sind.
      const dropPx = railY * TILT;
      const { project, visibleSpan } = createProjection({
        screenW,
        railY,
        dropPx,
        scale: screenW / viewWidthM,
        viewWidthM,
        centreM,
        curves: track.curves,
        grades: track.grades,
        flipped,
      });
      // Feste Höhe, damit der Hintergrund beim Zoomen nicht neu gezeichnet wird.
      background.update(screenW, Math.round(railY - dropPx * 0.2), facingRight * centreM * 10, viewWidthM);

      const stepM = stepFor(viewWidthM);
      /** Sichtbarer Abschnitt; auf ein festes Raster gerundet, damit Linienpunkte nicht wandern. */
      const visibleAt = (depthM: number): Span => {
        const { fromM, toM } = visibleSpan(depthM);
        return {
          fromM: (Math.floor(fromM / 8) - 1) * 8,
          toM: (Math.ceil(toM / 8) + 1) * 8,
        };
      };
      const widest = visibleAt(groundM);
      const ownSpan = visibleAt(0);

      drawGround(ground, project, track, widest, screenH + 600, stepM);

      // Weiter vorn als das liegt ein Gleis unterhalb des Bildes.
      const nearestM = -0.3 * viewWidthM;
      const sides = track.sideTracks.flatMap((side) => {
        const span = overlap(openSideSpan(track, side), widest);
        if (span.toM <= span.fromM) return [];
        const whole: Rails = { span, depthAt: (x) => sideDepthM(side, x) };
        return partsWithin(whole, nearestM, groundM, stepM);
      });
      const own: Rails = { span: ownSpan, depthAt: () => 0 };
      rails.update(project, [...sides, own], bridges, stepM);

      ownTrain.update(frontM, 1);
      movingTrains.forEach((train, i) => {
        const state = npcs[i];
        if (state?.visible) train.update(state.frontM, moving[i]!.direction);
        else train.hide();
      });

      const fade = FADE_PER_S * frameS;
      for (const thing of things) {
        const { view: shape, depthM } = thing;
        if (thing.fromM >= widest.toM || thing.toM <= widest.fromM) {
          setInWorld(shape, false);
          continue;
        }
        let boost = 1;
        if (depthM < -0.5) {
          const step = viewWidthM >= passViewM(depthM) ? fade : -fade;
          thing.shown = Math.min(Math.max(thing.shown + step, 0), 1);
          // Beim Verschwinden wächst es zusätzlich: Die Kamera zieht daran vorbei.
          boost = 1 + 0.4 * (1 - thing.shown);
        } else {
          thing.shown = 1;
        }
        const visible = thing.shown > 0;
        setInWorld(shape, visible);
        if (!visible) continue;
        if (shape.alpha !== thing.shown) shape.alpha = thing.shown;
        thing.draw(project, boost, widest, stepM);
      }

      signals.forEach((signal, i) => {
        const { stop } = signalStates[i]!;
        const redraw = signal.drawn !== stop;
        signal.drawn = stop;
        for (const [part, draw] of [
          [signal.main, drawMainLamps],
          [signal.distant, drawDistantLamps],
        ] as const) {
          if (!part) continue;
          if (redraw) draw(part.g.clear(), stop);
          part.g.visible = part.positionM > ownSpan.fromM && part.positionM < ownSpan.toM;
          if (!part.g.visible) continue;
          const p = project(part.positionM, 0, 0);
          part.g.position.set(p.x, p.y);
          part.g.scale.set(p.size);
        }
      });

      signs.update((x, heightM) => project(x, 6, heightM), ownSpan);
    },
  };
}
