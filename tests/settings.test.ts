import { describe, expect, it } from "vitest";
import { applySettings } from "../src/ui/settings";

const href = "https://example.test/spiel/?zug=vectron-193&leiste=aus";

describe("Menü übernehmen", () => {
  it("lädt nur neu, wenn sich Zug oder Grafik ändern", () => {
    expect(applySettings(href, { wagen: "10", ladung: "beladen" })).toMatchObject({ reload: true });
    expect(applySettings(href, { fps: "aus" })).toMatchObject({ reload: false });
  });

  it("fasst alle Änderungen zusammen und entfernt Standardwerte", () => {
    const { href: next } = applySettings(href, { wagen: "10", leiste: "" });
    expect(next).toBe("https://example.test/spiel/?zug=vectron-193&wagen=10");
  });
});
