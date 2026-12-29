import { availableTractionN, gradeForceN, inertialMassKg, runningResistanceN } from "./forces";
import type { GradeSection, StepResult, Train, TrainState } from "./types";

/**
 * Rechnet einen Zeitschritt. `throttle` ist die Fahrhebelstellung von 0 bis 1.
 * Bremsen folgen in Schritt 2c.
 */
export function stepTrain(
  train: Train,
  profile: GradeSection[],
  state: TrainState,
  throttle: number,
  dtS: number,
): StepResult {
  const tractiveForceN =
    Math.min(Math.max(throttle, 0), 1) * availableTractionN(train.traction, state.speedMps);
  const driveN = tractiveForceN - gradeForceN(train, profile, state.positionM);
  const resistanceN = runningResistanceN(train, state.speedMps);

  // Im Stand wirkt der Widerstand gegen die Richtung, in die der Zug losfahren will.
  const direction = Math.sign(state.speedMps) || Math.sign(driveN);
  const heldAtRest = state.speedMps === 0 && Math.abs(driveN) <= resistanceN;
  const accelerationMps2 = heldAtRest
    ? 0
    : (driveN - direction * resistanceN) / inertialMassKg(train);

  let speedMps = state.speedMps + accelerationMps2 * dtS;
  // Beim Richtungswechsel erst anhalten; der nächste Schritt prüft, ob er liegen bleibt.
  if (state.speedMps * speedMps < 0) speedMps = 0;

  return {
    positionM: state.positionM + speedMps * dtS,
    speedMps,
    accelerationMps2,
    tractiveForceN,
    wheelPowerW: tractiveForceN * speedMps,
  };
}
