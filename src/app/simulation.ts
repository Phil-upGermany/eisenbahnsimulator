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
import { createFixedStepper } from "../sim/fixedStep";
import { createTrainState, stepTrain } from "../sim/step";
import type { StepResult, Train } from "../sim/types";

/** Meldung der Strecke an die Oberfläche. */
export interface SimEvent {
  type: "passedAtStop" | "signalCleared";
  signal: Signal;
}

/** Führt die Physik im festen Takt aus und hält den Zug auf der Strecke. */
export function createSimulation(
  train: Train,
  track: TrackFile,
  cab: CabSpec,
  random: () => number = Math.random,
) {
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
    const next = stepSignals(track.signals, signalStates, current.positionM, standing, dtS);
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
    /** Liefert die seit dem letzten Aufruf aufgelaufenen Meldungen. */
    takeEvents(): SimEvent[] {
      const taken = events;
      events = [];
      return taken;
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
      return previousM + (current.positionM - previousM) * alpha;
    },
  };
}
