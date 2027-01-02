/**
 * Darstellung mit Tiefe als reine Rechnung. Die Tiefe in Metern ist positiv hinter
 * dem eigenen Gleis (weiter weg) und negativ davor (näher am Betrachter).
 */
import type { TrackFile } from "../../data/schema";
import { createElevation } from "../../sim/track";

export type Curve = TrackFile["curves"][number];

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
  /** Fahrtrichtung zeigt nach links statt nach rechts. */
  flipped?: boolean;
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
  const facing = view.flipped ? -1 : 1;
  const stepM = viewWidthM / SAMPLES_PER_VIEW;
  const bendPerM = CURVE_STRENGTH / (Math.max(viewWidthM, FLATTEST_VIEW_M) / 2) ** 2;
  const elevation = createElevation(view.grades);
  const centreElevationM = elevation(centreM);
  // Weiter weg liegende Bögen sind nicht im Bild (Größe mindestens 45 %).
  const curves = view.curves.filter(
    (c) => c.startM < centreM + 2.5 * viewWidthM && c.startM + c.lengthM > centreM - 2.5 * viewWidthM,
  );

  /** Größen und Abstände von der Bildmitte nach einer Seite (1 = vorwärts, -1 = rückwärts). */
  const side = (direction: number): Sample[] => {
    const samples: Sample[] = [{ factor: 1, alongM: 0 }];
    // Das Doppelte der halben Breite reicht auch für Dinge weit hinter dem Gleis.
    while (samples[samples.length - 1]!.alongM < halfViewM * 2) {
      const last = samples[samples.length - 1]!;
      const depthM = curveDepthM(curves, centreM, centreM + direction * samples.length * stepM);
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
    const riseM = elevation(positionM) - centreElevationM;
    return {
      x: view.screenW / 2 + facing * alongM * view.scale * layer,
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
