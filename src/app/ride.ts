/**
 * Eine Fahrt: Reise, Simulation, Bild und Pult eines Zuges. Sie lässt sich jederzeit durch
 * eine andere ersetzen, ohne die Seite neu zu laden.
 */
import type { Application } from "pixi.js";
import type { Sound } from "../audio/sound";
import type { CabFile, ConsistFile, TractionFile, WagonFile } from "../data/schema";
import { networkStations, stationAfter, type Network } from "../data/route";
import {
  factsOf,
  resolveParts,
  samePartsAs,
  turnParts,
  unitsOf,
  type Part,
} from "../data/formation";
import { buildCab, buildTrainFrom, looksFrom, looksOfConsist } from "../data/toTrain";
import type { Command, MenuCommand, Send } from "../input/commands";
import { createCamera } from "../render/camera";
import { createDepthScene, createSceneKit, type SceneStage } from "../render/depth/depthScene";
import {
  distantsAhead,
  itemsAhead,
  signalsAhead,
  speedLimitAt,
  type AheadItem,
} from "../sim/ahead";
import { maxBrakeForceN } from "../sim/brakes";
import { STANDSTILL_MPS } from "../sim/cab";
import type { NpcView } from "../sim/npc";
import { describeHalt, haltAt } from "../sim/stations";
import { createCabView } from "../ui/cabView";
import { createGuide } from "../ui/guide";
import { createMapView, type TrainKind } from "../ui/mapView";
import type { Say } from "../ui/messages";
import { createTrackStrip, formatDistance, stripRangeM } from "../ui/trackStrip";
import { climbWarning } from "./climbWarning";
import {
  createNetworkJourney,
  lengthOf,
  resumeJourney,
  type NetworkJourney,
  type SavedJourney,
} from "./journey";
import { createListener } from "./listener";
import { createSimulation, type SavedRide } from "./simulation";

const ZOOM_STEP = 1.2;
/** So viel zeigt die Kamera, während man auf einen kreuzenden Zug wartet. */
const WATCH_VIEW_M = 170;
/** So oft wird die offene Karte neu gezeichnet. */
const MAP_EVERY_S = 0.1;
/** So weit hinter dem Haltepunkt gilt das Ziel als verpasst. */
const MISSED_M = 120;

/** Was alle Fahrten gemeinsam benutzen. */
export interface World {
  app: Application;
  units: TractionFile[];
  wagons: WagonFile[];
  consists: ConsistFile[];
  cabs: CabFile[];
  network: Network;
  stage: SceneStage;
  roots: { panel: HTMLElement; strip: HTMLElement; guide: HTMLElement; map: HTMLElement };
  sound: Sound;
  say: Say;
  send: Send;
  /** Ersetzt die Fahrt durch eine mit anders gereihtem Zug (nach dem Wenden). */
  reform: (parts: Part[], begin: RideBegin) => void;
}

/** Wo es losgeht: am Bahnhof, nach dem Wenden oder dort, wo ein Spielstand gespeichert wurde. */
export type RideBegin =
  | { station: string; target: string | null; back: boolean }
  /** Gerade in diesem Bahnhof gewendet. */
  | { turned: NetworkJourney; station: string }
  | { journey: SavedJourney; ride: SavedRide; lastStation: string };

/** Befehle, die eine Fahrt annimmt; den Rest erledigen Menü und Radio. */
export type RideCommand = Exclude<
  Command,
  MenuCommand | { type: "menu" } | { type: "horn" } | { type: "radioToggle" } | { type: "radioStep" }
>;

/**
 * `parts`: der Zug von vorn nach hinten. `silent`: Die Fahrt ist nur Hintergrund des
 * Hauptmenüs und meldet nichts.
 */
export function createRide(world: World, parts: Part[], begin: RideBegin, silent = false) {
  const { app, units, wagons, consists, network, roots, sound, send } = world;
  const resolved = resolveParts(parts, world);
  /** Hier sitzt man. */
  const lead = unitsOf(resolved)[0]!;
  const train = buildTrainFrom(resolved);
  const massT = train.vehicles.reduce((sum, v) => sum + v.massKg, 0) / 1000;
  const cabFile = world.cabs.find((c) => c.id === lead.cab);
  if (!cabFile) throw new Error(`Führerstand "${lead.cab}" fehlt in content/cabs/`);
  const looks = looksFrom(resolved);
  const looksOf = (id: string) => looksOfConsist(id, consists, units, wagons);
  const trainLengthM = lengthOf(looks);

  let saved: SavedRide | undefined;
  let journey: NetworkJourney;
  if ("journey" in begin) {
    try {
      const { positionM } = begin.ride.train;
      journey = resumeJourney(network, looksOf, trainLengthM, begin.journey, positionM);
      saved = begin.ride;
    } catch {
      // Die Strecke hat sich seit dem Speichern geändert.
      journey = createNetworkJourney(network, looksOf, trainLengthM, {
        station: begin.lastStation,
        target: begin.journey.target?.name ?? null,
        back: begin.journey.back,
      });
    }
  } else if ("turned" in begin) journey = begin.turned;
  else journey = createNetworkJourney(network, looksOf, trainLengthM, begin);
  /** Ein Spielstand, der nur noch ungefähr wiederherzustellen war. */
  const moved = "journey" in begin && !saved;

  const kit = createSceneKit(world.stage, looks, consists.flatMap((c) => looksOf(c.id)));
  let { leg } = journey;
  let scene = createDepthScene(kit, looks, leg);
  app.stage.addChildAt(scene.view, 0);
  const cabSpec = buildCab(cabFile);
  const simulate = (from?: SavedRide) =>
    createSimulation(train, leg.track, cabSpec, Math.random, leg.npcs, {
      ...journey.options,
      ...(from ? { saved: from } : {}),
    });
  let simulation = simulate(saved);

  const camera = createCamera();
  const listener = createListener(train);
  let views: NpcView[] = [];
  let lastStation =
    "lastStation" in begin
      ? begin.lastStation
      : "turned" in begin
        ? begin.station
        : journey.startName;
  // Am Start steht der Zug schon am Bahnsteig; dort gibt es keine Meldung.
  let reportedHalt: string | null = lastStation;

  const isStanding = () => Math.abs(simulation.state.speedMps) <= STANDSTILL_MPS;
  const say: Say = (...message) => {
    if (!silent) world.say(...message);
  };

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
  const warnAboutClimb = () => {
    const all = leg.track.grades;
    // Nur, was bis zum Ziel noch vor dem Zug liegt.
    const grades = all.filter(
      (g, i) =>
        (all[i + 1]?.startM ?? Infinity) > simulation.state.positionM &&
        (!leg.target || g.startM < leg.target.positionM),
    );
    const warning = climbWarning(resolved, grades);
    if (warning) say(warning, true, 10);
  };

  /** Neues Ziel während der Fahrt, aus Karte oder Menü. */
  const chooseTarget = (name: string) => {
    journey.setTarget(name, simulation.state.positionM, isStanding());
    useNewLeg();
    const distanceM = leg.target!.positionM - simulation.state.positionM;
    say(`Neues Ziel: ${name}, ${formatDistance(distanceM)}`);
    warnAboutClimb();
  };

  /** Führerstand wechseln und in die andere Richtung weiterfahren; `true`, wenn es geht. */
  const turnAround = (): boolean => {
    const { positionM } = simulation.state;
    const halt = haltAt(leg.track.stations, positionM, trainLengthM);
    if (!isStanding() || !halt) {
      say("Wenden geht nur im Stand an einem Bahnsteig");
      return false;
    }
    if (journey.isTrafficNear(simulation.ring, simulation.npcs, positionM)) {
      say("Neben dir ist gerade ein anderer Zug. Gleich noch einmal versuchen");
      return false;
    }
    const { name } = halt.station;
    const turned = journey.turned(name, simulation.ring, positionM);
    const reversed = turnParts(parts);
    if (!samePartsAs(parts, reversed)) {
      // Der Zug ist jetzt anders gereiht, also auch Pult, Bild und Gewichtsverteilung.
      world.reform(reversed, { turned, station: name });
      return true;
    }
    journey = turned;
    ({ leg } = journey);
    simulation = simulate();
    showLeg();
    lastStation = reportedHalt = name;
    reportTurn();
    return true;
  };
  const reportTurn = () => {
    say(`Gewendet: Jetzt geht es Richtung ${stationAfter(journey.network, lastStation)}`, false, 6);
    warnAboutClimb();
  };

  const explainPantograph = (up: boolean) => {
    if (up) {
      const parked = isStanding() && simulation.cab.direction === 0;
      say(`Stromabnehmer wird gehoben${parked ? ". Dann Richtung wählen und Zugbremse lösen" : ""}`);
    } else if (isStanding()) {
      say("Zug abgestellt: Stromabnehmer unten, Zugbremse angelegt", false, 6);
    } else say("Stromabnehmer gesenkt: kein Antrieb und keine elektrische Bremse", false, 6);
  };
  const explainDirection = () => {
    if (isStanding() && simulation.cab.drive === 0) return;
    say(isStanding() ? "Erst den Fahrschalter auf 0 stellen" : "Richtung wechseln geht nur im Stand");
  };

  const { traction, supply } = train;
  const cabView = createCabView(
    roots.panel,
    cabFile,
    {
      maxSpeedKmh: lead.maxSpeedKmh.value,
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
  const strip = createTrackStrip(roots.strip);
  const guide = createGuide(roots.guide);
  const kinds = new Map<string, TrainKind>(consists.map((c) => [c.id, c.kind]));
  roots.map.hidden = true;
  const mapView = createMapView(
    roots.map,
    network.file.sections,
    networkStations(network).map(({ station, section }) => ({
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
    (consist) => kinds.get(consist)!,
  );

  /** Signal, vor dem zuletzt ein Vorsignal gewarnt hat. */
  let warnedOf: string | null = null;
  function reportEvents() {
    for (const event of simulation.takeEvents()) {
      const { id, name, positionM, behaviour } = event.signal;
      if (event.type === "signalCleared" && warnedOf === id) {
        warnedOf = null;
        if (!isStanding()) {
          say(`„${name}“ zeigt jetzt Fahrt`);
          continue;
        }
      }
      if (event.type === "passedAtStop") {
        sound.warn();
        say(`Zwangsbremsung: „${name}“ zeigte Halt. Im Stand die Schnellbremsung lösen.`, true, 8);
      } else if (event.type === "warned") {
        warnedOf = id;
        sound.remind();
        const distanceM = positionM - simulation.state.positionM;
        say(`Vorsignal gelb: „${name}“ zeigt Halt in ${formatDistance(distanceM)}`, false, 6);
      } else if (event.type === "trainAhead") {
        say(`„${name}“ zeigt Halt: ${event.trainName} hat Vorrang`, false, 8);
      } else if (behaviour.type === "departure") {
        say("Signal auf Fahrt – Abfahrt!");
      } else if (isStanding()) {
        say(`„${name}“ zeigt Fahrt`);
      }
    }
  }

  function reportStations(frontM: number) {
    const halt = haltAt(leg.track.stations, simulation.state.positionM, trainLengthM);
    if (!halt) reportedHalt = null;
    else if (isStanding() && reportedHalt !== halt.station.name) {
      lastStation = reportedHalt = halt.station.name;
      const atTarget = leg.target?.name === halt.station.name;
      if (atTarget) journey.arrive();
      say(
        describeHalt(halt) + (atTarget ? ". Ziel erreicht! Neues Ziel auf der Karte wählen" : ""),
        false,
        atTarget ? 10 : 6,
      );
    }
    if (leg.target && frontM > leg.target.positionM + MISSED_M) {
      const { name } = leg.target;
      journey.setTarget(name, frontM);
      useNewLeg();
      say(`${name} verpasst. Der Weg führt jetzt noch einmal herum.`, false, 8);
    }
  }

  let rangeM = stripRangeM(0);
  function updateStrip(frontM: number, frameS: number, signals: AheadItem[], distants: AheadItem[]) {
    const { track } = leg;
    const direction = simulation.cab.direction === -1 ? -1 : 1;
    // Die Reichweite folgt dem Tempo weich, damit die Marken nicht springen.
    const wantedM = stripRangeM(Math.abs(simulation.state.speedMps) * 3.6);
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
      ...distants.filter((s) => s.distanceM <= shownM),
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
    const limitKmh = speedLimitAt(track.speedLimits, frontM);
    strip.update({ items, rangeM: shownM, limitKmh, farStation, flipped: leg.flipped });
  }

  let mapAgeS = 0;
  let viewWidthM = 0;
  let shownFrontM = simulation.state.positionM;
  if (moved) {
    say(`Die Strecke hat sich geändert. Weiter geht es in ${journey.startName}`, true, 8);
  } else if ("turned" in begin) reportTurn();
  else if (!saved) warnAboutClimb();

  return {
    parts,
    wagonCount: factsOf(resolved).wagonCount,
    sound: lead.sound,
    get lastStation() {
      return lastStation;
    },
    get target() {
      return leg.target?.name ?? null;
    },
    /** Zweite Zeile der Messwerte. */
    get details() {
      const zoom = camera.isAuto ? "(auto)" : "(manuell)";
      return `${Math.round(massT)} t · Sicht ${Math.round(viewWidthM)} m ${zoom}`;
    },
    chooseTarget,
    turnAround,
    snapshot: () => ({ journey: journey.snapshot(), ride: simulation.snapshot() }),
    command(command: RideCommand) {
      switch (command.type) {
        case "map":
          mapView.toggle();
          return;
        case "zoomIn":
          camera.zoomBy(1 / ZOOM_STEP);
          return;
        case "zoomOut":
          camera.zoomBy(ZOOM_STEP);
          return;
        case "zoomAuto":
          camera.useAuto();
          return;
        case "zoomAutoToggle":
          camera.toggleAuto();
          say(camera.isAuto ? "Auto-Zoom an" : "Auto-Zoom aus", false, 2);
          return;
      }
      const before = simulation.cab;
      simulation.command(command);
      const { cab } = simulation;
      const wantsDirection = command.type === "direction" || command.type === "directionStep";
      if (wantsDirection && cab.direction === before.direction) explainDirection();
      if (cab.pantographUp !== before.pantographUp) explainPantograph(cab.pantographUp);
      else if (cab.drive > before.drive && cab.drive > 0 && !cab.pantographUp) {
        say("Ohne Strom kein Antrieb: erst den Stromabnehmer heben (P, Kreuz hoch)");
      }
    },
    /** Rechnet und zeichnet ein Bild. Liefert den zurückgelegten Weg in Metern. */
    update(frameS: number, paused: boolean, muted: boolean): number {
      const frontM = simulation.advance(paused ? 0 : frameS);
      const movedM = Math.abs(frontM - shownFrontM);
      if (journey.extendIfNeeded(frontM)) useNewLeg();
      views = [...simulation.npcs, ...journey.ringViews(simulation.ring, frontM)];
      sound.update(frameS, muted, (dtS) =>
        listener(dtS, { state: simulation.state, pantograph: simulation.pantograph, leg, views }),
      );
      const { state, cab } = simulation;
      // Wartet man auf einen kreuzenden Zug, zeigt die Kamera die Stelle voraus.
      const watching = simulation.waitingFor !== undefined;
      viewWidthM = camera.update(state.speedMps, frameS, watching ? WATCH_VIEW_M : 0);
      scene.setPantograph(simulation.pantograph);
      scene.update(
        app.screen.width,
        app.screen.height - roots.panel.offsetHeight,
        frontM,
        viewWidthM,
        simulation.signals,
        camera.lookTowards(cab.direction, frameS),
        frameS,
        views,
        camera.watchAhead(watching, frameS),
      );
      reportEvents();
      reportStations(frontM);

      const ahead = (find: typeof signalsAhead) =>
        cab.direction === -1 ? [] : find(leg.track.signals, simulation.signals, frontM);
      const [signals, distants] = [ahead(signalsAhead), ahead(distantsAhead)];
      if (!roots.guide.hidden) {
        // Weichen hinter dem Ziel würden nur verwirren.
        const lastM = leg.target?.positionM ?? Infinity;
        const nextTurn = leg.turns.find((t) => t.positionM > frontM && t.positionM < lastM);
        guide.update({
          target: leg.target && {
            name: leg.target.name,
            distanceM: leg.target.positionM - frontM,
          },
          turn: nextTurn ? { ...nextTurn, distanceM: nextTurn.positionM - frontM } : null,
          signal: signals[0] ?? null,
          distant: distants[0] ?? null,
        });
      }
      mapAgeS += frameS;
      if (mapView.isOpen && mapAgeS > MAP_EVERY_S) {
        mapAgeS = 0;
        mapView.update(journey.mapState(simulation.ring, simulation.npcs, frontM));
      }
      cabView.update(cab, {
        speedKmh: Math.abs(state.speedMps) * 3.6,
        limitKmh: speedLimitAt(leg.track.speedLimits, frontM),
        afbTargetKmh: cab.afbOn ? cab.afbTargetKmh : null,
        tractiveForceN: state.tractiveForceN,
        // Im Stand hält die Bremse, ohne dass eine Kraft fließt; angezeigt wird die angelegte.
        brakeForceN: state.brakeForceN,
        electricPowerW: state.electricPowerW,
        currentA: state.currentA,
      });
      if (!roots.strip.hidden) updateStrip(frontM, frameS, signals, distants);
      shownFrontM = frontM;
      return movedM;
    },
    destroy() {
      scene.destroy();
      kit.atlas.release();
    },
  };
}

export type Ride = ReturnType<typeof createRide>;
