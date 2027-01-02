import { describe, expect, it } from "vitest";
import { createSimulation } from "../src/app/simulation";
import { loadCabs, loadTracks, loadTrains } from "../src/data/load";
import { buildCab, buildTrain } from "../src/data/toTrain";
import { createNpcStates, hasPassed, stepNpcs, type NpcSpec } from "../src/sim/npc";

const spec: NpcSpec = {
  id: "ice",
  name: "ICE",
  lengthM: 200,
  startM: 0,
  endM: 1000,
  speedMps: 40,
  triggerM: 500,
  delayS: 2,
  waiting: false,
};

function run(one: NpcSpec, playerM: number, seconds: number) {
  let states = createNpcStates([one]);
  for (let t = 0; t < seconds; t += 0.1) states = stepNpcs([one], states, playerM, 0.1);
  return states[0]!;
}

describe("Fremde Züge", () => {
  it("fahren erst los, wenn der eigene Zug die Stelle erreicht hat", () => {
    expect(run(spec, 499, 30).phase).toBe("waiting");
    expect(run(spec, 500, 1).phase).toBe("waiting");
    const moving = run(spec, 500, 12);
    expect(moving.phase).toBe("running");
    expect(moving.frontM).toBeGreaterThan(380);
    expect(moving.frontM).toBeLessThan(420);
  });

  it("sind mit dem letzten Wagen vorbei, auch in der Gegenrichtung", () => {
    const state = run(spec, 500, 12);
    expect(hasPassed(spec, state, 150)).toBe(true);
    expect(hasPassed(spec, state, 250)).toBe(false);
    const back = { ...spec, startM: 1000, endM: 0 };
    const coming = run(back, 500, 12);
    expect(coming.frontM).toBeCloseTo(1000 - state.frontM);
    expect(hasPassed(back, coming, 850)).toBe(true);
    expect(hasPassed(back, coming, 750)).toBe(false);
  });

  it("verschwinden, sobald der Zugschluss das Ende erreicht", () => {
    expect(run(spec, 500, 60).phase).toBe("gone");
  });

  it("fahren aus dem Stand an, wenn sie vorher gewartet haben", () => {
    expect(run({ ...spec, waiting: true, delayS: 0 }, 500, 10).speedMps).toBeCloseTo(6, 0);
  });
});

describe("Signal vor einem kreuzenden Zug", () => {
  const talent = loadTrains().find((t) => t.id === "talent2-442-2")!;
  const cab = buildCab(loadCabs().find((c) => c.id === talent.cab)!);
  const track = {
    ...loadTracks().find((t) => t.id === "geislingen-amstetten")!,
    signals: [
      {
        id: "abzweig",
        name: "Abzweig",
        trackNo: 1,
        positionM: 100,
        distantPositionM: null,
        behaviour: { type: "train" as const, trainId: "ice", clearM: 300 },
      },
    ],
  };

  it("bleibt rot, bis der Zug vorbei ist, und meldet beides", () => {
    // Der eigene Zug steht am Start und löst den anderen sofort aus.
    const npc = { ...spec, triggerM: -1000, delayS: 0 };
    const simulation = createSimulation(buildTrain(talent), track, cab, () => 0, [npc]);
    const events: string[] = [];
    let greenAfterS = 0;
    for (let t = 0; t < 40; t += 0.05) {
      simulation.advance(0.05);
      events.push(...simulation.takeEvents().map((e) => e.type));
      if (t > 1 && t < 5) expect(simulation.waitingFor?.id).toBe("abzweig");
      if (!greenAfterS && !simulation.signals[0]!.stop) greenAfterS = t;
    }
    // 300 m und die eigene Länge von 200 m mit 40 m/s
    expect(greenAfterS).toBeCloseTo(12.5, 0);
    expect(events).toEqual(["trainAhead", "signalCleared"]);
    expect(simulation.waitingFor).toBeUndefined();
  });
});
