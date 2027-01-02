/** Begrenzt die Bildrate, ohne dass der Takt des Bildschirms aus dem Tritt kommt. */

/** So viel zu früh darf ein Bild kommen; der Takt des Bildschirms schwankt etwas. */
const TOLERANCE_MS = 2;

/** `limitFps` 0 = offen. Liefert für jedes mögliche Bild, ob es gezeichnet werden soll. */
export function createFrameLimiter(limitFps = 0) {
  let dueMs = -Infinity;
  return {
    limitFps,
    shouldDraw(nowMs: number): boolean {
      if (this.limitFps <= 0) return true;
      if (nowMs < dueMs - TOLERANCE_MS) return false;
      const intervalMs = 1000 / this.limitFps;
      // Weiterzählen hält den Durchschnitt; nach einer Pause wird nichts nachgeholt.
      dueMs = Math.max(dueMs + intervalMs, nowMs + intervalMs / 2);
      return true;
    },
  };
}
