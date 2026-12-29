/** Aktualisiert die Debug-Anzeige zweimal pro Sekunde mit gemittelten FPS. */
export function createDebugOverlay(element: HTMLElement) {
  let frames = 0;
  let elapsedS = 0;
  let slowestS = 0;

  return {
    update(frameS: number, lines: () => string[]) {
      frames++;
      elapsedS += frameS;
      slowestS = Math.max(slowestS, frameS);
      if (elapsedS < 0.5) return;
      const fps = `FPS: ${Math.round(frames / elapsedS)} (langsamstes Bild ${Math.round(slowestS * 1000)} ms)`;
      element.textContent = [fps, ...lines()].join("\n");
      frames = 0;
      elapsedS = 0;
      slowestS = 0;
    },
  };
}
