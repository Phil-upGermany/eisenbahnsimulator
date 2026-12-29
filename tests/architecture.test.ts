import { describe, expect, it } from "vitest";

const sources = import.meta.glob<string>("../src/sim/**/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("Simulation bleibt von der Darstellung getrennt", () => {
  it("findet Dateien in src/sim", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(0);
  });

  it.each(Object.entries(sources))("%s importiert nichts von außerhalb", (_file, code) => {
    const imports = [...code.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]!);
    const forbidden = imports.filter(
      (path) => path === "pixi.js" || /\/(render|ui|app|input|storage)(\/|$)/.test(path),
    );
    expect(forbidden).toEqual([]);
  });
});
