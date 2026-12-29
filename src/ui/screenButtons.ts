import type { RendererName } from "../render/createRenderer";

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

/** Lädt die Seite mit dem jeweils anderen Renderer neu (nur zum Testen). */
export function setupRendererButton(button: HTMLButtonElement, current: RendererName) {
  const other: RendererName = current === "webgpu" ? "webgl" : "webgpu";
  button.textContent = other === "webgl" ? "Mit WebGL testen" : "Mit WebGPU testen";
  button.addEventListener("click", () => {
    const url = new URL(location.href);
    url.searchParams.set("renderer", other);
    location.href = url.href;
  });
}
