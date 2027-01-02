import {
  electricBrakeForceN,
  maxBrakeForceN,
  pneumaticBrakeForceN,
  stepPneumaticBrake,
} from "./brakes";
import { currentA, electricPowerW } from "./electric";
import { availableTractionN, gradeForceN, inertialMassKg, runningResistanceN } from "./forces";
import type { Controls, GradeSection, StepResult, Train, TrainState } from "./types";

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

export function createTrainState(train: Train, positionM = 0, speedMps = 0): TrainState {
  return {
    positionM,
    speedMps,
    brakeDemands: [],
    brakeLevels: train.vehicles.map(() => 0),
    drawnJ: 0,
    recoveredJ: 0,
  };
}

/** Rechnet einen Zeitschritt. Sobald gebremst wird, ist die Zugkraft abgeschaltet. */
export function stepTrain(
  train: Train,
  profile: GradeSection[],
  state: TrainState,
  controls: Controls,
  dtS: number,
): StepResult {
  const powered = controls.powered ?? true;
  const electric = powered ? clamp01(controls.electricBrake) : 0;
  const pneumatic = clamp01(controls.pneumaticBrake);
  const direct = clamp01(controls.directBrake ?? 0);
  const forward = controls.direction ?? 1;
  const braking = electric > 0 || pneumatic > 0 || direct > 0;

  const tractiveForceN =
    braking || forward === 0 || !powered
      ? 0
      : clamp01(controls.throttle) *
        availableTractionN(train.traction, state.speedMps * forward);

  const { brakeDemands, brakeLevels } = stepPneumaticBrake(
    train,
    state.brakeDemands,
    state.brakeLevels,
    pneumatic,
    dtS,
  );
  const electricForceN = electric * electricBrakeForceN(train.traction, state.speedMps);
  // Vereinfachung: Die direkte Bremse wirkt sofort.
  const directForceN = direct * train.vehicles[0]!.pneumaticBrakeForceN;
  const brakeForceN = Math.min(
    electricForceN + directForceN + pneumaticBrakeForceN(train, brakeLevels),
    maxBrakeForceN(train),
  );

  const driveN = forward * tractiveForceN - gradeForceN(train, profile, state.positionM);
  // Widerstand und Bremsen wirken immer gegen die Bewegung.
  const opposingN = runningResistanceN(train, state.speedMps) + brakeForceN;
  // Im Stand wirken sie gegen die Richtung, in die der Zug losfahren will.
  const direction = Math.sign(state.speedMps) || Math.sign(driveN);
  const heldAtRest = state.speedMps === 0 && Math.abs(driveN) <= opposingN;
  const accelerationMps2 = heldAtRest
    ? 0
    : (driveN - direction * opposingN) / inertialMassKg(train);

  let speedMps = state.speedMps + accelerationMps2 * dtS;
  // Beim Richtungswechsel erst anhalten; der nächste Schritt prüft, ob er liegen bleibt.
  if (state.speedMps * speedMps < 0) speedMps = 0;

  const drivePowerW = tractiveForceN * Math.abs(speedMps);
  const brakePowerW = electricForceN * Math.abs(speedMps);
  const powerW = powered ? electricPowerW(train.supply, drivePowerW, brakePowerW) : 0;

  return {
    positionM: state.positionM + speedMps * dtS,
    speedMps,
    brakeDemands,
    brakeLevels,
    drawnJ: state.drawnJ + Math.max(powerW, 0) * dtS,
    recoveredJ: state.recoveredJ + Math.max(-powerW, 0) * dtS,
    accelerationMps2,
    tractiveForceN,
    brakeForceN,
    wheelPowerW: drivePowerW - brakePowerW,
    electricPowerW: powerW,
    currentA: currentA(train.supply, powerW),
  };
}
