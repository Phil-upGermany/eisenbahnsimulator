import { describe, expect, it } from "vitest";
import { loadTracks, loadTrains } from "../src/data/load";
import { MAX_VIEW_M } from "../src/render/camera";
import {
  createProjection,
  curveDepthM,
  layerFactor,
  passViewM,
  type Curve,
  type ViewSetup,
} from "../src/render/depth/projection";
import { SCENERY } from "../src/render/pixelArt/scenery";

const left: Curve = { startM: -1000, lengthM: 3000, radiusM: 300, turn: "left" };
const right: Curve = { ...left, turn: "right" };

const setup: ViewSetup = {
  screenW: 1000,
  railY: 500,
  dropPx: 200,
  scale: 10,
  viewWidthM: 100,
  centreM: 0,
  curveStrength: 8,
  curves: [],
  grades: [{ startM: 0, gradePermille: 0 }],
};

describe("Kurven", () => {
  it("weichen beiderseits der Bildmitte gleich aus: links nach hinten, rechts nach vorn", () => {
    expect(curveDepthM([left], 0, 0)).toBe(0);
    expect(curveDepthM([left], 0, 60)).toBeCloseTo(6);
    expect(curveDepthM([left], 0, -60)).toBeCloseTo(6);
    expect(curveDepthM([right], 0, 60)).toBeCloseTo(-6);
  });

  it("wirken erst ab ihrem Anfang und laufen danach gerade weiter", () => {
    const curve: Curve = { startM: 100, lengthM: 100, radiusM: 500, turn: "left" };
    expect(curveDepthM([curve], 0, 100)).toBe(0);
    expect(curveDepthM([curve], 0, 200)).toBeCloseTo(10);
    // Nach der Kurve geradeaus: je 100 m weitere 20 m zur Seite.
    expect(curveDepthM([curve], 0, 400) - curveDepthM([curve], 0, 300)).toBeCloseTo(20);
    // Von hinten gesehen biegt dieselbe Kurve ebenfalls nach links vom Betrachter weg.
    expect(curveDepthM([curve], 300, 0)).toBeGreaterThan(0);
  });
});

describe("Darstellung mit Tiefe", () => {
  it("entspricht auf gerader Strecke der flachen Darstellung", () => {
    const point = createProjection(setup)(20, 0, 2);
    expect(point).toEqual({ x: 700, y: 480, size: 10 });
  });

  it("zeigt Zugenden in Linkskurven kleiner und höher, in Rechtskurven größer und tiefer", () => {
    const far = createProjection({ ...setup, curves: [left] })(40, 0, 0);
    const near = createProjection({ ...setup, curves: [right] })(40, 0, 0);
    expect(far.size).toBeLessThan(10);
    expect(far.y).toBeLessThan(500);
    expect(near.size).toBeGreaterThan(10);
    expect(near.y).toBeGreaterThan(500);
    expect(far.x).toBe(near.x);
  });

  it("überschlägt sich auch weit draußen nicht", () => {
    for (const curves of [[left], [right]]) {
      const project = createProjection({ ...setup, curves, curveStrength: 14, viewWidthM: 700 });
      for (const x of [-800, -200, 200, 800]) expect(project(x, -16, 0).size).toBeGreaterThan(0);
    }
  });
});

describe("Durchzoomen", () => {
  it("lässt die Kamera zuerst an den vorderen Dingen vorbei, dann am Nebengleis", () => {
    expect(passViewM(-14)).toBeGreaterThan(passViewM(-6));
    // Beim Stand (55 m Sicht) ist alles zu sehen, ganz herangezoomt (30 m) nichts davor.
    expect(passViewM(-20)).toBeLessThanOrEqual(55);
    expect(passViewM(-1)).toBeGreaterThan(30);
    expect(passViewM(6)).toBe(0);
  });
});

describe("Teststrecke", () => {
  const track = loadTracks().find((t) => t.id === "teststrecke-kurven")!;

  it("nennt nur vorhandene Züge", () => {
    const ids = loadTrains().map((u) => u.id);
    for (const side of track.sideTracks) {
      for (const parked of side.parked) expect(ids).toContain(parked.trainId);
    }
  });

  it("hat nie einen Baum oder ein Haus vor einem Signal", () => {
    const signals = track.signals.flatMap((s) =>
      s.distantPositionM === null ? [s.positionM] : [s.positionM, s.distantPositionM],
    );
    const covered: string[] = [];
    for (const thing of track.scenery.filter((t) => t.depthM < 0)) {
      const halfM = SCENERY[thing.kind].widthM / 2;
      for (let view = passViewM(thing.depthM); view <= MAX_VIEW_M; view += 2) {
        const factor = layerFactor(view, thing.depthM);
        for (const signalM of signals) {
          // Alle Kamerastellungen, in denen das Signal im Bild ist.
          for (let centre = signalM - view / 2; centre <= signalM + view / 2; centre += 0.5) {
            const gap = Math.abs((thing.positionM - centre) * factor - (signalM - centre));
            if (gap < halfM * factor + 0.8) covered.push(`${thing.kind} bei ${thing.positionM} m`);
          }
        }
      }
    }
    expect([...new Set(covered)]).toEqual([]);
  });
});
