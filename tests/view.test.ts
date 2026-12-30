import { describe, expect, it } from "vitest";
import { readChoice } from "../src/app/choice";
import { createSimulation } from "../src/app/simulation";
import { loadCabs, loadTracks, loadTrains, loadWagons } from "../src/data/load";
import { buildCab, buildTrain, vehicleLooks } from "../src/data/toTrain";
import { loadGraphics } from "../src/data/load";
import { autoViewWidthM, createCamera, MAX_VIEW_M, MIN_VIEW_M } from "../src/render/camera";
import { elevationAtM } from "../src/sim/track";

const track = loadTracks()[0]!;
const units = loadTrains();
const wagons = loadWagons();
const choose = (query: string) => readChoice(new URLSearchParams(query), units, wagons);

describe("Strecke", () => {
  it("steigt zwischen den Bahnhöfen um gut 110 m", () => {
    const rise = elevationAtM(track.grades, 6000) - elevationAtM(track.grades, 0);
    expect(rise).toBeCloseTo(112.5);
    expect(elevationAtM(track.grades, -500)).toBeCloseTo(0);
  });

  it("hält den Zug am Gleisende an", () => {
    const unit = choose("").unit;
    const cab = buildCab(loadCabs().find((c) => c.id === unit.cab)!);
    const simulation = createSimulation(buildTrain(unit), { ...track, signals: [] }, cab);
    simulation.command({ type: "set", lever: "drive", value: 1 });
    for (let i = 0; i < 4000; i++) simulation.advance(0.25);
    expect(simulation.state.positionM).toBe(track.endM);
    expect(simulation.state.speedMps).toBe(0);
  });
});

describe("Zeichnungen", () => {
  it("gibt es zu jedem genannten Gebäude, mit Größenangabe", () => {
    const graphics = loadGraphics();
    for (const station of track.stations) {
      if (station.building) expect(graphics[station.building]).toMatch(/<svg[^>]+width="\d+"[^>]+height="\d+"/);
    }
  });
});

describe("Zugauswahl", () => {
  it("hängt 40 Wagen an die Lok, aber keine an den Triebzug", () => {
    expect(choose("zug=vectron-193&wagen=40").count).toBe(40);
    expect(choose("zug=talent2-442-2&wagen=40").count).toBe(0);
  });

  it("hat für jedes Fahrzeug der Physik genau ein Bild gleicher Länge", () => {
    const { unit, wagon } = choose("zug=vectron-193");
    const order = { wagon, count: 40, loaded: true };
    expect(vehicleLooks(unit, order).map((l) => l.lengthM)).toEqual(
      buildTrain(unit, order).vehicles.map((v) => v.lengthM),
    );
  });
});

describe("Kamera", () => {
  it("zoomt mit dem Tempo hinaus, aber begrenzt", () => {
    expect(autoViewWidthM(20)).toBeGreaterThan(autoViewWidthM(0));
    expect(autoViewWidthM(500)).toBe(240);
  });

  it("folgt weich und hält die Grenzen beim manuellen Zoom ein", () => {
    const camera = createCamera();
    const first = camera.update(40, 1 / 60);
    expect(first).toBeLessThan(autoViewWidthM(40) - 50);
    for (let i = 0; i < 40; i++) camera.zoomBy(2);
    expect(camera.update(0, 100)).toBeCloseTo(MAX_VIEW_M);
    for (let i = 0; i < 40; i++) camera.zoomBy(0.5);
    expect(camera.update(0, 100)).toBeCloseTo(MIN_VIEW_M);
    camera.useAuto();
    expect(camera.isAuto).toBe(true);
  });
});
