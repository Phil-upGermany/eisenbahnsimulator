import { describe, expect, it } from "vitest";
import { createSimulation } from "../src/app/simulation";
import { loadCabs, loadTracks, loadTrains, loadWagons } from "../src/data/load";
import { buildCab, buildTrain } from "../src/data/toTrain";
import { signalsAhead } from "../src/sim/ahead";
import { canClimb, maxWagons, steepestPermille } from "../src/sim/climb";
import { createSignalStates, stepSignals } from "../src/sim/signals";
import { describeHalt, haltAt } from "../src/sim/stations";

const track = loadTracks().find((t) => t.id === "geislingen-amstetten")!;
const unit = (id: string) => loadTrains().find((t) => t.id === id)!;
const eaos = loadWagons()[0]!;
const talent = unit("talent2-442-2");
const vectron = unit("vectron-193");
const cab = buildCab(loadCabs().find((c) => c.id === talent.cab)!);
const block = track.signals.findIndex((s) => s.id === "block-steige");

const simulate = (random: number) => createSimulation(buildTrain(talent), track, cab, () => random);
const run = (simulation: ReturnType<typeof simulate>, seconds: number) => {
  for (let i = 0; i < seconds * 4; i++) simulation.advance(0.25);
};

describe("Signale", () => {
  it("stellt das Ausfahrsignal nach der Wartezeit auf Fahrt", () => {
    const simulation = simulate(0.9);
    expect(simulation.signals[0]!.stop).toBe(true);
    run(simulation, 9);
    expect(simulation.signals[0]!.stop).toBe(false);
    expect(simulation.takeEvents().map((e) => e.type)).toEqual(["signalCleared"]);
  });

  it("bremst zwangsweise, wenn der Zug an Halt vorbeifährt", () => {
    const simulation = simulate(0.9);
    simulation.command({ type: "set", lever: "drive", value: 1 });
    run(simulation, 30);
    expect(simulation.takeEvents()[0]).toMatchObject({ type: "passedAtStop" });
    expect(simulation.cab.emergency).toBe(true);
    expect(simulation.state.speedMps).toBe(0);
  });

  it("zeigt mal Halt, mal Fahrt", () => {
    expect(createSignalStates(track.signals, () => 0.1)[block]!.stop).toBe(true);
    expect(createSignalStates(track.signals, () => 0.9)[block]!.stop).toBe(false);
  });

  it("zählt die Wartezeit nur, während der Zug davor steht", () => {
    const states = createSignalStates(track.signals, () => 0);
    const after = (frontM: number, standing: boolean) =>
      stepSignals(track.signals, states, frontM, standing, 100)[block]!.stop;
    expect(after(2500, false)).toBe(true);
    expect(after(1000, true)).toBe(true);
    expect(after(2500, true)).toBe(false);
  });

  it("verrät die Stellung erst ab dem Vorsignal", () => {
    const states = createSignalStates(track.signals, () => 0);
    const aspect = (frontM: number) => signalsAhead(track.signals, states, frontM)[0]!.aspect;
    expect(aspect(100)).toBe("unknown");
    expect(aspect(2100)).toBe("stop");
  });
});

describe("Halten", () => {
  it("meldet Lage zum Haltepunkt und überstehende Länge", () => {
    const halt = haltAt(track.stations, 5990, 72)!;
    expect(describeHalt(halt)).toBe("Halt in Amstetten (Württ): 10 m vor dem Haltepunkt, ganz am Bahnsteig");
    expect(haltAt(track.stations, 6000, 300)!.outsideM).toBeCloseTo(90);
    expect(haltAt(track.stations, 3000, 72)).toBeNull();
  });
});

describe("Steigungswarnung", () => {
  const steepest = steepestPermille(track.grades);
  const freight = (count: number) => buildTrain(vectron, { wagon: eaos, count, loaded: true });

  it("erkennt, dass 40 beladene Wagen zu schwer sind", () => {
    expect(canClimb(freight(40), steepest)).toBe(false);
    expect(canClimb(freight(10), steepest)).toBe(true);
    expect(canClimb(buildTrain(talent), steepest)).toBe(true);
  });

  it("nennt eine Wagenzahl, mit der es gerade noch geht", () => {
    const most = maxWagons(freight, steepest);
    expect(most).toBeGreaterThan(10);
    expect(most).toBeLessThan(20);
    expect(canClimb(freight(most + 1), steepest)).toBe(false);
  });
});
