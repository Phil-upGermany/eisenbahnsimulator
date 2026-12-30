import { describe, expect, it } from "vitest";
import { loadTracks, loadTrains } from "../src/data/load";
import { MAX_VIEW_M } from "../src/render/camera";
import {
  createProjection,
  curveDepthM,
  passViewM,
  sideDepthM,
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
    const point = createProjection(setup).project(20, 0, 2);
    expect(point).toEqual({ x: 700, y: 480, size: 10 });
  });

  it("zeigt die Bildränder in Linkskurven kleiner und in Rechtskurven größer", () => {
    const far = createProjection({ ...setup, curves: [left] }).project(40, 0, 0);
    const near = createProjection({ ...setup, curves: [right] }).project(40, 0, 0);
    expect(far.size).toBeLessThan(9.5);
    expect(near.size).toBeGreaterThan(10.5);
    // Längen schrumpfen mit, damit nichts gestaucht aussieht.
    expect(far.x).toBeLessThan(900);
    expect(near.x).toBeGreaterThan(900);
  });

  it("lässt jedes Gleis auch in Kurven auf einer waagerechten Linie", () => {
    for (const curves of [[left], [right]]) {
      const { project } = createProjection({ ...setup, curves });
      for (const x of [-60, -20, 30, 60]) {
        expect(project(x, 0, 0).y).toBe(500);
        expect(project(x, -8, 0).y).toBe(project(0, -8, 0).y);
      }
    }
  });

  it("wirkt am Bildrand ab 90 m Sicht gleich stark, näher heran flacher", () => {
    const edge = (viewWidthM: number) => {
      const view = { ...setup, curves: [left], viewWidthM, scale: setup.screenW / viewWidthM };
      return createProjection(view).project(viewWidthM / 2, 0, 0).size / view.scale;
    };
    expect(edge(90)).toBeCloseTo(edge(240));
    expect(edge(55)).toBeGreaterThan(edge(90));
    // Derselbe Wagen 20 m neben der Bildmitte ist bei 55 m Sicht so flach wie bei 90 m.
    const at20 = (viewWidthM: number) =>
      createProjection({ ...setup, curves: [left], viewWidthM }).project(20, 0, 0).size;
    expect(at20(55)).toBeCloseTo(at20(90), 1);
    expect(edge(700)).toBeCloseTo(edge(240));
  });

  it("kennt den sichtbaren Abschnitt: seine Enden liegen am Bildrand oder knapp außerhalb", () => {
    for (const curves of [[], [left], [right]]) {
      for (const depthM of [-18, 0, 16]) {
        for (const viewWidthM of [30, 240, 700]) {
          const scale = setup.screenW / viewWidthM;
          const view = createProjection({ ...setup, curves, viewWidthM, scale });
          const span = view.visibleSpan(depthM);
          expect(view.project(span.fromM, depthM, 0).x).toBeLessThanOrEqual(0.001);
          expect(view.project(span.toM, depthM, 0).x).toBeGreaterThanOrEqual(999.999);
        }
      }
    }
  });
});

describe("Weichen", () => {
  const side = {
    startM: 0,
    endM: 300,
    depthM: 8,
    startSwitch: { lengthM: 60, depthM: 0 },
    endSwitch: { lengthM: 40, depthM: -5 },
    parked: [],
  };

  it("führen ein Gleis am Anfang und Ende ohne Knick in ein anderes", () => {
    expect(sideDepthM(side, 0)).toBe(0);
    expect(sideDepthM(side, 30)).toBeCloseTo(4);
    expect(sideDepthM(side, 1)).toBeLessThan(0.05);
    for (const x of [60, 150, 260]) expect(sideDepthM(side, x)).toBe(8);
    expect(sideDepthM(side, 300)).toBe(-5);
  });

  it("lassen Gleise ohne Weiche gerade", () => {
    const plain = { ...side, startSwitch: undefined, endSwitch: undefined };
    for (const x of [0, 10, 300]) expect(sideDepthM(plain, x)).toBe(8);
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

  it("hat keinen Baum und kein Haus auf einem Gleis", () => {
    for (const thing of track.scenery) {
      for (const side of track.sideTracks) {
        if (thing.positionM < side.startM || thing.positionM > side.endM) continue;
        const gapM = Math.abs(sideDepthM(side, thing.positionM) + 0.7 - thing.depthM);
        expect(gapM, `${thing.kind} bei ${thing.positionM} m`).toBeGreaterThan(3);
      }
    }
  });

  it("hat nie einen Baum oder ein Haus vor einem Signal", () => {
    const signals = track.signals.flatMap((s) =>
      s.distantPositionM === null ? [s.positionM] : [s.positionM, s.distantPositionM],
    );
    const things = track.scenery.filter((t) => t.depthM < 0);
    const covered = new Set<string>();
    for (const curves of [[], track.curves]) {
      for (let view = 34; view <= MAX_VIEW_M; view = Math.ceil(view * 1.08)) {
        const standing = things.filter((t) => view >= passViewM(t.depthM));
        // Alle Kamerastellungen, in denen ein Signal im Bild ist.
        for (let centreM = track.startM; centreM <= track.endM; centreM += 1) {
          const { project, visibleSpan } = createProjection({
            ...setup,
            centreM,
            viewWidthM: view,
            scale: setup.screenW / view,
            curves,
            grades: track.grades,
          });
          const span = visibleSpan(0);
          for (const signalM of signals) {
            if (signalM < span.fromM || signalM > span.toM) continue;
            const signal = project(signalM, 0, 0);
            for (const thing of standing) {
              const p = project(thing.positionM, thing.depthM, 0);
              const gap = (SCENERY[thing.kind].widthM / 2) * p.size + 0.8 * signal.size;
              if (Math.abs(p.x - signal.x) < gap) {
                covered.add(`${thing.kind} bei ${thing.positionM} m vor Signal ${signalM}`);
              }
            }
          }
        }
      }
    }
    expect([...covered]).toEqual([]);
  });
});
