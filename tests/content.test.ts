import { describe, expect, it } from "vitest";
import { loadTrains, loadWagons } from "../src/data/load";
import { parseWagon } from "../src/data/parse";

describe("Fahrzeugdateien", () => {
  it("sind alle gültig und haben eindeutige Kennungen", () => {
    const ids = [...loadTrains(), ...loadWagons()].map((v) => v.id);
    expect(ids).toEqual(expect.arrayContaining(["talent2-442-2", "vectron-193", "eaos-5334"]));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("Talent 2 ist insgesamt 72,3 m lang", () => {
    const talent = loadTrains().find((t) => t.id === "talent2-442-2")!;
    expect(talent.carLengthsM.reduce((sum, car) => sum + car.value, 0)).toBeCloseTo(72.3);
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
