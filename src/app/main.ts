import {
  loadCabs,
  loadConsists,
  loadGraphics,
  loadNetworks,
  loadTracks,
  loadTrains,
  loadWagons,
} from "../data/load";
import { buildNetwork, gradesBetween, networkStations } from "../data/route";
import { buildCab, buildTrain, looksOfConsist, vehicleLooks } from "../data/toTrain";
import type { Command } from "../input/commands";
import { setupGamepad } from "../input/gamepad";
import { setupKeyboard } from "../input/keyboard";
import { createCamera } from "../render/camera";
import { activeRenderer, createRenderer } from "../render/createRenderer";
import { createDepthScene, createSceneKit } from "../render/depth/depthScene";
import { itemsAhead, signalsAhead, speedLimitAt } from "../sim/ahead";
import { canClimb, maxWagons, steepestPermille } from "../sim/climb";
import { describeHalt, haltAt } from "../sim/stations";
import { maxBrakeForceN } from "../sim/brakes";
import { STANDSTILL_MPS } from "../sim/cab";
import type { GradeSection } from "../sim/types";
import { createCabView } from "../ui/cabView";
import { createDebugOverlay } from "../ui/debugOverlay";
import { createGuide } from "../ui/guide";
import { createMapView } from "../ui/mapView";
import { setupMenu, type Field } from "../ui/menu";
import { setupFullscreenButton } from "../ui/screenButtons";
import { createTrackStrip, formatDistance, stripRangeM } from "../ui/trackStrip";
import { fillSelect } from "../ui/trainSelect";
import { setupZoom } from "../ui/zoomButtons";
import { readChoice, WAGON_COUNTS } from "./choice";
import { createFpsTest, describeResult } from "./fpsTest";
import { createNetworkJourney, lengthOf, trackLeg } from "./journey";
import { createSimulation } from "./simulation";
import { loadSettings, saveSettings } from "../storage/db";
import { effectiveParams } from "../storage/settings";
import "./style.css";

const ZOOM_STEP = 1.2;
/** So viel zeigt die Kamera, während man auf einen kreuzenden Zug wartet. */
const WATCH_VIEW_M = 170;
/** Führt über die Talbahn und zeigt gleich, wie die Weiche abzweigt. */
const DEFAULT_TARGET = "Teststadt Nord";
/** So oft wird die offene Karte neu gezeichnet. */
const MAP_EVERY_S = 0.1;
/** So weit hinter dem Haltepunkt gilt das Ziel als verpasst. */
const MISSED_M = 120;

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
  const allTracks = loadTracks();
  const networks = loadNetworks().map((file) => buildNetwork(file, allTracks));
  // Einzeln wählbar ist, was mindestens zwei Bahnhöfe hat; der Rest sind Verbindungen im Netz.
  const tracks = allTracks.filter((t) => t.stations.length > 1);
  const wantedTrack = params.get("strecke");
  const singleTrack = tracks.find((t) => t.id === wantedTrack);
  const network = singleTrack
    ? undefined
    : (networks.find((n) => n.file.id === wantedTrack) ?? networks[0]!);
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
  const kit = await createSceneKit(looks, consists.flatMap((c) => looksOf(c.id)), loadGraphics());
  const trainLengthM = lengthOf(looks);

  const journey = network
    ? createNetworkJourney(
        network,
        looksOf,
        trainLengthM,
        params.get("start") ?? "",
        params.get("ziel") ?? DEFAULT_TARGET,
      )
    : null;
  let leg = journey ? journey.leg : trackLeg(singleTrack!, looksOf);
  let scene = createDepthScene(kit, looks, leg);
  app.stage.addChild(scene.view);
  const simulation = createSimulation(
    train,
    leg.track,
    buildCab(cabFile),
    Math.random,
    leg.npcs,
    journey?.options,
  );
  /** Übernimmt den neuen Fahrweg aus der Reise. */
  const useNewLeg = () => {
    leg = journey!.leg;
    simulation.changeRoute(leg);
    scene.destroy();
    scene = createDepthScene(kit, looks, leg);
    app.stage.addChildAt(scene.view, 0);
  };
  /** Neues Ziel während der Fahrt, aus Karte oder Menü. */
  const chooseTarget = (name: string) => {
    if (!journey) return;
    journey.setTarget(name, simulation.state.positionM);
    useNewLeg();
    targetField.value = name;
    const distanceM = leg.target!.positionM - simulation.state.positionM;
    showMessage(`Neues Ziel: ${name}, ${formatDistance(distanceM)}`);
    warnAboutClimb();
  };
  const camera = createCamera();
  const overlay = createDebugOverlay(element("debug"));
  const renderer = activeRenderer(app);

  const trainSelect = element<HTMLSelectElement>("zug");
  const wagonSelect = element<HTMLSelectElement>("wagen");
  const loadSelect = element<HTMLSelectElement>("ladung");
  const rendererSelect = element<HTMLSelectElement>("renderer");
  const trackSelect = element<HTMLSelectElement>("strecke");
  const startSelect = element<HTMLSelectElement>("start");
  const targetSelect = element<HTMLSelectElement>("ziel");
  fillSelect(trackSelect, [
    ...networks.map(({ file }) => ({ value: file.id, label: file.name })),
    ...tracks.map((t) => ({ value: t.id, label: `Einzeln: ${t.name}` })),
  ]);
  const stationNames = networks.flatMap((n) => networkStations(n).map((s) => s.station.name));
  fillSelect(startSelect, stationNames.map((name) => ({ value: name, label: `Start: ${name}` })));
  fillSelect(targetSelect, stationNames.map((name) => ({ value: name, label: `Ziel: ${name}` })));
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
    const chosen = tracks.find((t) => t.id === trackSelect.value);
    const chosenNetwork = networks.find((n) => n.file.id === trackSelect.value);
    startSelect.disabled = targetSelect.disabled = !chosenNetwork;
    const text = climbWarning(
      trainSelect.value,
      Number(wagonSelect.value),
      loadSelect.value === "beladen",
      chosen?.grades ??
        (chosenNetwork ? gradesBetween(chosenNetwork, startSelect.value, targetSelect.value) : []),
    );
    const box = element("steigungswarnung");
    box.textContent = text;
    box.hidden = !text;
  };
  for (const select of [trackSelect, startSelect, targetSelect, trainSelect, wagonSelect, loadSelect]) {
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
  const targetField: Field = {
    param: "ziel",
    control: targetSelect,
    value: leg.target?.name ?? DEFAULT_TARGET,
    onApply: chooseTarget,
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
      { param: "strecke", control: trackSelect, value: network?.file.id ?? singleTrack!.id },
      { param: "start", control: startSelect, value: journey?.startName ?? stationNames[0]! },
      targetField,
      { param: "zug", control: trainSelect, value: choice.unit.id },
      { param: "wagen", control: wagonSelect, value: String(choice.count) },
      { param: "ladung", control: loadSelect, value: choice.loaded ? "beladen" : "leer" },
      // Gespeichert wird der Wunsch, nicht der Rückfall auf WebGL.
      { param: "renderer", control: rendererSelect, value: wantedRenderer },
      toggleField("zeige-leiste", "leiste", element("leiste")),
      toggleField("zeige-wegweiser", "wegweiser", element("wegweiser")),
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
    else if (command.type === "map") mapView?.toggle();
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
    grades: GradeSection[],
  ): string => {
    const steepest = steepestPermille(grades);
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
  const guideRoot = element("wegweiser");
  const guide = createGuide(guideRoot);
  const mapView = journey
    ? createMapView(
        element("karte"),
        journey.network.file.sections,
        journey.stations.map(({ station, section }) => ({
          name: station.name,
          sectionId: section.id,
          positionM: station.positionM,
        })),
        (name) => {
          mapView?.close();
          chooseTarget(name);
        },
      )
    : null;
  const mapButton = element("karte-auf");
  mapButton.hidden = !journey;
  mapButton.addEventListener("click", () => send({ type: "map" }));

  setupZoom(element("zoom"), element("spiel"), send);
  setupFullscreenButton(element<HTMLButtonElement>("vollbild"));

  const warnAboutClimb = () => {
    const all = leg.track.grades;
    // Nur, was bis zum Ziel noch vor dem Zug liegt.
    const grades = all.filter(
      (g, i) =>
        (all[i + 1]?.startM ?? Infinity) > simulation.state.positionM &&
        (!leg.target || g.startM < leg.target.positionM),
    );
    const warning = climbWarning(choice.unit.id, choice.count, choice.loaded, grades);
    if (warning) showMessage(warning, true, 10);
  };
  warnAboutClimb();
  // Am Start steht der Zug schon am Bahnsteig; dort gibt es keine Meldung.
  let reportedHalt: string | null = journey?.startName ?? leg.track.stations[0]!.name;

  let rangeM = stripRangeM(0);
  let mapAgeS = 0;
  app.ticker.add((ticker) => {
    const frameS = ticker.elapsedMS / 1000;
    measure(frameS);
    keyboard.update(frameS);
    gamepad.update(frameS);
    // Im Menü steht die Fahrt still.
    const frontM = simulation.advance(menu.isOpen ? 0 : frameS);
    if (journey?.extendIfNeeded(frontM)) useNewLeg();
    const { track } = leg;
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
      journey
        ? [...simulation.npcs, ...journey.ringViews(simulation.ring, frontM)]
        : simulation.npcs,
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
      const atTarget = leg.target?.name === halt.station.name;
      if (atTarget) journey?.arrive();
      showMessage(
        describeHalt(halt) + (atTarget ? ". Ziel erreicht! Neues Ziel auf der Karte wählen" : ""),
        false,
        atTarget ? 10 : 6,
      );
    }

    if (journey && leg.target && frontM > leg.target.positionM + MISSED_M) {
      const { name } = leg.target;
      journey.setTarget(name, frontM);
      useNewLeg();
      showMessage(`${name} verpasst. Der Weg führt jetzt noch einmal herum.`, false, 8);
    }

    const limitKmh = speedLimitAt(track.speedLimits, frontM);
    const signals =
      cab.direction === -1 ? [] : signalsAhead(track.signals, simulation.signals, frontM);
    // Weichen hinter dem Ziel würden nur verwirren.
    const lastM = leg.target?.positionM ?? Infinity;
    const nextTurn = leg.turns.find((t) => t.positionM > frontM && t.positionM < lastM);
    if (!guideRoot.hidden) {
      guide.update({
        target: journey
          ? leg.target && { name: leg.target.name, distanceM: leg.target.positionM - frontM }
          : undefined,
        turn: nextTurn ? { ...nextTurn, distanceM: nextTurn.positionM - frontM } : null,
        signal: signals[0] ?? null,
      });
    }
    mapAgeS += frameS;
    if (journey && mapView?.isOpen && mapAgeS > MAP_EVERY_S) {
      mapAgeS = 0;
      mapView.update(journey.mapState(simulation.ring, simulation.npcs, frontM));
    }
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
      // Nach dem Vorsignal bleibt das Hauptsignal immer auf der Leiste.
      const nextSignal = signals[0];
      const shownM =
        nextSignal && nextSignal.aspect !== "unknown"
          ? Math.max(rangeM, nextSignal.distanceM + 100)
          : rangeM;
      const items = [
        ...itemsAhead(track, frontM, direction, shownM),
        ...signals.filter((s) => s.distanceM <= shownM),
        ...(direction === 1 ? leg.turns : [])
          .map(({ positionM, turn, label }) => ({
            kind: "turn" as const,
            distanceM: positionM - frontM,
            label: `${turn === "left" ? "↰" : turn === "right" ? "↱" : "↑"} ${label}`,
          }))
          .filter((t) => t.distanceM > 0 && t.distanceM <= shownM),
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
