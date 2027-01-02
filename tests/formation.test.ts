import { describe, expect, it } from "vitest";
import { DEFAULT_TRAIN, readParts } from "../src/app/choice";
import { climbWarning } from "../src/app/climbWarning";
import {
  factsOf,
  MAX_FREIGHT_M,
  nameOf,
  parsePartsCode,
  partsCode,
  problemsOf,
  resolveParts,
  tidyParts,
  tooShortPlatforms,
  turnParts,
  type Part,
} from "../src/data/formation";
import { loadConsists, loadTracks, loadTrains, loadWagons } from "../src/data/load";
import { buildTrainFrom, looksFrom } from "../src/data/toTrain";
import { draftOf, isAllowed, moveGroup, partsOf, withGroup, withUnit, withWagons } from "../src/data/trainDraft";
import { parseOwnTrains, toStoredTrains } from "../src/storage/ownTrains";

const catalog = { units: loadTrains(), wagons: loadWagons() };
const resolve = (parts: Part[]) => resolveParts(parts, catalog);
const loco: Part = { trainId: "vectron-193" };
const talent: Part = { trainId: "talent2-442-2" };
const ice: Part = { trainId: "ice3-403" };
const coal = (count: number, loaded = true): Part => ({ wagonId: "eaos-5334", count, loaded });
const tanks = (count: number): Part => ({ wagonId: "zacns-97", count, loaded: true });
const coaches = (count: number): Part => ({ wagonId: "dbpza-780", count, loaded: false });
const problems = (...parts: Part[]) => problemsOf(resolve(parts)).join(" ");

describe("Regeln für Züge", () => {
  it("erlauben alle fertigen Züge", () => {
    for (const { id, vehicles } of loadConsists()) expect(problemsOf(resolve(vehicles)), id).toEqual([]);
  });

  it("lassen Loks vorn und hinten zu, aber nicht dazwischen und nicht zu viele", () => {
    expect(problems(loco, loco, coal(10), tanks(5), loco)).toBe("");
    expect(problems(loco, coal(5), loco, coal(5))).toContain("nur vorn und hinten");
    expect(problems(loco, loco, loco, coal(5))).toContain("Höchstens 2 Loks vorn");
    expect(problems(coal(5), loco)).toContain("Vorn muss ein Triebfahrzeug");
  });

  it("kuppeln nur gleiche Triebzüge, und die ohne Wagen", () => {
    expect(problems(talent, talent, talent, talent)).toBe("");
    expect(problems(talent, talent, talent, talent, talent)).toContain("Höchstens 4");
    expect(problems(ice, ice)).toBe("");
    expect(problems(ice, ice, ice)).toContain("Höchstens 2");
    expect(problems(talent, ice)).toContain("Nur gleiche");
    expect(problems(talent, coaches(1))).toContain("keine Wagen");
  });

  it("trennen Güter und Fahrgäste und begrenzen die Länge", () => {
    expect(problems(loco, coaches(2), coal(2))).toContain("nicht in einem Zug");
    expect(problems(loco, coal(60))).toContain("höchstens 740 m");
    expect(problems(loco, coaches(16))).toContain("höchstens 400 m");
  });

  it("warnen nur Reisezüge vor zu kurzen Bahnsteigen", () => {
    const stations = loadTracks().flatMap((t) => t.stations);
    const names = (...parts: Part[]) => tooShortPlatforms(resolve(parts), stations).map((s) => s.name);
    expect(names(talent)).toEqual([]);
    expect(names(ice)).toEqual(["Waldtal", "Talmühle"]);
    expect(names(ice, ice)).toHaveLength(stations.length);
    expect(names(loco, coal(40))).toEqual([]);
  });
});

describe("Gemischte Züge in der Physik", () => {
  it("haben für jedes Fahrzeug genau ein Bild gleicher Länge", () => {
    for (const { vehicles } of loadConsists()) {
      const parts = resolve(vehicles);
      expect(looksFrom(parts).map((l) => l.lengthM)).toEqual(
        buildTrainFrom(parts).vehicles.map((v) => v.lengthM),
      );
    }
  });

  it("addieren die Loks und richten sich nach dem langsamsten Wagen", () => {
    const one = buildTrainFrom(resolve([loco, coal(10)]));
    const two = buildTrainFrom(resolve([loco, coal(10), loco]));
    expect(two.traction.startingForceN).toBe(2 * one.traction.startingForceN);
    expect(two.traction.maxPowerW).toBe(2 * one.traction.maxPowerW);
    expect(two.supply.auxiliaryPowerW).toBe(2 * one.supply.auxiliaryPowerW);
    const fast = buildTrainFrom(resolve([loco, { wagonId: "sgns-60", count: 2, loaded: true }]));
    expect(fast.traction.maxSpeedMps * 3.6).toBeCloseTo(120);
    const mixed = buildTrainFrom(resolve([loco, { wagonId: "sgns-60", count: 2, loaded: true }, coal(1)]));
    expect(mixed.traction.maxSpeedMps * 3.6).toBeCloseTo(100);
  });

  it("zählen Länge, Plätze und Ladung", () => {
    const facts = factsOf(resolve([loco, coal(4), coal(6, false)]));
    expect(facts).toMatchObject({ category: "freight", wagonCount: 10, seats: 0 });
    expect(facts.cargoT).toBeCloseTo(4 * 57.5);
    expect(facts.cargoCapacityT).toBeCloseTo(10 * 57.5);
    expect(factsOf(resolve([talent, talent])).seats).toBe(470);
  });

  it("raten bei der Steige zu einer Schiebelok oder weniger Wagen", () => {
    const steep = [{ startM: 0, gradePermille: 22.5 }];
    expect(climbWarning(resolve([loco, coal(10)]), steep)).toBe("");
    const heavy = climbWarning(resolve([loco, coal(20)]), steep);
    expect(heavy).toContain("Mit einer weiteren Lok hinten geht es.");
    expect(heavy).toMatch(/etwa 1\d Wagen/);
    expect(climbWarning(resolve([loco, coal(20), loco]), steep)).toBe("");
  });
});

describe("Wenden", () => {
  it("wechselt bei Loks an beiden Enden nur den Führerstand", () => {
    expect(turnParts([loco, loco, coal(3), tanks(2), loco])).toEqual([loco, tanks(2), coal(3), loco, loco]);
  });

  it("setzt sonst die Lok um, und die Wagen stehen in umgekehrter Reihe", () => {
    expect(turnParts([loco, coal(3), tanks(2)])).toEqual([loco, tanks(2), coal(3)]);
    expect(turnParts([talent, talent])).toEqual([talent, talent]);
    expect(turnParts([loco])).toEqual([loco]);
  });
});

describe("Zusammenstellen", () => {
  it("zerlegt jeden fertigen Zug und setzt ihn wieder gleich zusammen", () => {
    for (const { vehicles } of loadConsists()) expect(partsOf(draftOf(vehicles))).toEqual(vehicles);
  });

  it("hängt gleiche Wagen an dieselbe Gruppe und bleibt in der erlaubten Länge", () => {
    let draft = draftOf([loco]);
    draft = withWagons(draft, "eaos-5334", 5, catalog);
    draft = withWagons(draft, "eaos-5334", 5, catalog);
    draft = withWagons(draft, "zacns-97", 5, catalog);
    expect(draft.groups.map((g) => g.count)).toEqual([10, 5]);
    while (isAllowed(withWagons(draft, "zacns-97", 5, catalog), catalog)) {
      draft = withWagons(draft, "zacns-97", 5, catalog);
    }
    const { lengthM } = factsOf(resolve(partsOf(draft)));
    expect(lengthM).toBeLessThanOrEqual(MAX_FREIGHT_M + 1);
    expect(lengthM).toBeGreaterThan(MAX_FREIGHT_M - 17);
  });

  it("tauscht, verschiebt und entfernt", () => {
    const draft = draftOf([loco, coal(3), tanks(2)]);
    expect(moveGroup(draft, 0, 1).groups.map((g) => g.wagonId)).toEqual(["zacns-97", "eaos-5334"]);
    expect(withGroup(draft, 0, { count: 0 }).groups).toHaveLength(1);
    expect(partsOf(withUnit(draft, "ice3-403", catalog))).toEqual([ice]);
    expect(partsOf(withUnit(draftOf([talent, talent]), "vectron-193", catalog))).toEqual([loco]);
  });

  it("fasst gleiche Gruppen zusammen", () => {
    expect(tidyParts([loco, coal(3), coal(0), coal(2), coal(1, false)])).toEqual([loco, coal(5), coal(1, false)]);
  });
});

describe("Zug in Adresse und Speicher", () => {
  const read = (query: string) => readParts(new URLSearchParams(query), catalog);

  it("übersteht die Kurzschrift", () => {
    const parts = [loco, coal(12), tanks(3), coal(2, false), loco];
    expect(parsePartsCode(partsCode(parts))).toEqual(parts);
    expect(read(`zug=${encodeURIComponent(partsCode(parts))}`)).toEqual(parts);
  });

  it("versteht auch die frühere Schreibweise", () => {
    expect(read("zug=vectron-193:sgns-60&wagen=20&ladung=beladen")).toEqual([
      loco,
      { wagonId: "sgns-60", count: 20, loaded: true },
    ]);
    expect(read("zug=vectron-193&wagen=10")).toEqual([loco, coal(10, false)]);
    expect(read("zug=ice3-403&wagen=0")).toEqual([ice]);
  });

  it("fällt bei Unbekanntem und Unerlaubtem auf den Standardzug zurück", () => {
    for (const query of ["", "zug=gibtsnicht", "zug=vectron-193,99xeaos-5334", "zug=3xeaos-5334"]) {
      expect(read(query)).toEqual(DEFAULT_TRAIN);
    }
  });

  it("merkt sich eigene Züge", () => {
    const trains = [{ name: "Mein Zug", parts: [loco, coal(3)] }];
    expect(parseOwnTrains(toStoredTrains(trains))).toEqual(trains);
    expect(parseOwnTrains({ version: 1, trains: [{ name: "", parts: [] }] })).toEqual([]);
  });

  it("nennt den Zug beim Namen", () => {
    expect(nameOf(resolve([loco, coal(20), loco]))).toBe("Kohlezug mit 2 × Vectron (BR 193), 20 Wagen");
    expect(nameOf(resolve([loco, coal(2), tanks(3)]))).toContain("Gemischter Güterzug");
    expect(nameOf(resolve([ice, ice]))).toMatch(/^2 × /);
  });
});
