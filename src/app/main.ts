import { activeRenderer, createRenderer } from "../render/createRenderer";
import { createTestScene } from "../render/testScene";
import { createFixedStepper } from "../sim/fixedStep";
import { createDebugOverlay } from "../ui/debugOverlay";
import { setupFullscreenButton, setupRendererButton } from "../ui/screenButtons";
import "./style.css";

/** Dauer, in der die Testmarke einmal über den Bildschirm läuft. */
const MARKER_LAP_S = 6;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Element #${id} fehlt in index.html`);
  return found as T;
}

async function start() {
  const wanted = new URLSearchParams(location.search).get("renderer");
  const app = await createRenderer(wanted === "webgl" ? "webgl" : "webgpu");
  element("spiel").appendChild(app.canvas);

  const scene = createTestScene();
  app.stage.addChild(scene.view);

  const overlay = createDebugOverlay(element("debug"));
  const renderer = activeRenderer(app);
  setupFullscreenButton(element<HTMLButtonElement>("vollbild"));
  setupRendererButton(element<HTMLButtonElement>("renderer"), renderer);

  // Position der Marke als Zahl, die mit jeder Runde um 1 wächst.
  let previous = 0;
  let current = 0;
  const stepper = createFixedStepper((dtS) => {
    previous = current;
    current += dtS / MARKER_LAP_S;
  });

  app.ticker.add((ticker) => {
    const alpha = stepper.advance(ticker.elapsedMS / 1000);
    const position = (previous + (current - previous) * alpha) % 1;
    const { width, height } = app.screen;
    scene.update(width, height, position);
    overlay.show({ renderer, fps: ticker.FPS, widthPx: width, heightPx: height });
  });
}

start().catch((error: unknown) => {
  element("debug").textContent = `Start fehlgeschlagen: ${String(error)}`;
});
