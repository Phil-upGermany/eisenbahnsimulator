import { describe, expect, it } from "vitest";
import { loadTrains, loadWagons } from "../src/data/load";
import { buildTrain } from "../src/data/toTrain";
import { JOULES_PER_KWH } from "../src/sim/electric";
import { STEP_S } from "../src/sim/fixedStep";
import { createTrainState, stepTrain } from "../src/sim/step";
import type { Controls, GradeSection, Train, TrainState } from "../src/sim/types";

const unit = (id: string) => loadTrains().find((t) => t.id === id)!;
const eaos = loadWagons().find((w) => w.id === "eaos-5334")!;
const talent = buildTrain(unit("talent2-442-2"));
const freight = buildTrain(unit("vectron-193"), { wagon: eaos, count: 40, loaded: true });

const flat: GradeSection[] = [{ startM: -10_000, gradePermille: 0 }];
const slope: GradeSection[] = [{ startM: -10_000, gradePermille: 22.5 }];
const controls = (part: Partial<Controls>): Controls => ({
  throttle: 0,
  electricBrake: 0,
  pneumaticBrake: 0,
  ...part,
});

function run(train: Train, state: TrainState, c: Controls, seconds: number, profile = flat) {
  let result = stepTrain(train, profile, state, c, STEP_S);
  for (let i = 1; i < seconds / STEP_S; i++) {
    result = stepTrain(train, profile, result, c, STEP_S);
  }
  return result;
}

const stoppingDistanceM = (train: Train, c: Controls) =>
  run(train, createTrainState(train, 0, 100 / 3.6), c, 200).positionM;

describe("Bremsen", () => {
  it("Talent 2 steht aus 100 km/h nach wenigen hundert Metern", () => {
    const distance = stoppingDistanceM(talent, controls({ pneumaticBrake: 1 }));
    expect(distance).toBeGreaterThan(300);
    expect(distance).toBeLessThan(600);
  });

  it("der beladene Güterzug braucht aus 100 km/h rund einen Kilometer", () => {
    const distance = stoppingDistanceM(freight, controls({ pneumaticBrake: 1 }));
    expect(distance).toBeGreaterThan(700);
    expect(distance).toBeLessThan(1300);
  });

  it("bremst beim langen Zug vorn früher als hinten", () => {
    const after1s = run(freight, createTrainState(freight, 0, 20), controls({ pneumaticBrake: 1 }), 1);
    expect(after1s.brakeLevels[0]!).toBeGreaterThan(after1s.brakeLevels.at(-1)!);
  });

  it("schaltet beim Bremsen die Zugkraft ab", () => {
    const c = controls({ throttle: 1, electricBrake: 0.5 });
    expect(run(talent, createTrainState(talent, 0, 20), c, 1).tractiveForceN).toBe(0);
  });

  it("hält den Zug mit der Druckluftbremse in der Steigung", () => {
    const held = run(talent, createTrainState(talent), controls({ pneumaticBrake: 1 }), 20, slope);
    expect(held.speedMps).toBe(0);
  });

  it("die elektrische Bremse allein hält im Stand nicht", () => {
    const rolling = run(talent, createTrainState(talent), controls({ electricBrake: 1 }), 5, slope);
    expect(rolling.speedMps).toBeLessThan(0);
  });
});

describe("Strom und Energie", () => {
  it("der Vectron zieht bei voller Leistung einige hundert Ampere", () => {
    const train = buildTrain(unit("vectron-193"));
    const result = run(train, createTrainState(train, 0, 30), controls({ throttle: 1 }), 1);
    expect(result.currentA).toBeGreaterThan(400);
    expect(result.currentA).toBeLessThan(600);
  });

  it("zählt den Verbrauch in Kilowattstunden", () => {
    const result = run(talent, createTrainState(talent), controls({ throttle: 1 }), 60);
    expect(result.drawnJ / JOULES_PER_KWH).toBeGreaterThan(10);
    expect(result.drawnJ / JOULES_PER_KWH).toBeLessThan(60);
  });

  it("speist beim elektrischen Bremsen Energie zurück", () => {
    const result = run(talent, createTrainState(talent, 0, 30), controls({ electricBrake: 1 }), 5);
    expect(result.currentA).toBeLessThan(0);
    expect(result.recoveredJ).toBeGreaterThan(0);
  });
});
