import { describe, expect, it } from "vitest";
import { loadTrains, loadWagons } from "../src/data/load";
import { buildTrain } from "../src/data/toTrain";
import { STEP_S } from "../src/sim/fixedStep";
import { availableTractionN, gradeForceN, runningResistanceN } from "../src/sim/forces";
import { createTrainState, stepTrain } from "../src/sim/step";
import type { Controls, GradeSection, Train } from "../src/sim/types";

const unit = (id: string) => loadTrains().find((t) => t.id === id)!;
const eaos = loadWagons().find((w) => w.id === "eaos-5334")!;
const talent = buildTrain(unit("talent2-442-2"));
const freight = (loaded: boolean) =>
  buildTrain(unit("vectron-193"), { wagon: eaos, count: 40, loaded });

const flat: GradeSection[] = [{ startM: -10_000, gradePermille: 0 }];
const geislingen: GradeSection[] = [{ startM: -10_000, gradePermille: 22.5 }];

const power = (throttle: number): Controls => ({ throttle, electricBrake: 0, pneumaticBrake: 0 });

function drive(train: Train, profile: GradeSection[], seconds: number, throttle = 1) {
  let state = createTrainState(train);
  for (let i = 0; i < seconds / STEP_S; i++) {
    state = stepTrain(train, profile, state, power(throttle), STEP_S);
  }
  return state;
}

describe("Fahrphysik", () => {
  it("Talent 2 beschleunigt in der Ebene glaubwürdig an", () => {
    const first = stepTrain(talent, flat, createTrainState(talent), power(1), STEP_S);
    expect(first.accelerationMps2).toBeGreaterThan(1);
    expect(first.accelerationMps2).toBeLessThan(1.4);
  });

  it("begrenzt die Zugkraft bei hoher Geschwindigkeit durch die Leistung", () => {
    expect(availableTractionN(talent.traction, 40)).toBeCloseTo(3_030_000 / 40);
  });

  it("überschreitet die Höchstgeschwindigkeit kaum", () => {
    expect(drive(talent, flat, 600).speedMps * 3.6).toBeLessThan(160.5);
  });

  it("regelt an der Höchstgeschwindigkeit ruhig, ohne zu flackern", () => {
    let state = drive(talent, flat, 600);
    const forces: number[] = [];
    for (let i = 0; i < 100; i++) {
      const next = stepTrain(talent, flat, state, power(1), STEP_S);
      forces.push(next.tractiveForceN);
      state = next;
    }
    expect(Math.max(...forces) - Math.min(...forces)).toBeLessThan(1000);
  });

  it("hat mehr Fahrwiderstand, je schneller der Zug ist", () => {
    expect(runningResistanceN(talent, 40)).toBeGreaterThan(runningResistanceN(talent, 10));
  });

  it("bleibt in der Ebene ohne Fahrbefehl stehen", () => {
    expect(drive(talent, flat, 10, 0)).toMatchObject({ positionM: 0, speedMps: 0 });
  });

  it("zählt bei teilweiser Steigung nur die Wagen, die darin liegen", () => {
    const train = freight(false);
    const full = gradeForceN(train, geislingen, 0);
    const front: GradeSection[] = [
      { startM: -10_000, gradePermille: 0 },
      { startM: -290, gradePermille: 22.5 },
    ];
    const part = gradeForceN(train, front, 0);
    expect(part).toBeGreaterThan(full * 0.4);
    expect(part).toBeLessThan(full * 0.6);
  });

  it("40 leere Wagen kommen die Geislinger Steige hinauf", () => {
    expect(drive(freight(false), geislingen, 60).positionM).toBeGreaterThan(50);
  });

  it("40 beladene Wagen schaffen sie nicht und rollen zurück", () => {
    expect(drive(freight(true), geislingen, 30).speedMps).toBeLessThan(0);
  });
});
