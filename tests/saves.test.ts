import { describe, expect, it } from "vitest";
import { createNetworkJourney, resumeJourney, type NetworkJourney } from "../src/app/journey";
import { createSimulation, type SavedRide } from "../src/app/simulation";
import { loadCabs, loadNetworks, loadTracks, loadTrains, loadWagons } from "../src/data/load";
import { buildNetwork } from "../src/data/route";
import { buildCab, buildTrain } from "../src/data/toTrain";
import {
  decodeSave,
  encodeSave,
  freeSlot,
  latestSlot,
  nextName,
  parseSave,
  SAVE_VERSION,
  SLOT_COUNT,
  type Save,
} from "../src/storage/saves";
import { looksOf } from "./driver";

const network = buildNetwork(loadNetworks()[0]!, loadTracks());
const unit = loadTrains().find((u) => u.id === "vectron-193")!;
const train = buildTrain(unit, { wagon: loadWagons()[0]!, count: 10, loaded: true });
const cab = buildCab(loadCabs().find((c) => c.id === unit.cab)!);
const lengthM = train.vehicles.reduce((sum, v) => sum + v.lengthM, 0);

const simulate = (j: NetworkJourney, saved?: SavedRide) =>
  createSimulation(train, j.leg.track, cab, () => 0.3, j.leg.npcs, {
    ...j.options,
    ...(saved ? { saved } : {}),
  });

/** Fährt ohne Rücksicht auf Signale los, damit sich möglichst viel ändert. */
function run(j: NetworkJourney, sim: ReturnType<typeof simulate>, seconds: number) {
  for (let t = 0; t < seconds; t += 0.1) {
    if (sim.cab.emergency && Math.abs(sim.state.speedMps) < 0.1) sim.command({ type: "emergency" });
    sim.command({ type: "set", lever: "drive", value: sim.state.speedMps < 25 ? 1 : 0 });
    const frontM = sim.advance(0.1);
    if (j.extendIfNeeded(frontM)) sim.changeRoute(j.leg);
  }
}

const asSave = (j: NetworkJourney, sim: ReturnType<typeof simulate>): Save => ({
  version: SAVE_VERSION,
  name: "Testfahrt – Äöü",
  mode: "arcade",
  savedAt: "2027-01-02T15:00:00.000Z",
  playedS: 12,
  drivenM: 3400,
  lastStation: "Rheinfurt Hbf",
  train: [{ trainId: unit.id }, { wagonId: "eaos-5334", count: 10, loaded: true }],
  network: network.file.id,
  journey: j.snapshot(),
  ride: sim.snapshot(),
});

describe("Spielstand", () => {
  it.each([
    ["kurz nach der Abfahrt", false, 60],
    ["mitten in einer Begegnung", false, 230],
    ["weit auf dem Ring", false, 900],
    ["in Gegenrichtung", true, 300],
  ])("geht nach dem Laden genauso weiter wie ohne (%s)", async (_name, back, seconds) => {
    const first = createNetworkJourney(network, looksOf, lengthM, {
      station: back ? "Altenbrück Hbf" : "Rheinfurt Hbf",
      target: back ? "Rheinfurt Hbf" : "Amstetten (Württ)",
      back,
    });
    const a = simulate(first);
    run(first, a, seconds);
    a.command({ type: "pantograph", up: false });
    run(first, a, 1);

    const { journey, ride } = await decodeSave(await encodeSave(asSave(first, a)));
    const second = resumeJourney(network, looksOf, lengthM, journey, ride.train.positionM);
    const b = simulate(second, ride);
    expect(second.leg.target).toEqual(first.leg.target);
    expect(second.leg.turns).toEqual(first.leg.turns);
    expect(b.snapshot()).toEqual(a.snapshot());
    expect(second.mapState(b.ring, b.npcs, b.state.positionM)).toMatchObject({
      own: first.mapState(a.ring, a.npcs, a.state.positionM).own,
    });

    for (const sim of [a, b]) sim.command({ type: "pantograph", up: true });
    run(first, a, 120);
    run(second, b, 120);
    const [x, y] = [a.snapshot(), b.snapshot()];
    expect(y.train.positionM).toBeCloseTo(x.train.positionM, 3);
    expect(Object.keys(y.signals)).toEqual(Object.keys(x.signals));
    for (const [id, state] of Object.entries(x.signals)) expect(y.signals[id]?.stop, id).toBe(state.stop);
    for (const [id, state] of Object.entries(x.ring)) {
      expect(y.ring[id]!.frontM, id).toBeCloseTo(state.frontM, 2);
    }
    for (const [id, state] of Object.entries(x.npcs)) {
      expect(y.npcs[id]!.phase, id).toBe(state.phase);
      expect(y.npcs[id]!.frontM, id).toBeCloseTo(state.frontM, 2);
    }
  });

  it("weist einen Fahrweg zurück, den es so nicht mehr gibt", () => {
    const j = createNetworkJourney(network, looksOf, lengthM, {
      station: "Rheinfurt Hbf",
      target: null,
      back: false,
    });
    const saved = j.snapshot();
    const resume = (placed: typeof saved.placed, frontM = j.options.startM!) =>
      resumeJourney(network, looksOf, lengthM, { ...saved, placed }, frontM);
    expect(() => resume(saved.placed)).not.toThrow();
    expect(() => resume(saved.placed.map((p) => ({ ...p, sectionId: "weg" })))).toThrow(/nicht mehr/);
    expect(() => resume(saved.placed.map((p, i) => ({ ...p, startM: p.startM + i * 5 })))).toThrow(/geändert/);
    expect(() => resume(saved.placed, 9e9)).toThrow(/neben/);
  });
});

describe("Textcode", () => {
  const j = createNetworkJourney(network, looksOf, lengthM, {
    station: "Rheinfurt Hbf",
    target: "Waldtal",
    back: false,
  });
  const save = asSave(j, simulate(j));

  it("übersteht Umbrüche vom Kopieren und bleibt kurz", async () => {
    const code = await encodeSave(save);
    expect(code.length).toBeLessThan(4000);
    expect(code).toMatch(/^EBS1:[\w-]+$/);
    const wrapped = ` ${code.slice(0, 50)}\n${code.slice(50, 200)}\r\n ${code.slice(200)}\n`;
    expect(await decodeSave(wrapped)).toEqual(save);
  });

  it("erklärt verständlich, was nicht stimmt", async () => {
    const code = await encodeSave(save);
    await expect(decodeSave("Hallo")).rejects.toThrow(/kein Spielstand/);
    await expect(decodeSave(code.slice(0, -40))).rejects.toThrow(/unvollständig/);
    await expect(decodeSave(await encodeSave({ ...save, version: 99 as never }))).rejects.toThrow(/Version/);
  });
});

describe("Alte Spielstände", () => {
  const j = createNetworkJourney(network, looksOf, lengthM, {
    station: "Rheinfurt Hbf",
    target: null,
    back: false,
  });
  const save = asSave(j, simulate(j));
  const old = (train: object) => ({ ...save, version: 1, train });

  it("aus Version 1 behalten ihren Zug", () => {
    expect(
      parseSave(old({ unitId: "vectron-193", wagonId: "eaos-5334", count: 10, loaded: true })),
    ).toEqual(save);
    expect(
      parseSave(old({ unitId: "talent2-442-2", wagonId: "eaos-5334", count: 0, loaded: false }))?.train,
    ).toEqual([{ trainId: "talent2-442-2" }]);
  });
});

describe("Spielstandplätze", () => {
  const at = (savedAt: string, name = "x") => ({ savedAt, name }) as Save;
  const empty = Array.from({ length: SLOT_COUNT }, () => null);

  it("findet den neuesten Stand und den ersten freien Platz", () => {
    expect(latestSlot(empty)).toBeNull();
    const slots = [null, at("2027-01-02T10:00:00.000Z"), at("2027-01-03T10:00:00.000Z"), null];
    expect(latestSlot(slots)).toBe(2);
    expect(freeSlot(slots)).toBe(0);
    expect(freeSlot(slots.filter(Boolean))).toBeNull();
  });

  it("vergibt Namen nicht doppelt", () => {
    expect(nextName([at("", "Arcade 1"), at("", "Arcade 3"), null], "Arcade")).toBe("Arcade 2");
  });

  it("behandelt Beschädigtes wie einen leeren Platz", () => {
    for (const raw of [undefined, null, "x", {}, { version: 1, name: "halb" }]) {
      expect(parseSave(raw)).toBeNull();
    }
  });
});
