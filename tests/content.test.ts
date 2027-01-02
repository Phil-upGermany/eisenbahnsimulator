import { describe, expect, it } from "vitest";
import { loadTrains, loadWagons } from "../src/data/load";
import { parseWagon } from "../src/data/parse";
import { buildTrain } from "../src/data/toTrain";
import { createTrainState, stepTrain } from "../src/sim/step";
import type { TrainState } from "../src/sim/types";

describe("Fahrzeugdateien", () => {
  it("sind alle gültig und haben eindeutige Kennungen", () => {
    const ids = [...loadTrains(), ...loadWagons()].map((v) => v.id);
    expect(ids).toEqual(expect.arrayContaining(["talent2-442-2", "vectron-193", "ice3-403", "eaos-5334"]));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("Talent 2 ist insgesamt 72,3 m lang", () => {
    const talent = loadTrains().find((t) => t.id === "talent2-442-2")!;
    expect(talent.carLengthsM.reduce((sum, car) => sum + car.value, 0)).toBeCloseTo(72.3);
  });

  it("ICE 3 ist rund 200 m lang und braucht von 0 auf 100 km/h etwa so lange wie das Vorbild (49 s)", () => {
    const unit = loadTrains().find((t) => t.id === "ice3-403")!;
    expect(unit.carLengthsM.reduce((sum, car) => sum + car.value, 0)).toBeCloseTo(200.3, 1);
    const train = buildTrain(unit);
    const level = [{ startM: 0, gradePermille: 0 }];
    let state: TrainState = createTrainState(train, 0);
    let timeS = 0;
    for (; state.speedMps < 100 / 3.6 && timeS < 200; timeS += 0.1) {
      state = stepTrain(train, level, state, { throttle: 1, electricBrake: 0, pneumaticBrake: 0 }, 0.1);
    }
    expect(timeS).toBeGreaterThan(38);
    expect(timeS).toBeLessThan(55);
  });

  const valid = loadWagons()[0]!;

  it("lehnt eine Zahl ohne Herkunft ab und nennt Datei und Feld", () => {
    const broken = { ...valid, lengthM: { value: 14 } };
    expect(() => parseWagon("kaputt.json", broken)).toThrow(/kaputt\.json[\s\S]*lengthM/);
  });

  it("lehnt unbekannte Quellenkürzel ab", () => {
    const broken = { ...valid, lengthM: { value: 14, source: "gibtsNicht" } };
    expect(() => parseWagon("kaputt.json", broken)).toThrow(/gibtsNicht/);
  });
});
