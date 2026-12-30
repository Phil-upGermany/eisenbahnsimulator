import type { TrackFile } from "../data/schema";
import {
  applyCommand,
  controlsFrom,
  createCabState,
  forceEmergency,
  STANDSTILL_MPS,
  type CabCommand,
  type CabSpec,
} from "../sim/cab";
import { createSignalStates, passedAtStop, stepSignals, type Signal } from "../sim/signals";
import { createNpcStates, hasPassed, stepNpcs, type NpcSpec, type NpcView } from "../sim/npc";
import { createFixedStepper } from "../sim/fixedStep";
import { createTrainState, stepTrain } from "../sim/step";
import type { StepResult, Train } from "../sim/types";

/** Meldung der Strecke an die Oberfläche. */
export interface SimEvent {
  type: "passedAtStop" | "signalCleared" | "trainAhead";
  signal: Signal;
  /** Bei "trainAhead": Name des Zuges, der Vorrang hat. */
  trainName?: string;
}

/** Ab hier schaut die Kamera auf den Zug, auf den man wartet. */
const WATCH_RANGE_M = 250;

/** Führt die Physik im festen Takt aus und hält den Zug auf der Strecke. */
export function createSimulation(
  train: Train,
  track: TrackFile,
  cab: CabSpec,
  random: () => number = Math.random,
  npcs: NpcSpec[] = [],
) {
  let npcStates = createNpcStates(npcs);
  let previousNpcs = npcStates;
  let signalStates = createSignalStates(track.signals, random);
  let events: SimEvent[] = [];
  const lengthM = train.vehicles.reduce((sum, v) => sum + v.lengthM, 0);
  let cabState = createCabState();
  let current: StepResult = {
    ...createTrainState(train, track.stations[0]!.positionM),
    accelerationMps2: 0,
    tractiveForceN: 0,
    brakeForceN: 0,
    wheelPowerW: 0,
    electricPowerW: 0,
    currentA: 0,
  };
  let previousM = current.positionM;

  const isVisible = (i: number) => {
    const { phase } = npcStates[i]!;
    return phase === "running" || (phase === "waiting" && npcs[i]!.waiting);
  };
  let npcView: NpcView[] = npcStates.map((s, i) => ({ visible: isVisible(i), frontM: s.frontM }));

  const stepper = createFixedStepper((dtS) => {
    previousM = current.positionM;
    const controls = controlsFrom(cab, cabState, current.speedMps);
    current = stepTrain(train, track.grades, current, controls, dtS);
    // Gleisende: Der Zug bleibt stehen.
    const minM = track.startM + lengthM;
    const limitedM = Math.min(Math.max(current.positionM, minM), track.endM);
    if (limitedM !== current.positionM) {
      current = { ...current, positionM: limitedM, speedMps: 0 };
    }

    const passed = passedAtStop(track.signals, signalStates, previousM, current.positionM);
    if (passed) {
      cabState = forceEmergency(cabState);
      events.push({ type: "passedAtStop", signal: passed });
    }
    const standing = Math.abs(current.speedMps) <= STANDSTILL_MPS;
    previousNpcs = npcStates;
    npcStates = stepNpcs(npcs, npcStates, current.positionM, dtS);
    const isClear = (trainId: string, clearM: number) => {
      const i = npcs.findIndex((n) => n.id === trainId);
      return i < 0 || hasPassed(npcs[i]!, npcStates[i]!, clearM);
    };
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
    command(command: CabCommand) {
      cabState = applyCommand(cab, cabState, command, current.speedMps);
    },
    get signals() {
      return signalStates;
    },
    /** Das rote Signal kurz voraus, vor dem ein fremder Zug gerade Vorrang hat. */
    get waitingFor(): Signal | undefined {
      return track.signals.find(({ behaviour, positionM }, s) => {
        if (behaviour.type !== "train" || !signalStates[s]!.stop) return false;
        const i = npcs.findIndex((n) => n.id === behaviour.trainId);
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
    /** Geglättete Lage der fremden Züge für das Bild. */
    get npcs(): NpcView[] {
      return npcView;
    },
    get cab() {
      return cabState;
    },
    get state() {
      return current;
    },
    /** Rechnet weiter und liefert die geglättete Lage der Zugspitze für das Bild. */
    advance(frameS: number): number {
      const alpha = stepper.advance(frameS);
      npcView = npcStates.map((state, i) => {
        const fromM = previousNpcs[i]!.frontM;
        return { visible: isVisible(i), frontM: fromM + (state.frontM - fromM) * alpha };
      });
      return previousM + (current.positionM - previousM) * alpha;
    },
  };
}
