import type { TrackFile } from "../data/schema";
import { applyCommand, controlsFrom, createCabState, type CabCommand, type CabSpec } from "../sim/cab";
import { createFixedStepper } from "../sim/fixedStep";
import { createTrainState, stepTrain } from "../sim/step";
import type { StepResult, Train } from "../sim/types";

/** Führt die Physik im festen Takt aus und hält den Zug auf der Strecke. */
export function createSimulation(train: Train, track: TrackFile, cab: CabSpec) {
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
  });

  return {
    command(command: CabCommand) {
      cabState = applyCommand(cab, cabState, command, current.speedMps);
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
