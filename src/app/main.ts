import { bogieOffsetsM, closeness, countClacks, curveRadiusAt } from "../audio/levels";
import { createRadio } from "../audio/radio";
import { createSound, type SoundFrame } from "../audio/sound";
import { readVolumes, VOLUME_NAMES, volumeParam, type VolumeName } from "../audio/volumes";
import {
  loadCabs,
  loadConsists,
  loadGraphics,
  loadNetworks,
  loadTracks,
  loadTrains,
  loadWagons,
} from "../data/load";
import { mirrorNetwork } from "../data/mirror";
import { searchStations } from "../data/radioStations";
import { switchPositionsM } from "../data/sideTracks";
import { buildNetwork, gradesBetween, networkStations, stationAfter } from "../data/route";
import { buildCab, buildTrain, looksOfConsist, vehicleLooks } from "../data/toTrain";
import type { Command, MenuCommand } from "../input/commands";
import { setupGamepad } from "../input/gamepad";
import { setupKeyboard } from "../input/keyboard";
import { createCamera } from "../render/camera";
import { activeRenderer, createRenderer } from "../render/createRenderer";
import { createDepthScene, createSceneKit } from "../render/depth/depthScene";
import { itemsAhead, signalsAhead, speedLimitAt } from "../sim/ahead";
import { canClimb, maxWagons, steepestPermille } from "../sim/climb";
import { describeHalt, haltAt } from "../sim/stations";
import type { NpcView } from "../sim/npc";
import { maxBrakeForceN } from "../sim/brakes";
import { STANDSTILL_MPS } from "../sim/cab";
import type { TractionFile, WagonFile } from "../data/schema";
import type { GradeSection } from "../sim/types";
import { createCabView } from "../ui/cabView";
import { createDebugOverlay } from "../ui/debugOverlay";
import { createGuide } from "../ui/guide";
import { createMapView } from "../ui/mapView";
import { setupMenu, type Field } from "../ui/menu";
import { createRadioView } from "../ui/radioView";
import { setupFullscreenButton } from "../ui/screenButtons";
import { createTrackStrip, formatDistance, stripRangeM } from "../ui/trackStrip";
import { fillSelect } from "../ui/trainSelect";
import { setupZoom } from "../ui/zoomButtons";
import { readChoice, trainOptions, trainValue, wagonCount } from "./choice";
import { createFpsTest, describeResult } from "./fpsTest";
import { createFrameLimiter } from "./frameLimit";
import { createNetworkJourney, lengthOf } from "./journey";
import { createSimulation } from "./simulation";
import { loadRadio, loadSettings, saveRadio, saveSettings } from "../storage/db";
import { effectiveParams } from "../storage/settings";
import "./style.css";

const ZOOM_STEP = 1.2;
/** So viel zeigt die Kamera, während man auf einen kreuzenden Zug wartet. */
const WATCH_VIEW_M = 170;
/** Führt über die Talbahn und zeigt gleich, wie die Weiche abzweigt. */
const DEFAULT_TARGET = "Teststadt Nord";
/** Werte der Richtungswahl: in Zählrichtung der Streckendateien oder entgegen. */
const DIRECTIONS = { forward: "hin", back: "gegen" };
/** So oft wird die offene Karte neu gezeichnet. */
const MAP_EVERY_S = 0.1;
/** So weit hinter dem Haltepunkt gilt das Ziel als verpasst. */
const MISSED_M = 120;
/** So lange wartet der Hinweis, dass der Ton erst nach einer Bedienung startet. */
const SOUND_HINT_S = 4;
/** Springt der Zug weiter (nach dem Wenden), ist er nicht über Weichen gefahren. */
const JUMP_M = 50;

const isMenuCommand = (command: Command): command is MenuCommand =>
  command.type !== "menu" && command.type.startsWith("menu");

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
  const network = buildNetwork(loadNetworks()[0]!, loadTracks());
  /** Dasselbe Netz in Gegenrichtung, für Auskünfte im Menü. */
  const backNetwork = mirrorNetwork(network);
  const inDirection = (value: string) => (value === DIRECTIONS.back ? backNetwork : network);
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

  let journey = createNetworkJourney(network, looksOf, trainLengthM, {
    station: params.get("start") ?? "",
    target: params.get("ziel") ?? DEFAULT_TARGET,
    back: params.get("richtung") === DIRECTIONS.back,
  });
  let { leg } = journey;
  let scene = createDepthScene(kit, looks, leg);
  app.stage.addChild(scene.view);
  const cabSpec = buildCab(cabFile);
  const beginRide = () =>
    createSimulation(train, leg.track, cabSpec, Math.random, leg.npcs, journey.options);
  let simulation = beginRide();
  const showLeg = () => {
    scene.destroy();
    scene = createDepthScene(kit, looks, leg);
    app.stage.addChildAt(scene.view, 0);
  };
  /** Übernimmt den neuen Fahrweg aus der Reise. */
  const useNewLeg = () => {
    leg = journey.leg;
    simulation.changeRoute(leg);
    showLeg();
  };
  /** Neues Ziel während der Fahrt, aus Karte oder Menü. */
  const chooseTarget = (name: string) => {
    journey.setTarget(name, simulation.state.positionM, isStanding());
    useNewLeg();
    targetField.value = name;
    const distanceM = leg.target!.positionM - simulation.state.positionM;
    showMessage(`Neues Ziel: ${name}, ${formatDistance(distanceM)}`);
    warnAboutClimb();
  };
  const isStanding = () => Math.abs(simulation.state.speedMps) <= STANDSTILL_MPS;
  /** Führerstand wechseln und in die andere Richtung weiterfahren. */
  const turnAround = () => {
    const { positionM } = simulation.state;
    const halt = haltAt(leg.track.stations, positionM, trainLengthM);
    if (!isStanding() || !halt) {
      showMessage("Wenden geht nur im Stand an einem Bahnsteig");
      return;
    }
    if (journey.isTrafficNear(simulation.ring, simulation.npcs, positionM)) {
      showMessage("Neben dir ist gerade ein anderer Zug. Gleich noch einmal versuchen");
      return;
    }
    const { name } = halt.station;
    journey = journey.turned(name, simulation.ring, positionM);
    ({ leg } = journey);
    simulation = beginRide();
    showLeg();
    reportedHalt = name;
    showMessage(`Gewendet: Jetzt geht es Richtung ${stationAfter(journey.network, name)}`, false, 6);
    warnAboutClimb();
  };
  const camera = createCamera();
  const volumes = readVolumes((param) => params.get(param));
  const sound = createSound(choice.unit.sound, volumes);
  const radio = createRadio(await loadRadio(), volumes.radio, {
    onChange: () => radioView.update(),
    save: (chosen) => void saveRadio(chosen),
    say: (text) => showMessage(text),
  });
  const radioView = createRadioView(element("radio"), radio, searchStations);
  radioView.update();
  const overlay = createDebugOverlay(element("debug"));
  const renderer = activeRenderer(app);

  const trainSelect = element<HTMLSelectElement>("zug");
  const wagonSelect = element<HTMLSelectElement>("wagen");
  const loadSelect = element<HTMLSelectElement>("ladung");
  const rendererSelect = element<HTMLSelectElement>("renderer");
  const startSelect = element<HTMLSelectElement>("start");
  const directionSelect = element<HTMLSelectElement>("richtung");
  const targetSelect = element<HTMLSelectElement>("ziel");
  const stations = networkStations(network);
  const stationNames = stations.map((s) => s.station.name);
  fillSelect(startSelect, stationNames.map((name) => ({ value: name, label: `Start: ${name}` })));
  fillSelect(targetSelect, stationNames.map((name) => ({ value: name, label: `Ziel: ${name}` })));
  const trains = trainOptions(units, wagonFiles);
  fillSelect(trainSelect, trains);
  /** Die Richtung heißt nach dem nächsten Bahnhof; die Pfeile zeigen, wohin der Zug im Bild fährt. */
  const nameDirections = () => {
    const { value } = directionSelect;
    const next = (direction: string) => stationAfter(inDirection(direction), startSelect.value);
    fillSelect(directionSelect, [
      { value: DIRECTIONS.forward, label: `→ Richtung ${next(DIRECTIONS.forward)}` },
      { value: DIRECTIONS.back, label: `← Richtung ${next(DIRECTIONS.back)}` },
    ]);
    directionSelect.value = value || DIRECTIONS.forward;
  };
  nameDirections();
  /** Wagenzahl und Ladung passend zur Wagenart; an einen Triebzug kommen keine Wagen. */
  const offerWagons = (count: number, load: string) => {
    const wagon = trains.find((t) => t.value === trainSelect.value)?.wagon;
    wagonSelect.disabled = loadSelect.disabled = !wagon;
    fillSelect(
      wagonSelect,
      (wagon?.counts ?? [0]).map((n) => ({ value: String(n), label: `${n} Wagen` })),
    );
    fillSelect(loadSelect, [
      { value: "leer", label: wagon?.emptyName ?? "leer" },
      { value: "beladen", label: wagon?.loadedName ?? "beladen" },
    ]);
    wagonSelect.value = String(wagon ? wagonCount(wagon, count) : 0);
    loadSelect.value = load;
  };
  trainSelect.value = trainValue(choice, trains);
  offerWagons(choice.count, choice.loaded ? "beladen" : "leer");
  const updateMenu = () => {
    nameDirections();
    offerWagons(Number(wagonSelect.value), loadSelect.value);
    const { unit, wagon } = trains.find((t) => t.value === trainSelect.value)!;
    const text = climbWarning(
      unit,
      wagon,
      Number(wagonSelect.value),
      loadSelect.value === "beladen",
      gradesBetween(inDirection(directionSelect.value), startSelect.value, targetSelect.value),
    );
    const box = element("steigungswarnung");
    box.textContent = text;
    box.hidden = !text;
  };
  for (const select of [startSelect, directionSelect, targetSelect, trainSelect, wagonSelect, loadSelect]) {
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
  const volumeFields = VOLUME_NAMES.map((name) => ({
    name,
    param: volumeParam(name),
    control: element<HTMLInputElement>(volumeParam(name)),
    value: String(volumes[name]),
  }));
  /** Gilt sofort zum Mithören; gespeichert wird erst bei „Übernehmen“. */
  const useVolumes = (valueOf: (field: (typeof volumeFields)[number]) => string) => {
    for (const field of volumeFields) volumes[field.name] = Number(valueOf(field));
    sound.setVolumes({ ...volumes });
    radio.setVolume((volumes.radio * volumes.gesamt) / 100);
  };
  const showVolumes = () => {
    for (const { control } of volumeFields) {
      control.nextElementSibling!.textContent = `${control.value} %`;
    }
  };
  const playSample = (name: VolumeName) => {
    if (name !== "radio") sound.preview(name === "gesamt" ? "horn" : name);
  };
  for (const { name, control } of volumeFields) {
    control.addEventListener("input", () => {
      useVolumes((field) => field.control.value);
      showVolumes();
      playSample(name);
    });
  }
  useVolumes((field) => field.value);

  const rateSelect = element<HTMLSelectElement>("bildrate");
  const rates = [...rateSelect.options].map((o) => o.value);
  /** Höchste Bildrate; 0 = offen. */
  let maxFps = 0;
  const rateField: Field = {
    param: "bildrate",
    control: rateSelect,
    value: rates.find((rate) => rate === params.get("bildrate")) ?? "",
    onApply: (rate) => (maxFps = Number(rate)),
  };
  maxFps = Number(rateField.value);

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
      { param: "start", control: startSelect, value: journey.startName },
      {
        param: "richtung",
        control: directionSelect,
        value: journey.back ? DIRECTIONS.back : DIRECTIONS.forward,
      },
      targetField,
      // Vor Wagenzahl und Ladung, denn die Wagenart bestimmt, was dort zur Wahl steht.
      { param: "zug", control: trainSelect, value: trainValue(choice, trains) },
      { param: "wagen", control: wagonSelect, value: String(choice.count) },
      { param: "ladung", control: loadSelect, value: choice.loaded ? "beladen" : "leer" },
      // Gespeichert wird der Wunsch, nicht der Rückfall auf WebGL.
      { param: "renderer", control: rendererSelect, value: wantedRenderer },
      rateField,
      ...volumeFields,
      toggleField("zeige-leiste", "leiste", element("leiste")),
      toggleField("zeige-wegweiser", "wegweiser", element("wegweiser")),
      toggleField("zeige-debug", "fps", element("debug")),
    ],
    () => {
      updateMenu();
      showVolumes();
    },
    saveSettings,
    () => useVolumes((field) => field.value),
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
    else if (command.type === "horn") sound.setHorn(command.on);
    else if (isMenuCommand(command)) {
      if (menu.isOpen) menu.handle(command);
    } else if (menu.isOpen) return;
    else if (command.type === "map") mapView.toggle();
    else if (command.type === "radioToggle") radio.toggle();
    else if (command.type === "radioStep") radio.step(command.dir);
    else if (command.type === "zoomIn") camera.zoomBy(1 / ZOOM_STEP);
    else if (command.type === "zoomOut") camera.zoomBy(ZOOM_STEP);
    else if (command.type === "zoomAuto") camera.useAuto();
    else if (command.type === "zoomAutoToggle") {
      camera.toggleAuto();
      showMessage(camera.isAuto ? "Auto-Zoom an" : "Auto-Zoom aus", false, 2);
    } else {
      const before = simulation.cab;
      simulation.command(command);
      const { cab } = simulation;
      const wantsDirection = command.type === "direction" || command.type === "directionStep";
      if (wantsDirection && cab.direction === before.direction) explainDirection();
      if (cab.pantographUp !== before.pantographUp) explainPantograph(cab.pantographUp);
      else if (cab.drive > before.drive && cab.drive > 0 && !cab.pantographUp) {
        showMessage("Ohne Strom kein Antrieb: erst den Stromabnehmer heben (P, Kreuz hoch)");
      }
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
  const explainPantograph = (up: boolean) => {
    if (up) {
      const parked = isStanding() && simulation.cab.direction === 0;
      showMessage(
        `Stromabnehmer wird gehoben${parked ? ". Dann Richtung wählen und Zugbremse lösen" : ""}`,
      );
    } else if (isStanding()) {
      showMessage("Zug abgestellt: Stromabnehmer unten, Zugbremse angelegt", false, 6);
    } else showMessage("Stromabnehmer gesenkt: kein Antrieb und keine elektrische Bremse", false, 6);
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
    unit: TractionFile,
    wagon: WagonFile | null,
    count: number,
    loaded: boolean,
    grades: GradeSection[],
  ): string => {
    const steepest = steepestPermille(grades);
    const build = (n: number) =>
      wagon ? buildTrain(unit, { wagon, count: n, loaded }) : buildTrain(unit);
    if (canClimb(build(count), steepest)) return "";
    const most = wagon ? maxWagons(build, steepest) : 0;
    const load = loaded ? wagon?.loadedName : wagon?.emptyName;
    const advice = most > 0 ? ` Möglich sind etwa ${most} Wagen (${load}).` : "";
    return `Dieser Zug schafft die Steigung von ${String(steepest).replace(".", ",")} ‰ nicht.${advice}`;
  };
  const keyboard = setupKeyboard(send, () => menu.isOpen);
  const gamepad = setupGamepad(send, () => menu.isOpen);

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
  const mapView = createMapView(
    element("karte"),
    network.file.sections,
    stations.map(({ station, section }) => ({
      name: station.name,
      sectionId: section.id,
      // Bahnsteigmitte, denn je nach Richtung hält man am einen oder anderen Ende
      positionM: station.positionM - station.platformLengthM / 2,
    })),
    (name) => {
      mapView.close();
      chooseTarget(name);
    },
    turnAround,
  );
  element("karte-auf").addEventListener("click", () => send({ type: "map" }));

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
    const wagon = choice.unit.kind === "locomotive" ? choice.wagon : null;
    const warning = climbWarning(choice.unit, wagon, choice.count, choice.loaded, grades);
    if (warning) showMessage(warning, true, 10);
  };
  warnAboutClimb();
  // Am Start steht der Zug schon am Bahnsteig; dort gibt es keine Meldung.
  let reportedHalt: string | null = journey.startName;

  const bogiesM = bogieOffsetsM(train.vehicles.map((v) => v.lengthM));
  let soundLeg = leg;
  let switchesM = switchPositionsM(leg.track);
  let heardM = simulation.state.positionM;
  let heardBrake = 0;
  let heardTrains: number[] = [];
  let views: NpcView[] = [];
  /** Was seit dem letzten Aufruf zu hören war. */
  const listen = (dtS: number): SoundFrame => {
    const { positionM, speedMps, brakeLevels, tractiveForceN, wheelPowerW } = simulation.state;
    if (soundLeg !== leg) {
      soundLeg = leg;
      switchesM = switchPositionsM(leg.track);
      heardTrains = [];
    }
    const movedM = positionM - heardM;
    // Der vordere Teil des Zuges, denn dort sitzt man.
    const near = brakeLevels.slice(0, 4);
    const brakeLevel = near.reduce((sum, level) => sum + level, 0) / near.length;
    const passing = { closeness: 0, speedMps: 0 };
    views.forEach(({ visible, frontM: at }, i) => {
      const { looks: cars, direction } = leg.moving[i]!;
      const close = visible ? closeness(positionM, { frontM: at, direction, lengthM: lengthOf(cars) }) : 0;
      const before = heardTrains[i];
      if (close <= passing.closeness || before === undefined) return;
      const relativeMps = Math.abs(at - before - movedM) / dtS;
      if (relativeMps < 200) Object.assign(passing, { closeness: close, speedMps: relativeMps });
    });
    heardTrains = views.map((v) => v.frontM);
    const frame: SoundFrame = {
      speedMps: Math.abs(speedMps),
      effort: Math.max(
        tractiveForceN / traction.startingForceN,
        wheelPowerW / traction.maxPowerW,
        -wheelPowerW / traction.electricBrakePowerW,
      ),
      brakeLevel,
      brakeChangePerS: (brakeLevel - heardBrake) / dtS,
      powered: simulation.pantograph >= 1,
      curveRadiusM: curveRadiusAt(leg.track.curves, positionM),
      passing,
      clacks: Math.abs(movedM) < JUMP_M ? countClacks(bogiesM, switchesM, heardM, positionM) : 0,
    };
    heardM = positionM;
    heardBrake = brakeLevel;
    return frame;
  };
  let soundHintS = SOUND_HINT_S;

  let rangeM = stripRangeM(0);
  let mapAgeS = 0;
  app.ticker.add((ticker) => {
    const frameS = ticker.elapsedMS / 1000;
    measure(frameS);
    keyboard.update(frameS);
    gamepad.update(frameS);
    // Im Menü steht die Fahrt still.
    const frontM = simulation.advance(menu.isOpen ? 0 : frameS);
    if (journey.extendIfNeeded(frontM)) useNewLeg();
    const { track } = leg;
    views = [...simulation.npcs, ...journey.ringViews(simulation.ring, frontM)];
    scene.setPantograph(simulation.pantograph);
    sound.update(frameS, menu.isOpen, listen);
    if (soundHintS > 0 && !sound.isRunning && volumes.gesamt > 0) {
      soundHintS -= frameS;
      if (soundHintS <= 0) showMessage("Einmal klicken oder tippen, dann ist der Ton an");
    }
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
      views,
      camera.watchAhead(watching, frameS),
    );

    for (const event of simulation.takeEvents()) {
      const { name, behaviour } = event.signal;
      if (event.type === "passedAtStop") {
        sound.warn();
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
      if (atTarget) journey.arrive();
      showMessage(
        describeHalt(halt) + (atTarget ? ". Ziel erreicht! Neues Ziel auf der Karte wählen" : ""),
        false,
        atTarget ? 10 : 6,
      );
    }

    if (leg.target && frontM > leg.target.positionM + MISSED_M) {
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
        target: leg.target && {
          name: leg.target.name,
          distanceM: leg.target.positionM - frontM,
        },
        turn: nextTurn ? { ...nextTurn, distanceM: nextTurn.positionM - frontM } : null,
        signal: signals[0] ?? null,
      });
    }
    mapAgeS += frameS;
    if (mapView.isOpen && mapAgeS > MAP_EVERY_S) {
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
      strip.update({ items, rangeM: shownM, limitKmh, farStation, flipped: leg.flipped });
    }

    overlay.update(frameS, () => [
      `${renderer === "webgpu" ? "WebGPU" : "WebGL"} · ${Math.round(massT)} t · Sicht ${Math.round(viewWidthM)} m ${camera.isAuto ? "(auto)" : "(manuell)"}`,
    ]);
  });

  const limiter = createFrameLimiter();
  app.ticker.lastTime = performance.now();
  const nextFrame = (nowMs: number) => {
    requestAnimationFrame(nextFrame);
    // Gemessen wird ohne Begrenzung.
    limiter.limitFps = fpsTest ? 0 : maxFps;
    if (limiter.shouldDraw(nowMs)) app.ticker.update(nowMs);
  };
  requestAnimationFrame(nextFrame);
}

start().catch((error: unknown) => {
  element("debug").textContent = `Start fehlgeschlagen: ${String(error)}`;
});
