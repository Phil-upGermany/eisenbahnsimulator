import { loadCabs, loadConsists, loadGraphics, loadTracks, loadTrains, loadWagons } from "../data/load";
import { buildCab, buildNpcs, buildTrain, looksOfConsist, vehicleLooks } from "../data/toTrain";
import type { Command } from "../input/commands";
import { setupGamepad } from "../input/gamepad";
import { setupKeyboard } from "../input/keyboard";
import { createCamera } from "../render/camera";
import { activeRenderer, createRenderer } from "../render/createRenderer";
import { createDepthScene, type MovingTrain, type ParkedTrain } from "../render/depth/depthScene";
import { routeDepth } from "../render/depth/projection";
import { createScene, type Scene } from "../render/scene";
import { itemsAhead, signalsAhead, speedLimitAt } from "../sim/ahead";
import { canClimb, maxWagons, steepestPermille } from "../sim/climb";
import { describeHalt, haltAt } from "../sim/stations";
import { maxBrakeForceN } from "../sim/brakes";
import { STANDSTILL_MPS } from "../sim/cab";
import { npcDirection } from "../sim/npc";
import { createCabView } from "../ui/cabView";
import { createDebugOverlay } from "../ui/debugOverlay";
import { setupMenu, type Field } from "../ui/menu";
import { setupFullscreenButton } from "../ui/screenButtons";
import { createTrackStrip, stripRangeM } from "../ui/trackStrip";
import { fillSelect } from "../ui/trainSelect";
import { setupZoom } from "../ui/zoomButtons";
import { readChoice, WAGON_COUNTS } from "./choice";
import { createFpsTest, describeResult } from "./fpsTest";
import { createSimulation } from "./simulation";
import { loadSettings, saveSettings } from "../storage/db";
import { effectiveParams } from "../storage/settings";
import "./style.css";

const ZOOM_STEP = 1.2;
/** So viel zeigt die Kamera, während man auf einen kreuzenden Zug wartet. */
const WATCH_VIEW_M = 170;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Element #${id} fehlt in index.html`);
  return found as T;
}

async function start() {
  const params = effectiveParams(await loadSettings(), new URLSearchParams(location.search));
  const units = loadTrains();
  const wagonFiles = loadWagons();
  const choice = readChoice(params, units, wagonFiles);
  const tracks = loadTracks();
  const track = tracks.find((t) => t.id === params.get("strecke")) ?? tracks[0]!;
  /** Kurven, Nebengleise oder Dinge vor dem Gleis brauchen die Darstellung mit Tiefe. */
  const hasDepth = (t: typeof track) =>
    t.curves.length > 0 || t.sideTracks.length > 0 || t.scenery.length > 0;
  const order = { wagon: choice.wagon, count: choice.count, loaded: choice.loaded };
  const train = buildTrain(choice.unit, order);
  const massT = train.vehicles.reduce((sum, v) => sum + v.massKg, 0) / 1000;
  const cabFile = loadCabs().find((c) => c.id === choice.unit.cab);
  if (!cabFile) throw new Error(`Führerstand "${choice.unit.cab}" fehlt in content/cabs/`);

  const wantedRenderer = params.get("renderer") === "webgl" ? "webgl" : "webgpu";
  const app = await createRenderer(wantedRenderer);
  element("spiel").appendChild(app.canvas);
  const looks = vehicleLooks(choice.unit, order);
  const consists = loadConsists();
  const looksOf = (id: string) => looksOfConsist(id, consists, units, wagonFiles);
  const npcs = buildNpcs(track, looksOf);
  let scene: Scene;
  if (hasDepth(track)) {
    const parked: ParkedTrain[] = track.sideTracks.flatMap((side) =>
      side.parked.map((p) => ({ side, frontM: p.frontM, looks: looksOf(p.consist) })),
    );
    const moving = track.npcTrains.map((t, i): MovingTrain => {
      const direction = npcDirection(npcs[i]!);
      const depthAt = routeDepth(track.sideTracks, t.route, direction);
      const comesInFront = track.sideTracks.some(
        (s) => t.route.includes(s.id) && s.path.some((p) => p.depthM < 0),
      );
      return { looks: looksOf(t.consist), direction, depthAt, comesInFront };
    });
    scene = await createDepthScene(track, looks, parked, moving, loadGraphics());
  } else {
    scene = await createScene(track, looks, loadGraphics());
  }
  app.stage.addChild(scene.view);

  const simulation = createSimulation(train, track, buildCab(cabFile), Math.random, npcs);
  const camera = createCamera();
  const overlay = createDebugOverlay(element("debug"));
  const renderer = activeRenderer(app);

  const trainSelect = element<HTMLSelectElement>("zug");
  const wagonSelect = element<HTMLSelectElement>("wagen");
  const loadSelect = element<HTMLSelectElement>("ladung");
  const rendererSelect = element<HTMLSelectElement>("renderer");
  const trackSelect = element<HTMLSelectElement>("strecke");
  fillSelect(trackSelect, tracks.map((t) => ({ value: t.id, label: t.name })));
  fillSelect(trainSelect, units.map((u) => ({ value: u.id, label: u.name })));
  fillSelect(wagonSelect, WAGON_COUNTS.map((n) => ({ value: String(n), label: `${n} Wagen` })));
  fillSelect(loadSelect, [
    { value: "leer", label: "leer" },
    { value: "beladen", label: "beladen" },
  ]);
  // Wagen hängen nur an einer Lok.
  const lockWagons = () => {
    const unit = units.find((u) => u.id === trainSelect.value);
    wagonSelect.disabled = loadSelect.disabled = unit?.kind !== "locomotive";
  };
  const updateMenu = () => {
    lockWagons();
    const selected = tracks.find((t) => t.id === trackSelect.value) ?? track;
    const text = climbWarning(
      trainSelect.value,
      Number(wagonSelect.value),
      loadSelect.value === "beladen",
      selected,
    );
    const box = element("steigungswarnung");
    box.textContent = text;
    box.hidden = !text;
  };
  for (const select of [trackSelect, trainSelect, wagonSelect, loadSelect]) {
    select.addEventListener("change", updateMenu);
  }

  const toggleField = (id: string, param: string, target: HTMLElement): Field => {
    const value = params.get(param) === "aus" ? "aus" : "";
    target.hidden = value === "aus";
    return {
      param,
      control: element<HTMLInputElement>(id),
      value,
      onApply: (next) => (target.hidden = next === "aus"),
    };
  };
  const menu = setupMenu(
    {
      dialog: element("menue"),
      question: element("rueckfrage"),
      open: element("menue-auf"),
      apply: element("menue-ok"),
      cancel: element("menue-abbrechen"),
      discard: element("verwerfen"),
      keep: element("weiter-bearbeiten"),
    },
    [
      { param: "strecke", control: trackSelect, value: track.id },
      { param: "zug", control: trainSelect, value: choice.unit.id },
      { param: "wagen", control: wagonSelect, value: String(choice.count) },
      { param: "ladung", control: loadSelect, value: choice.loaded ? "beladen" : "leer" },
      // Gespeichert wird der Wunsch, nicht der Rückfall auf WebGL.
      { param: "renderer", control: rendererSelect, value: wantedRenderer },
      toggleField("zeige-leiste", "leiste", element("leiste")),
      toggleField("zeige-debug", "fps", element("debug")),
    ],
    updateMenu,
    saveSettings,
  );
  element("grafik-aktiv").textContent =
    renderer === "webgpu"
      ? "Aktiv ist WebGPU."
      : wantedRenderer === "webgpu"
        ? "Aktiv ist WebGL, weil WebGPU hier nicht verfügbar ist."
        : "Aktiv ist WebGL.";

  // Die 60-FPS-Messung läuft im normalen Fahrbetrieb; das Ergebnis steht danach im Menü.
  let fpsTest: ReturnType<typeof createFpsTest> | null = null;
  let shownRemaining = 0;
  const resultBox = element("messergebnis");
  const showResult = (text: string) => {
    resultBox.textContent = text;
    resultBox.hidden = false;
  };
  element("messen").addEventListener("click", () => {
    if (!menu.closeIfUnchanged()) {
      showResult("Erst die Änderungen übernehmen oder verwerfen.");
      return;
    }
    resultBox.hidden = true;
    fpsTest = createFpsTest();
    shownRemaining = 0;
  });
  const measure = (frameS: number) => {
    if (!fpsTest) return;
    if (menu.isOpen || document.hidden) {
      fpsTest = null;
      showResult("Messung abgebrochen.");
      return;
    }
    const result = fpsTest.add(frameS);
    if (!result) {
      const remaining = Math.ceil(fpsTest.remainingS);
      if (remaining !== shownRemaining) {
        shownRemaining = remaining;
        showMessage(`60-FPS-Messung: noch ${remaining} s`, false, 2);
      }
      return;
    }
    fpsTest = null;
    element("hinweis").hidden = true;
    menu.toggle();
    showResult(
      `${describeResult(result)} (${renderer === "webgpu" ? "WebGPU" : "WebGL"}, ${choice.count} Wagen)`,
    );
    resultBox.scrollIntoView({ block: "nearest" });
  };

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
  const showMessage = (text: string, warning = false, seconds = 4) => {
    const hint = element("hinweis");
    // Eine sichtbare Warnung wird nicht von gewöhnlichen Meldungen verdrängt.
    if (!warning && !hint.hidden && hint.classList.contains("warnung")) return;
    hint.textContent = text;
    hint.classList.toggle("warnung", warning);
    hint.hidden = false;
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => (hint.hidden = true), seconds * 1000);
  };
  const explainDirection = () => {
    const moving = Math.abs(simulation.state.speedMps) > STANDSTILL_MPS;
    if (!moving && simulation.cab.drive === 0) return;
    showMessage(
      moving ? "Richtung wechseln geht nur im Stand" : "Erst den Fahrschalter auf 0 stellen",
    );
  };

  // Steigungswarnung: im Menü zur gewählten Zusammenstellung, beim Start zum Zug.
  const climbWarning = (
    unitId: string,
    count: number,
    loaded: boolean,
    on: typeof track = track,
  ): string => {
    const steepest = steepestPermille(on.grades);
    const unit = units.find((u) => u.id === unitId)!;
    const build = (n: number) => buildTrain(unit, { wagon: choice.wagon, count: n, loaded });
    const wagons = unit.kind === "locomotive" ? count : 0;
    if (canClimb(build(wagons), steepest)) return "";
    const most = unit.kind === "locomotive" ? maxWagons(build, steepest) : 0;
    const advice = most > 0 ? ` Möglich sind etwa ${most} ${loaded ? "beladene" : "leere"} Wagen.` : "";
    return `Dieser Zug schafft die Steigung von ${String(steepest).replace(".", ",")} ‰ nicht.${advice}`;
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

  const warning = climbWarning(choice.unit.id, choice.count, choice.loaded);
  if (warning) showMessage(warning, true, 10);
  const trainLengthM = train.vehicles.reduce((sum, v) => sum + v.lengthM, 0);
  // Am Start steht der Zug schon am Bahnsteig; dort gibt es keine Meldung.
  let reportedHalt: string | null = track.stations[0]!.name;

  let rangeM = stripRangeM(0);
  app.ticker.add((ticker) => {
    const frameS = ticker.elapsedMS / 1000;
    measure(frameS);
    keyboard.update(frameS);
    gamepad.update(frameS);
    // Im Menü steht die Fahrt still.
    const frontM = simulation.advance(menu.isOpen ? 0 : frameS);
    const state = simulation.state;
    const cab = simulation.cab;
    // Wartet man auf einen kreuzenden Zug, zeigt die Kamera die Stelle voraus.
    const watching = simulation.waitingFor !== undefined;
    const viewWidthM = camera.update(state.speedMps, frameS, watching ? WATCH_VIEW_M : 0);
    scene.update(
      app.screen.width,
      app.screen.height - panel.offsetHeight,
      frontM,
      viewWidthM,
      simulation.signals,
      camera.lookTowards(cab.direction, frameS),
      frameS,
      simulation.npcs,
      camera.watchAhead(watching, frameS),
    );

    for (const event of simulation.takeEvents()) {
      const { name, behaviour } = event.signal;
      if (event.type === "passedAtStop") {
        showMessage(`Zwangsbremsung: „${name}“ zeigte Halt. Im Stand die Schnellbremsung lösen.`, true, 8);
      } else if (event.type === "trainAhead") {
        showMessage(`„${name}“ zeigt Halt: ${event.trainName} hat Vorrang`, false, 8);
      } else if (behaviour.type === "departure") {
        showMessage("Signal auf Fahrt – Abfahrt!");
      } else if (Math.abs(state.speedMps) <= STANDSTILL_MPS) {
        showMessage(`„${name}“ zeigt Fahrt`);
      }
    }
    const halt = haltAt(track.stations, state.positionM, trainLengthM);
    if (!halt) reportedHalt = null;
    else if (Math.abs(state.speedMps) <= STANDSTILL_MPS && reportedHalt !== halt.station.name) {
      reportedHalt = halt.station.name;
      showMessage(describeHalt(halt), false, 6);
    }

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
      const signals = direction === 1 ? signalsAhead(track.signals, simulation.signals, frontM) : [];
      // Nach dem Vorsignal bleibt das Hauptsignal immer auf der Leiste.
      const nextSignal = signals[0];
      const shownM =
        nextSignal && nextSignal.aspect !== "unknown"
          ? Math.max(rangeM, nextSignal.distanceM + 100)
          : rangeM;
      const items = [
        ...itemsAhead(track, frontM, direction, shownM),
        ...signals.filter((s) => s.distanceM <= shownM),
      ];
      let farStation = null;
      if (!items.some((i) => i.kind === "station")) {
        const next = itemsAhead(track, frontM, direction, Infinity).find((i) => i.kind === "station");
        if (next) farStation = { name: next.label, distanceM: next.distanceM };
      }
      strip.update({ items, rangeM: shownM, limitKmh, farStation });
    }

    overlay.update(frameS, () => [
      `${renderer === "webgpu" ? "WebGPU" : "WebGL"} · ${Math.round(massT)} t · Sicht ${Math.round(viewWidthM)} m ${camera.isAuto ? "(auto)" : "(manuell)"}`,
    ]);
  });
}

start().catch((error: unknown) => {
  element("debug").textContent = `Start fehlgeschlagen: ${String(error)}`;
});
