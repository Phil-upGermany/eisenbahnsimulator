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

/** Bei dieser sichtbaren Breite ist der Hintergrund in Originalgröße gezeichnet. */
const BACKDROP_VIEW_M = 80;

/**
 * Größe einer Hintergrundebene beim Zoomen. `nearness` zwischen 0 (unendlich weit weg,
 * bleibt gleich) und 1 (so nah wie das Gleis, zoomt voll mit).
 */
export function backdropScale(viewWidthM: number, nearness: number): number {
  return (BACKDROP_VIEW_M / viewWidthM) ** nearness;
}

/**
 * Waagerechte Lage einer sich alle `tile` wiederholenden Ebene, die um die Bildmitte
 * skaliert wird. Sie muss mindestens `screenW / scale + tile` breit gezeichnet sein.
 */
export function backdropX(screenW: number, scrollPx: number, scale: number, tile: number): number {
  const half = screenW / 2 / scale;
  const wrapped = (((scrollPx + screenW / 2 - half) % tile) + tile) % tile;
  return screenW / 2 - (half + wrapped) * scale;
}

export function createCamera() {
  let widthM = autoViewWidthM(0);
  let heading = 1;
  let wantedHeading = 1;
  let manualM: number | null = null;
  let ahead = 0;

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
    /** Schaltet den automatischen Zoom aus (die jetzige Sicht bleibt) oder wieder ein. */
    toggleAuto() {
      manualM = manualM === null ? widthM : null;
    },
    /** Blick in Fahrtrichtung: -1 bis 1, schwenkt weich. Richtung 0 behält den Blick bei. */
    lookTowards(direction: -1 | 0 | 1, dtS: number): number {
      if (direction !== 0) wantedHeading = direction;
      heading += (wantedHeading - heading) * (1 - Math.exp(-dtS * SMOOTHING_PER_S));
      return heading;
    },
    /** Schwenkt weich nach vorn, solange `active` gilt (nur im automatischen Zoom). */
    watchAhead(active: boolean, dtS: number): number {
      const wanted = active && manualM === null ? 1 : 0;
      ahead += (wanted - ahead) * (1 - Math.exp(-dtS * SMOOTHING_PER_S));
      return ahead;
    },
    update(speedMps: number, dtS: number, atLeastM = 0): number {
      const target = manualM ?? Math.max(autoViewWidthM(speedMps), atLeastM);
      widthM += (target - widthM) * (1 - Math.exp(-dtS * SMOOTHING_PER_S));
      return widthM;
    },
  };
}

/**
 * Kameramitte: Bei Blick nach vorn (`heading` 1) liegt die Zugspitze im rechten Bildteil,
 * rückwärts (-1) das Zugende im linken. Kurze Züge stehen ganz mittig. `lookAhead`
 * (0 bis 1) schwenkt weit nach vorn, um einen kreuzenden Zug zu zeigen.
 */
export function cameraCentreM(
  frontM: number,
  trainLengthM: number,
  viewWidthM: number,
  heading = 1,
  lookAhead = 0,
): number {
  const half = trainLengthM / 2;
  const usual = frontM - half + heading * (half - Math.min(half, viewWidthM * 0.25));
  return usual + lookAhead * (frontM + viewWidthM * 0.25 - usual);
}
