/** Kamera als reine Rechnung; der Zoom ist die sichtbare Breite in Metern. */

export const MIN_VIEW_M = 30;
export const MAX_VIEW_M = 700;
const AUTO_MAX_M = 240;
/** Wie schnell der Zoom dem Ziel folgt (größer = schneller). */
const SMOOTHING_PER_S = 2;

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

/** Je schneller der Zug, desto weiter herausgezoomt. */
export function autoViewWidthM(speedMps: number): number {
  return clamp(55 + Math.abs(speedMps) * 4, 55, AUTO_MAX_M);
}

export function createCamera() {
  let widthM = autoViewWidthM(0);
  let manualM: number | null = null;

  return {
    get isAuto() {
      return manualM === null;
    },
    /** factor < 1 zoomt hinein, > 1 hinaus. */
    zoomBy(factor: number) {
      manualM = clamp((manualM ?? widthM) * factor, MIN_VIEW_M, MAX_VIEW_M);
    },
    useAuto() {
      manualM = null;
    },
    update(speedMps: number, dtS: number): number {
      const target = manualM ?? autoViewWidthM(speedMps);
      widthM += (target - widthM) * (1 - Math.exp(-dtS * SMOOTHING_PER_S));
      return widthM;
    },
  };
}

/** Kameramitte: Zugspitze im rechten Bildteil, kurze Züge ganz mittig. */
export function cameraCentreM(frontM: number, trainLengthM: number, viewWidthM: number): number {
  return frontM - Math.min(trainLengthM / 2, viewWidthM * 0.25);
}
