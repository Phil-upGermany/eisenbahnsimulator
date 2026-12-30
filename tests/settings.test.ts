import { describe, expect, it } from "vitest";
import { createFpsTest, describeResult, MEASURE_S, WARMUP_S } from "../src/app/fpsTest";
import { effectiveParams, parseSettings, toStored } from "../src/storage/settings";
import { applySettings } from "../src/ui/settings";

const href = "https://example.test/spiel/?zug=vectron-193&leiste=aus";

describe("Menü übernehmen", () => {
  const values = { zug: "vectron-193", wagen: "10", leiste: "" };

  it("lädt nur neu, wenn sich Zug oder Grafik ändern", () => {
    expect(applySettings(href, values, ["wagen"], true).reload).toBe(true);
    expect(applySettings(href, values, ["leiste"], true).reload).toBe(false);
  });

  it("räumt die Adresse auf, wenn gespeichert wurde", () => {
    expect(applySettings(href, values, ["wagen"], true).href).toBe("https://example.test/spiel/");
  });

  it("merkt sich die Werte in der Adresse, wenn Speichern nicht geht", () => {
    expect(applySettings(href, values, ["wagen"], false).href).toBe(
      "https://example.test/spiel/?zug=vectron-193&wagen=10",
    );
  });
});

describe("Gespeicherte Einstellungen", () => {
  it("übersteht Speichern und Lesen ohne Standardwerte und Unbekanntes", () => {
    const stored = toStored({ zug: "vectron-193", leiste: "", quatsch: "1" });
    expect(stored).toEqual({ version: 1, values: { zug: "vectron-193" } });
    expect(parseSettings(stored)).toEqual({ zug: "vectron-193" });
  });

  it("fällt bei leerem, fremdem oder beschädigtem Inhalt auf Standardwerte zurück", () => {
    for (const raw of [undefined, null, "kaputt", { version: 99, values: { zug: "x" } }, { version: 1 }]) {
      expect(parseSettings(raw)).toEqual({});
    }
  });

  it("lässt die Adresse vorgehen", () => {
    const params = effectiveParams(
      { zug: "vectron-193", wagen: "10" },
      new URLSearchParams("wagen=40"),
    );
    expect(params.get("zug")).toBe("vectron-193");
    expect(params.get("wagen")).toBe("40");
  });
});

describe("60-FPS-Messung", () => {
  function measure(frameS: (i: number) => number) {
    const test = createFpsTest();
    for (let i = 0; i < 100_000; i++) {
      const result = test.add(frameS(i));
      if (result) return { result, frames: i + 1 };
    }
    throw new Error("kein Ergebnis");
  }

  it("besteht bei gleichmäßigen 60 Bildern und dauert Anlauf plus Messzeit", () => {
    const { result, frames } = measure(() => 1 / 60);
    expect(result.passed).toBe(true);
    expect(result.averageFps).toBeCloseTo(60);
    expect(frames / 60).toBeCloseTo(WARMUP_S + MEASURE_S, 0);
    expect(describeResult(result)).toContain("60 FPS erreicht");
  });

  it("fällt durch, wenn zu viele Bilder haken", () => {
    const { result } = measure((i) => (i % 20 === 0 ? 0.05 : 1 / 80));
    expect(result.averageFps).toBeGreaterThan(58);
    expect(result.passed).toBe(false);
    expect(result.slowestMs).toBeCloseTo(50);
  });

  it("zählt den Anlauf nicht mit", () => {
    expect(measure((i) => (i < 2 ? 0.6 : 1 / 60)).result.slowestMs).toBeLessThan(20);
  });
});
