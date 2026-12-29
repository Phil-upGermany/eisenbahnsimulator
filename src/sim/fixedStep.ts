/** Fester Zeitschritt der Simulation in Sekunden (50 Schritte pro Sekunde). */
export const STEP_S = 0.02;

/** Längere Pausen (z. B. Tab im Hintergrund) werden auf diesen Wert gekürzt. */
const MAX_FRAME_S = 0.25;

/**
 * Sammelt die vergangene Zeit und ruft `step` in gleich großen Schritten auf.
 * Rückgabe von `advance`: Anteil (0 bis 1) des angebrochenen Schritts,
 * mit dem die Darstellung zwischen zwei Zuständen interpoliert.
 */
export function createFixedStepper(step: (dtS: number) => void) {
  let restS = 0;
  return {
    advance(frameS: number): number {
      restS += Math.min(Math.max(frameS, 0), MAX_FRAME_S);
      // Kleine Toleranz gegen Rundungsfehler beim Addieren von Kommazahlen.
      while (restS >= STEP_S - 1e-9) {
        step(STEP_S);
        restS -= STEP_S;
      }
      return Math.max(restS, 0) / STEP_S;
    },
  };
}
