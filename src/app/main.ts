import { loadCabs, loadTracks, loadTrains, loadWagons } from "../data/load";
import { buildCab, buildTrain, vehicleLooks } from "../data/toTrain";
import type { Command } from "../input/commands";
import { setupGamepad } from "../input/gamepad";
import { setupKeyboard } from "../input/keyboard";
import { createCamera } from "../render/camera";
import { activeRenderer, createRenderer } from "../render/createRenderer";
import { createScene } from "../render/scene";
import { itemsAhead, speedLimitAt } from "../sim/ahead";
import { maxBrakeForceN } from "../sim/brakes";
import { STANDSTILL_MPS } from "../sim/cab";
import { createCabView } from "../ui/cabView";
import { createDebugOverlay } from "../ui/debugOverlay";
import { setupMenu, setupToggle } from "../ui/menu";
import { setupFullscreenButton, setupRendererButton } from "../ui/screenButtons";
import { createTrackStrip, stripRangeM } from "../ui/trackStrip";
import { setupSelect } from "../ui/trainSelect";
import { setupZoom } from "../ui/zoomButtons";
import { readChoice, WAGON_COUNTS } from "./choice";
import { createSimulation } from "./simulation";
import "./style.css";

const ZOOM_STEP = 1.2;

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
  const cabFile = loadCabs().find((c) => c.id === choice.unit.cab);
  if (!cabFile) throw new Error(`Führerstand "${choice.unit.cab}" fehlt in content/cabs/`);

  const app = await createRenderer(params.get("renderer") === "webgl" ? "webgl" : "webgpu");
  element("spiel").appendChild(app.canvas);
  const scene = createScene(track, vehicleLooks(choice.unit, order));
  app.stage.addChild(scene.view);

  const simulation = createSimulation(train, track, buildCab(cabFile));
  const camera = createCamera();
  const overlay = createDebugOverlay(element("debug"));
  const renderer = activeRenderer(app);
  const menu = setupMenu(element("menue"), element("menue-auf"), element("menue-zu"));

  const send = (command: Command) => {
    if (command.type === "menu") menu.toggle();
    else if (menu.isOpen) menu.handle(command);
    else if (command.type === "zoomIn") camera.zoomBy(1 / ZOOM_STEP);
    else if (command.type === "zoomOut") camera.zoomBy(ZOOM_STEP);
    else if (command.type === "zoomAuto") camera.useAuto();
    else {
      const before = simulation.cab.direction;
      simulation.command(command);
      const wantsDirection = command.type === "direction" || command.type === "directionStep";
      if (wantsDirection && simulation.cab.direction === before) explainDirection();
    }
  };
  let hintTimer = 0;
  const explainDirection = () => {
    const moving = Math.abs(simulation.state.speedMps) > STANDSTILL_MPS;
    if (!moving && simulation.cab.drive === 0) return;
    const hint = element("hinweis");
    hint.textContent = moving
      ? "Richtung wechseln geht nur im Stand"
      : "Erst den Fahrschalter auf 0 stellen";
    hint.hidden = false;
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => (hint.hidden = true), 2500);
  };
  const keyboard = setupKeyboard(send, () => menu.isOpen);
  const gamepad = setupGamepad(send);

  const { traction, supply } = train;
  const panel = element("pult");
  const cabView = createCabView(
    panel,
    cabFile,
    {
      maxSpeedKmh: choice.unit.maxSpeedKmh.value,
      trainMaxKmh: traction.maxSpeedMps * 3.6,
      maxForceN: traction.startingForceN,
      maxBrakeForceN: Math.min(
        traction.electricBrakeForceN +
          train.vehicles.reduce((sum, v) => sum + v.pneumaticBrakeForceN, 0),
        maxBrakeForceN(train),
      ),
      maxPowerW: traction.maxPowerW / supply.efficiency + supply.auxiliaryPowerW,
      maxCurrentA:
        (traction.maxPowerW / supply.efficiency + supply.auxiliaryPowerW) / supply.voltageV,
    },
    send,
  );
  const stripRoot = element("leiste");
  const strip = createTrackStrip(stripRoot);

  setupZoom(element("zoom"), element("spiel"), send);
  setupFullscreenButton(element<HTMLButtonElement>("vollbild"));
  setupRendererButton(element<HTMLButtonElement>("renderer"), renderer);
  setupToggle(element<HTMLInputElement>("zeige-leiste"), "leiste", stripRoot);
  setupToggle(element<HTMLInputElement>("zeige-debug"), "fps", element("debug"));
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

  let rangeM = stripRangeM(0);
  app.ticker.add((ticker) => {
    const frameS = ticker.elapsedMS / 1000;
    keyboard.update(frameS);
    gamepad.update(frameS);
    // Im Menü steht die Fahrt still.
    const frontM = simulation.advance(menu.isOpen ? 0 : frameS);
    const state = simulation.state;
    const cab = simulation.cab;
    const viewWidthM = camera.update(state.speedMps, frameS);
    scene.update(app.screen.width, app.screen.height - panel.offsetHeight, frontM, viewWidthM);

    const limitKmh = speedLimitAt(track.speedLimits, frontM);
    cabView.update(cab, {
      speedKmh: Math.abs(state.speedMps) * 3.6,
      limitKmh,
      afbTargetKmh: cab.afbOn ? cab.afbTargetKmh : null,
      tractiveForceN: state.tractiveForceN,
      // Im Stand hält die Bremse, ohne dass eine Kraft fließt; angezeigt wird die angelegte.
      brakeForceN: state.brakeForceN,
      electricPowerW: state.electricPowerW,
      currentA: state.currentA,
    });

    if (!stripRoot.hidden) {
      const direction = cab.direction === -1 ? -1 : 1;
      // Die Reichweite folgt dem Tempo weich, damit die Marken nicht springen.
      const wantedM = stripRangeM(Math.abs(state.speedMps) * 3.6);
      rangeM += (wantedM - rangeM) * (1 - Math.exp(-frameS));
      const items = itemsAhead(track, frontM, direction, rangeM);
      let farStation = null;
      if (!items.some((i) => i.kind === "station")) {
        const next = itemsAhead(track, frontM, direction, Infinity).find((i) => i.kind === "station");
        if (next) farStation = { name: next.label, distanceM: next.distanceM };
      }
      strip.update({ items, rangeM, limitKmh, farStation });
    }

    overlay.update(frameS, () => [
      `${renderer === "webgpu" ? "WebGPU" : "WebGL"} · ${Math.round(massT)} t · Sicht ${Math.round(viewWidthM)} m ${camera.isAuto ? "(auto)" : "(manuell)"}`,
    ]);
  });
}

start().catch((error: unknown) => {
  element("debug").textContent = `Start fehlgeschlagen: ${String(error)}`;
});
