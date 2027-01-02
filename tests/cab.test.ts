import { describe, expect, it } from "vitest";
import { loadCabs, loadTracks, loadTrains } from "../src/data/load";
import { parseCab } from "../src/data/parse";
import { buildCab, buildTrain } from "../src/data/toTrain";
import { itemsAhead, speedLimitAt } from "../src/sim/ahead";
import { applyCommand, controlsFrom, createCabState, type CabCommand, type CabSpec } from "../src/sim/cab";
import { STEP_S } from "../src/sim/fixedStep";
import { hasPower, stepPantograph } from "../src/sim/pantograph";
import { createTrainState, stepTrain } from "../src/sim/step";

const cab = (id: string) => buildCab(loadCabs().find((c) => c.id === id)!);
const vectron = cab("vectron-193");
const talentCab = cab("talent2-442");
const talent = buildTrain(loadTrains().find((t) => t.id === "talent2-442-2")!);
const track = loadTracks().find((t) => t.id === "geislingen-amstetten")!;

const run = (spec: CabSpec, commands: CabCommand[], speedMps = 0) =>
  commands.reduce((s, c) => applyCommand(spec, s, c, speedMps), createCabState());
const drive = (dir: 1 | -1, fresh = true): CabCommand => ({ type: "step", lever: "drive", dir, fresh });

describe("Führerstanddateien", () => {
  it("gibt es zu jedem Fahrzeug", () => {
    const ids = loadCabs().map((c) => c.id);
    for (const train of loadTrains()) expect(ids).toContain(train.cab);
  });

  it("brauchen Fahrschalter, Zugbremse und Richtungswähler", () => {
    const file = loadCabs()[0]!;
    expect(() => parseCab("kaputt.json", { ...file, controls: [] })).toThrow(/Pflicht/);
  });

  it("unterscheiden sich in der Bedienung", () => {
    expect(vectron.directBrakeStep).not.toBeNull();
    expect(talentCab.directBrakeStep).toBeNull();
  });
});

describe("Hebel", () => {
  it("rastet beim gehaltenen Fahrschalter in Nullstellung ein", () => {
    expect(run(vectron, [drive(1), drive(-1, false), drive(-1, false)]).drive).toBe(0);
    expect(run(vectron, [drive(-1)]).drive).toBe(-0.1);
  });

  it("wechselt die Richtung nur im Stand", () => {
    const back: CabCommand = { type: "direction", value: -1 };
    expect(run(vectron, [back]).direction).toBe(-1);
    expect(run(vectron, [back], 5).direction).toBe(1);
  });

  it("löst die Schnellbremsung erst im Stand", () => {
    const on = run(vectron, [{ type: "emergency" }]);
    expect(applyCommand(vectron, on, { type: "emergency" }, 5).emergency).toBe(true);
    expect(applyCommand(vectron, on, { type: "emergency" }, 0).emergency).toBe(false);
  });

  it("bremst beim Vectron nur elektrisch, beim Talent zusätzlich mit Druckluft", () => {
    const full: CabCommand = { type: "set", lever: "drive", value: -1 };
    expect(controlsFrom(vectron, run(vectron, [full]), 20)).toMatchObject({ electricBrake: 1, pneumaticBrake: 0 });
    expect(controlsFrom(talentCab, run(talentCab, [full]), 20)).toMatchObject({ electricBrake: 1, pneumaticBrake: 0.5 });
  });

  it("hat beim Talent keine direkte Bremse", () => {
    expect(run(talentCab, [{ type: "set", lever: "directBrake", value: 1 }]).directBrake).toBe(0);
  });
});

describe("Stromabnehmer", () => {
  const lower: CabCommand = { type: "pantograph", up: false };

  it("stellt den Zug im Stand ab", () => {
    expect(run(vectron, [drive(1), { type: "afbToggle" }, lower])).toMatchObject({
      pantographUp: false,
      drive: 0,
      trainBrake: 1,
      direction: 0,
      afbOn: false,
    });
  });

  it("lässt während der Fahrt alle Hebel stehen", () => {
    const state = run(vectron, [drive(1), lower], 20);
    expect(state).toMatchObject({ pantographUp: false, drive: 0.1, trainBrake: 0, direction: 1 });
    expect(applyCommand(vectron, state, { type: "pantograph" }, 20).pantographUp).toBe(true);
  });

  it("braucht Zeit und gibt erst ganz oben Strom", () => {
    let level = 0;
    for (let s = 0; s < 4; s += STEP_S) level = stepPantograph(level, true, STEP_S);
    expect(hasPower(level)).toBe(false);
    for (let s = 0; s < 2; s += STEP_S) level = stepPantograph(level, true, STEP_S);
    expect(hasPower(level)).toBe(true);
  });

  it("nimmt Antrieb, elektrische Bremse und Verbrauch weg, die Druckluft bremst weiter", () => {
    const state = createTrainState(talent, 0, 20);
    const pull = controlsFrom(talentCab, run(talentCab, [{ type: "set", lever: "drive", value: 1 }]), 20, false);
    expect(stepTrain(talent, [], state, pull, STEP_S)).toMatchObject({
      tractiveForceN: 0,
      electricPowerW: 0,
      currentA: 0,
    });
    const brake = controlsFrom(talentCab, run(talentCab, [{ type: "set", lever: "drive", value: -1 }]), 20, false);
    expect(brake.pneumaticBrake).toBe(1);
    const braked = stepTrain(talent, [], state, brake, STEP_S);
    expect(braked.wheelPowerW).toBe(0);
  });
});

describe("Physik mit Führerstand", () => {
  it("fährt rückwärts, wenn die Richtung rückwärts ist", () => {
    let state = createTrainState(talent);
    for (let i = 0; i < 500; i++) {
      state = stepTrain(talent, [], state, { throttle: 1, electricBrake: 0, pneumaticBrake: 0, direction: -1 }, STEP_S);
    }
    expect(state.speedMps).toBeLessThan(-3);
  });

  it("hält mit AFB das Solltempo in der Steigung und im Gefälle", () => {
    for (const gradePermille of [22.5, -22.5]) {
      const profile = [{ startM: -100_000, gradePermille }];
      const cabState = { ...createCabState(), drive: 1, afbOn: true, afbTargetKmh: 60 };
      let state = createTrainState(talent, 0, 10);
      for (let i = 0; i < 120 / STEP_S; i++) {
        state = stepTrain(talent, profile, state, controlsFrom(talentCab, cabState, state.speedMps), STEP_S);
      }
      expect(Math.abs(state.speedMps * 3.6 - 60)).toBeLessThan(4);
    }
  });
});

describe("Streckenleiste", () => {
  it("nennt das Nächste zuerst, mit Entfernung", () => {
    const items = itemsAhead(track, 0, 1, 7000);
    expect(items[0]).toMatchObject({ distanceM: 400 });
    expect(items).toContainEqual({ kind: "limit", distanceM: 400, label: "70" });
    expect(items).toContainEqual({ kind: "station", distanceM: 6000, label: "Amstetten (Württ)" });
  });

  it("dreht rückwärts Blickrichtung und Neigung", () => {
    const items = itemsAhead(track, 5500, -1, 2000);
    expect(items).toContainEqual({ kind: "grade", distanceM: 100, label: "↘ 22,5 ‰" });
  });

  it("kennt die Höchstgeschwindigkeit an jeder Stelle", () => {
    expect(speedLimitAt(track.speedLimits, 1000)).toBe(70);
    expect(speedLimitAt(track.speedLimits, 6000)).toBe(100);
  });
});
