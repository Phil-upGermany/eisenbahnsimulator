/**
 * Darstellung mit Tiefe als reine Rechnung. Die Tiefe in Metern ist positiv hinter
 * dem eigenen Gleis (weiter weg) und negativ davor (näher am Betrachter).
 */
import type { TrackFile } from "../../data/schema";
import { elevationAtM } from "../../sim/track";

export type Curve = TrackFile["curves"][number];

export type SideTrack = TrackFile["sideTracks"][number];
export type DepthAt = (positionM: number) => number;

export interface Span {
  fromM: number;
  toM: number;
}

/** Gedachter Abstand der Kamera zum eigenen Gleis je Meter sichtbarer Breite. */
const CAMERA_PER_VIEW = 1.1;
/** Wie stark sich die Größe in Kurven ändert (frei gewählt, mit dem Krümmungsradius verrechnet). */
export const CURVE_STRENGTH = 130;
/** Näher herangezoomt biegt sich nichts stärker als bei dieser sichtbaren Breite. */
const FLATTEST_VIEW_M = 90;
/** Stützstellen je sichtbarer Breite, zwischen denen die Größe gemittelt wird. */
const SAMPLES_PER_VIEW = 64;

/**
 * Wie weit die Strecke an der Stelle `toM` in die Tiefe ausschert, gemessen an der
 * Geraden, die sie bei `fromM` berührt. Linkskurven biegen nach hinten.
 */
export function curveDepthM(curves: Curve[], fromM: number, toM: number): number {
  const lowM = Math.min(fromM, toM);
  const highM = Math.max(fromM, toM);
  let depthM = 0;
  for (const curve of curves) {
    const startM = Math.max(curve.startM, lowM);
    const endM = Math.min(curve.startM + curve.lengthM, highM);
    if (endM <= startM) continue;
    const curvature = (curve.turn === "left" ? 1 : -1) / curve.radiusM;
    depthM += (curvature * Math.abs((toM - startM) ** 2 - (toM - endM) ** 2)) / 2;
  }
  return depthM;
}

/** Quersteigung an einem Punkt des Verlaufs; an Enden und Wendepunkten läuft das Gleis parallel. */
function crossSlope(path: SideTrack["path"], i: number): number {
  const [a, b, c] = [path[i - 1], path[i]!, path[i + 1]];
  if (!a || !c) return 0;
  const before = (b.depthM - a.depthM) / (b.positionM - a.positionM);
  const after = (c.depthM - b.depthM) / (c.positionM - b.positionM);
  // Dieses Mittel verhindert, dass der Bogen über die Punkte hinausschwingt.
  return before * after > 0 ? (2 * before * after) / (before + after) : 0;
}

/**
 * Tiefe eines Gleises an einer Stelle: ein Bogen ohne Knick durch alle Punkte. Vor dem
 * Anfang und hinter dem Ende geht es gerade weiter.
 */
export function sideDepthM({ path }: Pick<SideTrack, "path">, positionM: number): number {
  if (positionM <= path[0]!.positionM) return path[0]!.depthM;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    if (positionM > b.positionM) continue;
    const lengthM = b.positionM - a.positionM;
    const t = (positionM - a.positionM) / lengthM;
    const rest = 1 - t;
    return (
      a.depthM +
      (b.depthM - a.depthM) * t * t * (3 - 2 * t) +
      lengthM * t * rest * (crossSlope(path, i - 1) * rest - crossSlope(path, i) * t)
    );
  }
  return path[path.length - 1]!.depthM;
}

export const sideSpan = ({ path }: Pick<SideTrack, "path">): Span => ({
  fromM: path[0]!.positionM,
  toM: path[path.length - 1]!.positionM,
});

/** Wie `sideSpan`, aber ein Gleis bis zum Streckenende läuft darüber hinaus weiter. */
export function openSideSpan(track: TrackEnds, side: SideTrack): Span {
  const { fromM, toM } = sideSpan(side);
  return {
    fromM: fromM <= track.startM ? -Infinity : fromM,
    toM: toM >= track.endM ? Infinity : toM,
  };
}

type TrackEnds = Pick<TrackFile, "startM" | "endM">;

/** So weit vorn liegt ein Gleis auch ganz herausgezoomt unterhalb des Bildes. */
export const LEAVES_FRONT_M = -110;

/** Gleisenden mitten im Bild: Dort ist weder eine Weiche noch verlässt das Gleis die Szene. */
export function deadEnds(track: Pick<TrackFile, "startM" | "endM" | "groundDepthM" | "sideTracks">) {
  return track.sideTracks.flatMap((side) =>
    ([-1, 1] as const).flatMap((facing) => {
      const { positionM, depthM } = side.path[facing === 1 ? side.path.length - 1 : 0]!;
      const others = track.sideTracks.filter((s) => {
        const { fromM, toM } = sideSpan(s);
        return s !== side && positionM >= fromM && positionM <= toM;
      });
      const joins = [0, ...others.map((s) => sideDepthM(s, positionM))];
      const goesOn =
        positionM <= track.startM ||
        positionM >= track.endM ||
        depthM > track.groundDepthM ||
        depthM <= LEAVES_FRONT_M ||
        joins.some((d) => Math.abs(d - depthM) < 0.5);
      return goesOn ? [] : [{ side, positionM, facing }];
    }),
  );
}

/** Kennung des befahrenen Gleises in einem Fahrweg. */
export const MAIN_TRACK = "haupt";

/**
 * Tiefe entlang eines Fahrwegs über mehrere Gleise. Liegen an einer Stelle zwei davon,
 * gilt das kürzere: Das ist der Abzweig, das längere das durchgehende Gleis.
 */
export function routeDepth(sides: SideTrack[], route: string[], direction: 1 | -1): DepthAt {
  const used = (direction === 1 ? route : [...route].reverse()).map((id) => {
    if (id === MAIN_TRACK) return null;
    const side = sides.find((s) => s.id === id);
    if (!side) throw new Error(`Fahrweg nennt unbekanntes Gleis "${id}"`);
    return { side, ...sideSpan(side) };
  });
  const byLength = used
    .filter((u) => u !== null)
    .sort((a, b) => a.toM - a.fromM - (b.toM - b.fromM));
  const first = used[0];
  const last = used[used.length - 1];
  return (positionM) => {
    const here = byLength.find((u) => positionM >= u.fromM && positionM <= u.toM);
    if (here) return sideDepthM(here.side, positionM);
    if (first && positionM < first.fromM) return sideDepthM(first.side, positionM);
    if (last && positionM > last.toM) return sideDepthM(last.side, positionM);
    return 0;
  };
}

/** Größe in der Kurve: hinten höchstens auf 45 % verkleinert, vorn höchstens um ein Drittel vergrößert. */
function bendFactor(bend: number): number {
  return 1 / (1 + (bend >= 0 ? 1.2 * Math.tanh(bend / 1.2) : -0.25 * Math.tanh(-bend / 0.25)));
}

/** Vergrößerung für Dinge in einer festen Tiefe: davor größer, dahinter kleiner. */
export function layerFactor(viewWidthM: number, depthM: number): number {
  const cameraM = CAMERA_PER_VIEW * viewWidthM;
  return Math.min(cameraM / Math.max(cameraM + depthM, 1), 3);
}

/** Ab dieser sichtbaren Breite steht die Kamera vor einem Ding, das vor dem Gleis steht. */
export function passViewM(depthM: number): number {
  return depthM < 0 ? 34 - depthM : 0;
}

export interface ViewSetup {
  screenW: number;
  /** Bildschirmhöhe des eigenen Gleises in Bildmitte. */
  railY: number;
  /** Abstand zwischen Gleis und Horizont in Bildpunkten. */
  dropPx: number;
  /** Bildpunkte je Meter am eigenen Gleis. */
  scale: number;
  viewWidthM: number;
  centreM: number;
  curves: Curve[];
  grades: TrackFile["grades"];
}

export interface Point {
  x: number;
  y: number;
  /** Bildpunkte je Meter an dieser Stelle. */
  size: number;
}

export type Project = (
  positionM: number,
  depthM: number,
  heightM: number,
  /** Zusätzliche Vergrößerung, wenn die Kamera an etwas vorbeifährt. */
  boost?: number,
) => Point;

interface Sample {
  /** Größe gegenüber der Bildmitte. */
  factor: number;
  /** Abstand zur Bildmitte in Metern, mit den verkleinerten Stücken zusammengezählt. */
  alongM: number;
}

/**
 * Die Gleise bleiben auch in Kurven waagerechte Linien. In Linkskurven wird zum
 * Bildrand hin alles kleiner, in Rechtskurven größer, ab 90 m Sicht bei jedem Zoom
 * gleich stark. Näher heran bleibt der einzelne Wagen so flach wie bei 90 m. Längen schrumpfen genauso wie Höhen, damit nichts gestaucht aussieht.
 */
export function createProjection(view: ViewSetup) {
  const { centreM, viewWidthM } = view;
  const halfViewM = viewWidthM / 2;
  const stepM = viewWidthM / SAMPLES_PER_VIEW;
  const bendPerM = CURVE_STRENGTH / (Math.max(viewWidthM, FLATTEST_VIEW_M) / 2) ** 2;
  const centreElevationM = elevationAtM(view.grades, centreM);

  /** Größen und Abstände von der Bildmitte nach einer Seite (1 = vorwärts, -1 = rückwärts). */
  const side = (direction: number): Sample[] => {
    const samples: Sample[] = [{ factor: 1, alongM: 0 }];
    // Das Doppelte der halben Breite reicht auch für Dinge weit hinter dem Gleis.
    while (samples[samples.length - 1]!.alongM < halfViewM * 2) {
      const last = samples[samples.length - 1]!;
      const depthM = curveDepthM(view.curves, centreM, centreM + direction * samples.length * stepM);
      const factor = bendFactor(depthM * bendPerM);
      samples.push({ factor, alongM: last.alongM + ((last.factor + factor) / 2) * stepM });
    }
    return samples;
  };
  const ahead = side(1);
  const back = side(-1);

  const at = (positionM: number): Sample => {
    const samples = positionM >= centreM ? ahead : back;
    const place = Math.abs(positionM - centreM) / stepM;
    // Außerhalb der Stützstellen geht es mit der letzten Größe weiter.
    const i = Math.min(Math.floor(place), samples.length - 2);
    const a = samples[i]!;
    const b = samples[i + 1]!;
    const rest = place - i;
    const factor = a.factor + (b.factor - a.factor) * Math.min(rest, 1);
    const alongM = a.alongM + (b.alongM - a.alongM) * rest;
    return { factor, alongM: positionM >= centreM ? alongM : -alongM };
  };

  const project: Project = (positionM, depthM, heightM, boost = 1) => {
    const layer = layerFactor(viewWidthM, depthM) * boost;
    const { factor, alongM } = at(positionM);
    const size = view.scale * layer * factor;
    const riseM = elevationAtM(view.grades, positionM) - centreElevationM;
    return {
      x: view.screenW / 2 + alongM * view.scale * layer,
      y: view.railY + view.dropPx * (layer - 1) - riseM * view.scale * layer - heightM * size,
      size,
    };
  };

  /** Wie weit man in einer Tiefe nach hinten und vorn sieht. */
  const visibleSpan = (depthM: number, boost = 1) => {
    const neededM = halfViewM / (layerFactor(viewWidthM, depthM) * boost);
    const reachM = (samples: Sample[]) => {
      const i = samples.findIndex((s) => s.alongM >= neededM);
      return (i < 0 ? samples.length - 1 : i) * stepM;
    };
    return { fromM: centreM - reachM(back), toM: centreM + reachM(ahead) };
  };

  return { project, visibleSpan };
}
