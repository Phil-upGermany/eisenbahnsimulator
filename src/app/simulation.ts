import type { TrackFile } from "../data/schema";
import {
  applyCommand,
  controlsFrom,
  createCabState,
  forceEmergency,
  STANDSTILL_MPS,
  type CabCommand,
  type CabSpec,
  type CabState,
} from "../sim/cab";
import {
  createSignalStates,
  passedAtStop,
  stepSignals,
  type Signal,
  type SignalState,
} from "../sim/signals";
import {
  createNpcStates,
  hasPassed,
  stepNpcs,
  type NpcSpec,
  type NpcState,
  type NpcView,
} from "../sim/npc";
import {
  createRingStates,
  isZoneBusy,
  stepRing,
  wrap,
  type RingLine,
  type RingTrain,
  type RingTrainState,
  type RingZone,
} from "../sim/ring";
import { createFixedStepper } from "../sim/fixedStep";
import { hasPower, stepPantograph } from "../sim/pantograph";
import { createTrainState, stepTrain } from "../sim/step";
import type { StepResult, Train, TrainState } from "../sim/types";

/** Meldung der Strecke an die Oberfläche. */
export interface SimEvent {
  /** "warned": Das Vorsignal zeigte gerade, dass dieses Signal Halt zeigt. */
  type: "passedAtStop" | "signalCleared" | "trainAhead" | "warned";
  signal: Signal;
  /** Bei "trainAhead": Name des Zuges, der Vorrang hat. */
  trainName?: string;
}

/** Stelle, an der das Gegengleis gekreuzt wird. */
export interface Crossing {
  zone: RingZone;
  /** Ab hier auf dem Fahrweg ist sie wieder frei. */
  clearM: number;
}

/** Strecke, auf der gerade gefahren wird; im Netz wechselt sie mit dem Ziel. */
export interface RideRoute {
  track: TrackFile;
  npcs: NpcSpec[];
  /** Nach Kennung des Zuges oder des Signals, das sie sichert. */
  crossings: Map<string, Crossing>;
}

/** Alles, was sich während der Fahrt ändert, für den Spielstand. */
export interface SavedRide {
  train: TrainState;
  cab: CabState;
  pantograph: number;
  /** Nach Kennung. */
  signals: Record<string, SignalState>;
  npcs: Record<string, NpcState>;
  ring: Record<string, RingTrainState>;
  /** Wer gerade eine Kreuzung mit dem Gegengleis belegt. */
  locks: string[];
}

export interface RideOptions {
  /** Setzt eine gespeicherte Fahrt fort; `startM` ist dann ohne Bedeutung. */
  saved?: SavedRide;
  /** Lage der Zugspitze am Anfang, sonst am ersten Bahnhof. */
  startM?: number;
  ring?: { line: RingLine; trains: RingTrain[] };
  crossings?: RideRoute["crossings"];
}

/** Ab hier schaut die Kamera auf den Zug, auf den man wartet. */
const WATCH_RANGE_M = 250;
/** So weit vor dem Vorsignal wird der Fahrweg über eine Weiche angefordert. */
const REQUEST_M = 400;
/** Züge, die so weit hinter dem Start losgefahren wären, sind schon weg. */
const LONG_AGO_M = 1000;

/** Anfangszustand der Signale; was hinter der Zugspitze liegt, ist schon erledigt. */
const freshSignals = (signals: Signal[], frontM: number, random: () => number) =>
  createSignalStates(signals, random).map((state, i) =>
    signals[i]!.positionM < frontM ? { stop: false, remainingS: 0 } : state,
  );
const freshNpcs = (npcs: NpcSpec[], frontM: number) =>
  createNpcStates(npcs).map((state, i) =>
    npcs[i]!.triggerM < frontM - LONG_AGO_M ? { ...state, phase: "gone" as const } : state,
  );

/** Führt die Physik im festen Takt aus und hält den Zug auf der Strecke. */
export function createSimulation(
  train: Train,
  firstTrack: TrackFile,
  cab: CabSpec,
  random: () => number = Math.random,
  firstNpcs: NpcSpec[] = [],
  {
    saved,
    startM = saved?.train.positionM ?? firstTrack.stations[0]!.positionM,
    ring,
    crossings = new Map(),
  }: RideOptions = {},
) {
  let route: RideRoute = { track: firstTrack, npcs: firstNpcs, crossings };
  let npcStates = freshNpcs(route.npcs, startM).map(
    (fresh, i) => saved?.npcs[route.npcs[i]!.id] ?? fresh,
  );
  let previousNpcs = npcStates;
  let signalStates = freshSignals(route.track.signals, startM, random).map(
    (fresh, i) => saved?.signals[route.track.signals[i]!.id] ?? fresh,
  );
  let ringStates = createRingStates(ring?.trains ?? []).map(
    (fresh, i) => saved?.ring[ring!.trains[i]!.id] ?? fresh,
  );
  let previousRing = ringStates;
  /** Wer welche Kreuzung mit dem Gegengleis belegt. */
  const locks = new Map<string, RingZone>(
    (saved?.locks ?? []).flatMap((owner) => {
      const crossing = route.crossings.get(owner);
      return crossing ? [[owner, crossing.zone] as const] : [];
    }),
  );
  let events: SimEvent[] = [];
  const lengthM = train.vehicles.reduce((sum, v) => sum + v.lengthM, 0);
  let cabState = saved?.cab ?? createCabState();
  let pantograph = saved?.pantograph ?? 1;
  const fresh = createTrainState(train, startM);
  let current: StepResult = {
    ...fresh,
    ...saved?.train,
    // Wagen ohne gespeicherten Wert gelten als gelöst.
    brakeLevels: fresh.brakeLevels.map((level, i) => saved?.train.brakeLevels[i] ?? level),
    accelerationMps2: 0,
    tractiveForceN: 0,
    brakeForceN: 0,
    wheelPowerW: 0,
    electricPowerW: 0,
    currentA: 0,
  };
  let previousM = current.positionM;

  /** Belegt die Kreuzung, wenn dort niemand ist oder gleich ankommt. */
  function tryLock(owner: string): boolean {
    const crossing = route.crossings.get(owner);
    if (!ring || !crossing || locks.has(owner)) return true;
    const { zone } = crossing;
    for (const other of locks.values()) {
      if (other.fromM < zone.toM && zone.fromM < other.toM) return false;
    }
    if (isZoneBusy(ring.line, ring.trains, ringStates, zone)) return false;
    locks.set(owner, zone);
    return true;
  }

  function releaseLocks() {
    for (const owner of locks.keys()) {
      const clearM = route.crossings.get(owner)?.clearM;
      const i = route.npcs.findIndex((n) => n.id === owner);
      const done =
        clearM === undefined ||
        (i >= 0
          ? hasPassed(route.npcs[i]!, npcStates[i]!, clearM)
          : current.positionM - lengthM > clearM);
      if (done) locks.delete(owner);
    }
  }

  const isVisible = (i: number) => {
    const { phase } = npcStates[i]!;
    return phase === "running" || (phase === "waiting" && route.npcs[i]!.waiting);
  };
  const viewOf = (alpha: number): NpcView[] =>
    npcStates.map((state, i) => {
      const fromM = previousNpcs[i]!.frontM;
      return { visible: isVisible(i), frontM: fromM + (state.frontM - fromM) * alpha };
    });
  let npcView = viewOf(1);
  let ringView = ringStates.map((s) => s.frontM);

  function isClear({ id, positionM, distantPositionM, behaviour }: Signal): boolean {
    if (behaviour.type === "junction") {
      const from = (distantPositionM ?? positionM) - REQUEST_M;
      // Vor einem roten Signal davor nichts belegen, sonst warten zwei Züge aufeinander.
      const held = route.track.signals.some(
        (s, i) =>
          signalStates[i]!.stop && s.positionM < positionM && s.positionM >= current.positionM,
      );
      return current.positionM > from && !held && tryLock(id);
    }
    if (behaviour.type !== "train") return true;
    const i = route.npcs.findIndex((n) => n.id === behaviour.trainId);
    return i < 0 || hasPassed(route.npcs[i]!, npcStates[i]!, behaviour.clearM);
  }

  const stepper = createFixedStepper((dtS) => {
    const { track, npcs } = route;
    previousM = current.positionM;
    pantograph = stepPantograph(pantograph, cabState.pantographUp, dtS);
    const controls = controlsFrom(cab, cabState, current.speedMps, hasPower(pantograph));
    current = stepTrain(train, track.grades, current, controls, dtS);
    // Gleisende: Der Zug bleibt stehen.
    const minM = track.startM + lengthM;
    const limitedM = Math.min(Math.max(current.positionM, minM), track.endM);
    if (limitedM !== current.positionM) {
      current = { ...current, positionM: limitedM, speedMps: 0 };
    }

    track.signals.forEach((signal, i) => {
      const at = signal.distantPositionM;
      if (at === null || !(previousM <= at && current.positionM > at)) return;
      if (signalStates[i]!.stop) events.push({ type: "warned", signal });
    });
    const passed = passedAtStop(track.signals, signalStates, previousM, current.positionM);
    if (passed) {
      cabState = forceEmergency(cabState);
      events.push({ type: "passedAtStop", signal: passed });
    }
    const standing = Math.abs(current.speedMps) <= STANDSTILL_MPS;
    previousRing = ringStates;
    if (ring) {
      ringStates = stepRing(ring.line, ring.trains, ringStates, [...locks.values()], dtS);
      releaseLocks();
    }
    previousNpcs = npcStates;
    npcStates = stepNpcs(npcs, npcStates, current.positionM, dtS, (spec) => tryLock(spec.id));
    track.signals.forEach((signal, s) => {
      const { behaviour } = signal;
      if (behaviour.type !== "train" || !signalStates[s]!.stop) return;
      const i = npcs.findIndex((n) => n.id === behaviour.trainId);
      if (i >= 0 && npcStates[i]!.triggered && !previousNpcs[i]!.triggered) {
        events.push({ type: "trainAhead", signal, trainName: npcs[i]!.name });
      }
    });
    const next = stepSignals(track.signals, signalStates, current.positionM, standing, dtS, isClear);
    next.forEach((state, i) => {
      if (signalStates[i]!.stop && !state.stop) {
        events.push({ type: "signalCleared", signal: track.signals[i]! });
      }
    });
    signalStates = next;
  });

  return {
    /** Für den Spielstand. */
    snapshot(): SavedRide {
      const { positionM, speedMps, brakeDemands, brakeLevels, drawnJ, recoveredJ } = current;
      const byId = <T>(list: { id: string }[], states: T[]) =>
        Object.fromEntries(list.map(({ id }, i) => [id, states[i]!]));
      return {
        train: { positionM, speedMps, brakeDemands, brakeLevels, drawnJ, recoveredJ },
        cab: cabState,
        pantograph,
        signals: byId(route.track.signals, signalStates),
        npcs: byId(route.npcs, npcStates),
        ring: byId(ring?.trains ?? [], ringStates),
        locks: [...locks.keys()],
      };
    },
    command(command: CabCommand) {
      cabState = applyCommand(cab, cabState, command, current.speedMps);
    },
    /**
     * Wechselt den Fahrweg voraus. Die Lage des Zuges bleibt gleich; Signale und fremde
     * Züge, die es auf dem neuen Fahrweg auch gibt, behalten ihren Zustand.
     */
    changeRoute(next: RideRoute) {
      const signals = new Map(route.track.signals.map((s, i) => [s.id, signalStates[i]!]));
      const trains = new Map(route.npcs.map((n, i) => [n.id, npcStates[i]!]));
      route = next;
      signalStates = freshSignals(next.track.signals, current.positionM, random).map(
        (fresh, i) => signals.get(next.track.signals[i]!.id) ?? fresh,
      );
      npcStates = freshNpcs(next.npcs, current.positionM).map(
        (fresh, i) => trains.get(next.npcs[i]!.id) ?? fresh,
      );
      previousNpcs = npcStates;
      npcView = viewOf(1);
      releaseLocks();
    },
    get signals() {
      return signalStates;
    },
    /** Das rote Signal kurz voraus, vor dem ein fremder Zug gerade Vorrang hat. */
    get waitingFor(): Signal | undefined {
      return route.track.signals.find(({ behaviour, positionM }, s) => {
        if (behaviour.type !== "train" || !signalStates[s]!.stop) return false;
        const i = route.npcs.findIndex((n) => n.id === behaviour.trainId);
        const distanceM = positionM - current.positionM;
        return npcStates[i]?.triggered && distanceM > 0 && distanceM < WATCH_RANGE_M;
      });
    },
    /** Liefert die seit dem letzten Aufruf aufgelaufenen Meldungen. */
    takeEvents(): SimEvent[] {
      const taken = events;
      events = [];
      return taken;
    },
    /** Geglättete Lage der ausgelösten fremden Züge für das Bild. */
    get npcs(): NpcView[] {
      return npcView;
    },
    /** Geglättete Lage der Züge auf dem Ring, in Metern entlang des Rings. */
    get ring(): number[] {
      return ringView;
    },
    get cab() {
      return cabState;
    },
    /** Stellung des Stromabnehmers, 0 bis 1. */
    get pantograph() {
      return pantograph;
    },
    get state() {
      return current;
    },
    /** Rechnet weiter und liefert die geglättete Lage der Zugspitze für das Bild. */
    advance(frameS: number): number {
      const alpha = stepper.advance(frameS);
      npcView = viewOf(alpha);
      ringView = ringStates.map((state, i) => {
        // Der Weg eines Schritts ist kurz; so stimmt es auch an der Nahtstelle des Rings.
        const fromM = previousRing[i]!.frontM;
        const length = ring!.line.lengthM;
        return wrap(fromM - wrap(fromM - state.frontM, length) * alpha, length);
      });
      return previousM + (current.positionM - previousM) * alpha;
    },
  };
}
