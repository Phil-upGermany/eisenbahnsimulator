import { loadTracks, loadTrains, loadWagons } from "../data/load";
import { buildTrain, vehicleLooks } from "../data/toTrain";
import { createCamera } from "../render/camera";
import { activeRenderer, createRenderer } from "../render/createRenderer";
import { createScene } from "../render/scene";
import { createDebugOverlay } from "../ui/debugOverlay";
import { setupDrivePanel } from "../ui/drivePanel";
import { setupFullscreenButton, setupRendererButton } from "../ui/screenButtons";
import { setupSelect } from "../ui/trainSelect";
import { setupZoom } from "../ui/zoomButtons";
import { readChoice, WAGON_COUNTS } from "./choice";
import { createSimulation } from "./simulation";
import "./style.css";

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Element #${id} fehlt in index.html`);
  return found as T;
}

async function start() {
  const params = new URLSearchParams(location.search);
  const units = loadTrains();
  const choice = readChoice(params, units, loadWagons());
  const track = loadTracks()[0]!;
  const order = { wagon: choice.wagon, count: choice.count, loaded: choice.loaded };
  const train = buildTrain(choice.unit, order);
  const massT = train.vehicles.reduce((sum, v) => sum + v.massKg, 0) / 1000;

  const app = await createRenderer(params.get("renderer") === "webgl" ? "webgl" : "webgpu");
  element("spiel").appendChild(app.canvas);
  const scene = createScene(track, vehicleLooks(choice.unit, order));
  app.stage.addChild(scene.view);

  const simulation = createSimulation(train, track);
  const camera = createCamera();
  const overlay = createDebugOverlay(element("debug"));
  const renderer = activeRenderer(app);

  setupDrivePanel(element("fahren"), simulation.controls);
  setupZoom(element("zoom"), element("spiel"), camera);
  setupFullscreenButton(element<HTMLButtonElement>("vollbild"));
  setupRendererButton(element<HTMLButtonElement>("renderer"), renderer);
  setupSelect(
    element<HTMLSelectElement>("zug"),
    "zug",
    units.map((u) => ({ value: u.id, label: u.name })),
    choice.unit.id,
  );
  const wagonSelect = element<HTMLSelectElement>("wagen");
  setupSelect(
    wagonSelect,
    "wagen",
    WAGON_COUNTS.map((n) => ({ value: String(n), label: `${n} Wagen` })),
    String(choice.count),
  );
  const loadSelect = element<HTMLSelectElement>("ladung");
  setupSelect(
    loadSelect,
    "ladung",
    [
      { value: "leer", label: "leer" },
      { value: "beladen", label: "beladen" },
    ],
    choice.loaded ? "beladen" : "leer",
  );
  wagonSelect.disabled = loadSelect.disabled = choice.unit.kind !== "locomotive";

  app.ticker.add((ticker) => {
    const frameS = ticker.elapsedMS / 1000;
    const frontM = simulation.advance(frameS);
    const { speedMps, brakeLevels } = simulation.state;
    const viewWidthM = camera.update(speedMps, frameS);
    scene.update(app.screen.width, app.screen.height, frontM, viewWidthM);
    overlay.update(frameS, () => {
      const brake = brakeLevels.reduce((sum, level) => sum + level, 0) / brakeLevels.length;
      return [
        `Renderer: ${renderer === "webgpu" ? "WebGPU" : "WebGL"}`,
        `Tempo: ${Math.round(speedMps * 3.6)} km/h`,
        `Ort: ${(frontM / 1000).toFixed(2)} km`,
        `Druckluftbremse: ${Math.round(brake * 100)} %`,
        `Zugmasse: ${Math.round(massT)} t`,
        `Sicht: ${Math.round(viewWidthM)} m ${camera.isAuto ? "(auto)" : "(manuell)"}`,
      ];
    });
  });
}

start().catch((error: unknown) => {
  element("debug").textContent = `Start fehlgeschlagen: ${String(error)}`;
});
