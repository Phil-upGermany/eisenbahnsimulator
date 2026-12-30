/** 60-FPS-Messung als reine Rechnung: Bilddauern sammeln und auswerten. */

/** Die erste Zeit nach dem Schließen des Menüs zählt nicht mit. */
export const WARMUP_S = 1;
export const MEASURE_S = 20;
/** Ein Bild, das länger dauert, hat bei 60 FPS sichtbar gehakt. */
const SLOW_S = 0.02;
const MIN_FPS = 58;
const MAX_SLOW_SHARE = 0.01;

export interface FpsResult {
  averageFps: number;
  /** Anteil der Bilder über 20 ms, 0 bis 1. */
  slowShare: number;
  slowestMs: number;
  passed: boolean;
}

export function createFpsTest() {
  let warmupS = 0;
  let totalS = 0;
  let frames = 0;
  let slow = 0;
  let slowestS = 0;

  return {
    get remainingS() {
      return Math.max(MEASURE_S - totalS, 0);
    },
    /** Liefert nach `MEASURE_S` Sekunden das Ergebnis, vorher null. */
    add(frameS: number): FpsResult | null {
      if (warmupS < WARMUP_S) {
        warmupS += frameS;
        return null;
      }
      totalS += frameS;
      frames++;
      if (frameS > SLOW_S) slow++;
      slowestS = Math.max(slowestS, frameS);
      if (totalS < MEASURE_S) return null;
      const averageFps = frames / totalS;
      const slowShare = slow / frames;
      return {
        averageFps,
        slowShare,
        slowestMs: slowestS * 1000,
        passed: averageFps >= MIN_FPS && slowShare <= MAX_SLOW_SHARE,
      };
    },
  };
}

export function describeResult(result: FpsResult): string {
  const percent = (result.slowShare * 100).toFixed(1).replace(".", ",");
  return [
    result.passed ? "60 FPS erreicht." : "60 FPS nicht erreicht.",
    `Durchschnitt ${Math.round(result.averageFps)} FPS, ${percent} % der Bilder über 20 ms,`,
    `langsamstes Bild ${Math.round(result.slowestMs)} ms.`,
  ].join(" ");
}
