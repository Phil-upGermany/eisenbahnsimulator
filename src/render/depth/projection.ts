/**
 * Darstellung mit Tiefe als reine Rechnung. Die Tiefe in Metern ist positiv hinter
 * dem eigenen Gleis (weiter weg) und negativ davor (näher am Betrachter).
 */
import type { TrackFile } from "../../data/schema";
import { elevationAtM } from "../../sim/track";

export type Curve = TrackFile["curves"][number];

/** Gedachter Abstand der Kamera zum eigenen Gleis je Meter sichtbarer Breite. */
const CAMERA_PER_VIEW = 1.1;
/** Wie stark Kurven gegenüber der Wirklichkeit übertrieben werden. */
export const CURVE_STRENGTHS: Record<string, number> = { "": 8, aus: 0, schwach: 4, stark: 14 };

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

/** Begrenzt die Biegung weich, damit sich die Strecke weit draußen nicht überschlägt. */
function softBend(bend: number): number {
  return bend >= 0 ? 0.7 * Math.tanh(bend / 0.7) : -0.35 * Math.tanh(-bend / 0.35);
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
  curveStrength: number;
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

export function createProjection(view: ViewSetup): Project {
  const cameraM = CAMERA_PER_VIEW * view.viewWidthM;
  const centreElevationM = elevationAtM(view.grades, view.centreM);
  return (positionM, depthM, heightM, boost = 1) => {
    const layer = layerFactor(view.viewWidthM, depthM) * boost;
    const bendM = curveDepthM(view.curves, view.centreM, positionM) * view.curveStrength;
    const factor = layer / (1 + softBend(bendM / cameraM));
    const size = view.scale * factor;
    const riseM = elevationAtM(view.grades, positionM) - centreElevationM + heightM;
    return {
      // Waagerecht zählt nur die Ebene: So kann sich die Strecke nie selbst überholen.
      x: view.screenW / 2 + (positionM - view.centreM) * view.scale * layer,
      y: view.railY + view.dropPx * (factor - 1) - riseM * size,
      size,
    };
  };
}
