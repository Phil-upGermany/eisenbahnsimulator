import { Texture } from "pixi.js";
import { describe, expect, it } from "vitest";
import { loadConsists, loadNetworks, loadTracks, loadTrains, loadWagons } from "../src/data/load";
import { looksOfConsist } from "../src/data/toTrain";
import { MAX_VIEW_M } from "../src/render/camera";
import { routeDepth, sideDepthM, sideSpan } from "../src/data/sideTracks";
import {
  createProjection,
  curveDepthM,
  passViewM,
  type Curve,
  type ViewSetup,
} from "../src/render/depth/projection";
import { createNetworkJourney } from "../src/app/journey";
import { mirrorTrack } from "../src/data/mirror";
import { buildNetwork } from "../src/data/route";
import { looksOf } from "./driver";
import { coverScenery } from "../src/render/depth/landscape";
import { createStripMesh } from "../src/render/depth/stripMesh";
import { npcDirection } from "../src/sim/npc";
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

describe("Weitere Gleise", () => {
  const at = (...points: [number, number][]) => ({
    path: points.map(([positionM, depthM]) => ({ positionM, depthM })),
  });
  const side = (id: string, ...points: [number, number][]) => ({
    id,
    ...at(...points),
    parked: [],
    signals: [],
  });

  it("gehen ohne Knick von einer Tiefe in die andere über", () => {
    const loop = at([0, 0], [60, 8], [260, 8], [300, -5]);
    expect(sideDepthM(loop, -50)).toBe(0);
    expect(sideDepthM(loop, 30)).toBeCloseTo(4);
    expect(sideDepthM(loop, 1)).toBeLessThan(0.05);
    for (const x of [60, 150, 260]) expect(sideDepthM(loop, x)).toBe(8);
    expect(sideDepthM(loop, 400)).toBe(-5);
  });

  it("bilden Fahrwege: von links kommen, auf dem eigenen Gleis fahren, nach rechts abzweigen", () => {
    const sides = [side("von-links", [0, 50], [300, 0]), side("nach-rechts", [500, 0], [700, -60])];
    const depth = routeDepth(sides, ["von-links", "haupt", "nach-rechts"], 1);
    expect(depth(-100)).toBe(50);
    expect(depth(400)).toBe(0);
    expect(depth(900)).toBe(-60);
    // Beginnt der Weg auf dem eigenen Gleis, bleibt er davor auch dort.
    expect(routeDepth(sides, ["haupt", "nach-rechts"], 1)(-100)).toBe(0);
  });

  it("nehmen am Abzweig das kürzere Gleis", () => {
    const sides = [side("durchgehend", [0, 5], [1000, 5]), side("abzweig", [600, 5], [700, 12])];
    expect(routeDepth(sides, ["durchgehend", "abzweig"], 1)(690)).toBeGreaterThan(11);
    expect(routeDepth(sides, ["durchgehend"], 1)(690)).toBe(5);
  });
});

describe("Wagen", () => {
  it("bleiben zwischen ihren Enden gerade, geknickt wird nur an der Kupplung", () => {
    const strip = createStripMesh(Texture.EMPTY, 26, 4);
    const [left, right] = [{ x: 0, y: 100, size: 10 }, { x: 200, y: 80, size: 8 }];
    strip.update(left, right, () => 0);
    const v = strip.mesh.vertices;
    for (let i = 0; i < v.length; i += 4) {
      const part = v[i]! / 200;
      expect(v[i + 1]).toBeCloseTo(100 - 20 * part, 3);
      expect(v[i + 3]).toBeCloseTo(60 - 12 * part, 3);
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

const tracks = loadTracks();

describe.each(
  tracks.flatMap((t) => [[t.name, t] as const, [`${t.name} (Gegenrichtung)`, mirrorTrack(t)] as const]),
)("%s", (_name, track) => {
  it("nennt nur vorhandene Züge", () => {
    const [units, wagons] = [loadTrains(), loadWagons()];
    const consists = loadConsists();
    const used = [
      ...track.sideTracks.flatMap((s) => s.parked.map((p) => p.consist)),
      ...track.npcTrains.map((n) => n.consist),
    ];
    for (const id of used) {
      expect(looksOfConsist(id, consists, units, wagons).length, id).toBeGreaterThan(0);
    }
  });

  it("lässt fahrende Züge nie von einem Gleis aufs andere springen", () => {
    for (const npc of track.npcTrains) {
      const depth = routeDepth(track.sideTracks, npc.route, npcDirection(npc));
      const [lowM, highM] = [Math.min(npc.startM, npc.endM), Math.max(npc.startM, npc.endM)];
      for (let x = lowM - 300; x < highM + 300; x++) {
        expect(Math.abs(depth(x + 1) - depth(x)), `${npc.id} bei ${x} m`).toBeLessThan(0.6);
      }
    }
  });

  it("stellt keinen Zug vor einen, der am Bahnsteig hält", () => {
    const [units, wagons, consists] = [loadTrains(), loadWagons(), loadConsists()];
    for (const { name, positionM } of track.stations) {
      for (const side of track.sideTracks) {
        for (const { consist, frontM, facing } of side.parked) {
          if (sideDepthM(side, frontM) > 0) continue;
          const lengthM = looksOfConsist(consist, consists, units, wagons).reduce((sum, l) => sum + l.lengthM, 0);
          const ends = [frontM, frontM - facing * lengthM];
          // So viel Platz braucht ein Talent 2.
          const inFront = Math.max(...ends) > positionM - 75 && Math.min(...ends) < positionM;
          expect(inFront, `${consist} auf ${side.id} vor ${name}`).toBe(false);
        }
      }
    }
  });

  it("gibt jedes gesperrte Signal wieder frei", () => {
    for (const { behaviour, name } of track.signals) {
      if (behaviour.type !== "train") continue;
      const npc = track.npcTrains.find((n) => n.id === behaviour.trainId);
      expect(npc, name).toBeDefined();
      expect((npc!.endM - behaviour.clearM) * npcDirection(npc!)).toBeGreaterThanOrEqual(0);
    }
  });

  it("zeigt nie ein offenes Gleisende: vorn unter dem Bild, hinten verdeckt", () => {
    const covers = coverScenery(track);
    const ends = track.sideTracks.flatMap((s) => [s.path[0]!, s.path[s.path.length - 1]!]);
    for (const { positionM, depthM } of ends) {
      if (depthM < -20) {
        // Auch ganz herausgezoomt und auf einem flachen Handybildschirm
        const railY = 220 - 28;
        const { project } = createProjection({
          ...setup, railY, dropPx: railY * 0.8, viewWidthM: MAX_VIEW_M, scale: 900 / MAX_VIEW_M,
        });
        expect(project(0, depthM, 0).y, `bei ${positionM} m`).toBeGreaterThan(220);
      }
    }
    for (const side of track.sideTracks) {
      const { fromM, toM } = sideSpan(side);
      for (let x = fromM; x <= toM; x++) {
        // Von der Bodenkante bis dahin, wo auch ein Zug ganz versunken ist
        const beyondM = sideDepthM(side, x) - track.groundDepthM;
        if (beyondM < 0 || beyondM > 10.5) continue;
        const hidden = covers.some((c) => Math.abs(c.positionM - x) <= SCENERY[c.name].widthM / 2);
        expect(hidden, `${side.id} bei ${x} m`).toBe(true);
      }
    }
  });

  it("hat keinen Baum und kein Haus auf einem Gleis", () => {
    const placed = track.scenery.map(({ kind, ...at }) => ({ name: kind, ...at }));
    for (const thing of [...placed, ...coverScenery(track)]) {
      for (const side of track.sideTracks) {
        const { fromM, toM } = sideSpan(side);
        if (thing.positionM < fromM || thing.positionM > toM) continue;
        const gapM = Math.abs(sideDepthM(side, thing.positionM) + 0.7 - thing.depthM);
        expect(gapM, `${thing.name} bei ${thing.positionM} m`).toBeGreaterThan(3);
      }
    }
  });

});

describe("Signale", () => {
  const network = buildNetwork(loadNetworks()[0]!, tracks);
  // Zusammen führen diese Fahrten in beiden Richtungen über alle Strecken.
  const rides = [
    ["Rheinfurt Hbf", "Teststadt Nord", false],
    ["Altenbrück Hbf", "Teststadt Süd", false],
    ["Teststadt Nord", "Talmühle", true],
    ["Teststadt Süd", "Altenbrück Hbf", true],
  ] as const;

  it.each(rides)("verdeckt nie ein Baum oder Haus: %s – %s", (station, target, back) => {
    const { leg } = createNetworkJourney(network, looksOf, 80, { station, target, back });
    const { track } = leg;
    const signals = track.signals.flatMap((s) =>
      s.distantPositionM === null ? [s.positionM] : [s.positionM, s.distantPositionM],
    );
    const covered = new Set<string>();
    for (const signalM of signals) {
      if (signalM > leg.target!.positionM + 100) continue;
      // Was weiter weg steht, kommt auch bei größter Sicht nicht davor.
      const near = leg.scenery.filter((t) => t.depthM < 0 && Math.abs(t.positionM - signalM) < 90);
      if (near.length === 0) continue;
      for (const curves of [[], track.curves]) {
        for (let view = 34; view <= MAX_VIEW_M; view = Math.ceil(view * 1.12)) {
          const shown = near.filter((t) => view >= passViewM(t.depthM));
          const reachM = view * 1.2;
          for (let centreM = signalM - reachM; centreM <= signalM + reachM; centreM += Math.max(view / 60, 1)) {
            const { project, visibleSpan } = createProjection({
              ...setup, centreM, viewWidthM: view, scale: setup.screenW / view, curves, grades: track.grades,
            });
            const span = visibleSpan(0);
            if (signalM < span.fromM || signalM > span.toM) continue;
            const signal = project(signalM, 0, 0);
            for (const thing of shown) {
              const p = project(thing.positionM, thing.depthM, 0);
              const gap = (SCENERY[thing.name].widthM / 2) * p.size + 0.8 * signal.size;
              if (Math.abs(p.x - signal.x) < gap) {
                covered.add(`${thing.name} bei ${thing.positionM} m vor Signal ${signalM}`);
              }
            }
          }
        }
      }
    }
    expect([...covered]).toEqual([]);
    // Auf dem GitHub-Rechner dauert das deutlich länger als am PC.
  }, 30_000);

  it("stehen in beiden Richtungen noch Bäume im Vordergrund", () => {
    for (const [station, target, back] of rides) {
      const { scenery } = createNetworkJourney(network, looksOf, 80, { station, target, back }).leg;
      expect(scenery.filter((t) => t.depthM < 0).length).toBeGreaterThan(50);
    }
  });
});

describe("Gegenrichtung im Bild", () => {
  it("zeigt alles seitenverkehrt, aber gleich groß und gleich hoch", () => {
    const view = { ...setup, curves: [left] };
    for (const [x, depthM] of [[-30, 0], [20, 8], [45, -12]] as const) {
      const normal = createProjection(view).project(x, depthM, 2);
      const flipped = createProjection({ ...view, flipped: true }).project(x, depthM, 2);
      expect(flipped.x).toBeCloseTo(setup.screenW - normal.x);
      expect([flipped.y, flipped.size]).toEqual([normal.y, normal.size]);
    }
  });
});
