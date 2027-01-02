import { describe, expect, it } from "vitest";
import { readChoice, trainOptions, trainValue } from "../src/app/choice";
import { createSimulation } from "../src/app/simulation";
import { loadCabs, loadTracks, loadTrains, loadWagons } from "../src/data/load";
import { buildCab, buildTrain, vehicleLooks } from "../src/data/toTrain";
import { loadGraphics } from "../src/data/load";
import {
  autoViewWidthM,
  backdropScale,
  backdropX,
  cameraCentreM,
  createCamera,
  MAX_VIEW_M,
  MIN_VIEW_M,
} from "../src/render/camera";
import { elevationAtM } from "../src/sim/track";

const track = loadTracks().find((t) => t.id === "geislingen-amstetten")!;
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

  it("bietet auch Doppelstockzug, Containerzug und ICE an, mit passender Wagenzahl", () => {
    const labels = trainOptions(units, wagons).map((o) => o.label).join(" | ");
    for (const name of ["Talent 2", "ICE 3", "Kohlezug", "Containerzug", "Doppelstockzug"]) {
      expect(labels).toContain(name);
    }
    expect(choose("zug=vectron-193:sgns-60&wagen=40").count).toBe(40);
    // 40 Doppelstockwagen gibt es nicht, dann gilt die übliche Zahl.
    const doubleDeck = choose("zug=vectron-193:dbpza-780&wagen=40&ladung=beladen");
    expect([doubleDeck.wagon.id, doubleDeck.count, doubleDeck.loaded]).toEqual(["dbpza-780", 5, true]);
    expect(trainValue(doubleDeck, trainOptions(units, wagons))).toBe("vectron-193:dbpza-780");
    expect(choose("zug=gibtsnicht").unit.id).toBe("talent2-442-2");
  });

  it("hat für jedes Fahrzeug der Physik genau ein Bild gleicher Länge", () => {
    for (const { unit, wagon } of trainOptions(units, wagons)) {
      const order = wagon ? { wagon, count: wagon.usualCount, loaded: true } : undefined;
      expect(vehicleLooks(unit, order).map((l) => l.lengthM)).toEqual(
        buildTrain(unit, order).vehicles.map((v) => v.lengthM),
      );
    }
  });
});

describe("Kamera", () => {
  it("zoomt mit dem Tempo hinaus, aber begrenzt", () => {
    expect(autoViewWidthM(20)).toBeGreaterThan(autoViewWidthM(0));
    expect(autoViewWidthM(500)).toBe(240);
  });

  it("zeigt rückwärts das andere Zugende", () => {
    // Langer Zug, 100 m Sicht: vorn liegt die Spitze 25 m rechts der Mitte, hinten das Ende links.
    expect(cameraCentreM(1000, 400, 100, 1)).toBe(975);
    expect(cameraCentreM(1000, 400, 100, -1)).toBe(625);
    expect(cameraCentreM(1000, 40, 100, -1)).toBe(cameraCentreM(1000, 40, 100, 1));
  });

  it("schwenkt weich und behält den Blick in Neutralstellung", () => {
    const camera = createCamera();
    const first = camera.lookTowards(-1, 1 / 60);
    expect(first).toBeLessThan(1);
    expect(first).toBeGreaterThan(0.8);
    expect(camera.lookTowards(0, 100)).toBeCloseTo(-1);
  });

  it("verkleinert ferne Ebenen beim Herauszoomen weniger als nahe", () => {
    const far = backdropScale(400, 0.1) / backdropScale(80, 0.1);
    const near = backdropScale(400, 0.35) / backdropScale(80, 0.35);
    expect(near).toBeLessThan(far);
    expect(far).toBeLessThan(1);
  });

  it("deckt mit dem Hintergrund bei jedem Zoom die ganze Bildbreite ab", () => {
    for (const scale of [0.4, 1, 1.4]) {
      for (const scroll of [-5000, 0, 777, 123456]) {
        const x = backdropX(1400, scroll, scale, 1600);
        const width = (Math.ceil(1400 / scale / 1600) + 1) * 1600;
        expect(x).toBeLessThanOrEqual(1e-9);
        expect(x + width * scale).toBeGreaterThanOrEqual(1400);
      }
    }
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
