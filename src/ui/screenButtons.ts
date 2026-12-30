/** Knopf für Vollbild; auf dem Handy wird dabei das Querformat festgehalten. */
export function setupFullscreenButton(button: HTMLButtonElement) {
  button.addEventListener("click", async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    await document.documentElement.requestFullscreen();
    // Am PC nicht möglich und in den TypeScript-Typen nicht enthalten.
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (direction: "landscape") => Promise<void>;
    };
    await orientation.lock?.("landscape").catch(() => {});
  });
}
