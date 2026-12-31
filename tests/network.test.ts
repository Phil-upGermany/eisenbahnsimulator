import { describe, expect, it } from "vitest";
import { createNetworkJourney } from "../src/app/journey";
import { createSimulation } from "../src/app/simulation";
import { loadCabs, loadNetworks, loadTracks, loadTrains, loadWagons } from "../src/data/load";
import { buildCab, buildTrain } from "../src/data/toTrain";
import { buildNetwork, gradesBetween, networkStations, trackOf } from "../src/data/route";
import { sideDepthM, sideSpan } from "../src/data/sideTracks";
import { steepestPermille } from "../src/sim/climb";
import { createRingStates, isZoneBusy, stepRing, wrap } from "../src/sim/ring";
import { elevationAtM } from "../src/sim/track";
import { guideTexts } from "../src/ui/guide";
import { pointAt, slice } from "../src/ui/mapGeometry";
import { drive, looksOf } from "./driver";

const network = buildNetwork(loadNetworks()[0]!, loadTracks());
const { file } = network;
const journey = (start: string, target: string, trainLengthM = 80) =>
  createNetworkJourney(network, looksOf, trainLengthM, start, target);
const ids = (j: ReturnType<typeof journey>) => j.placed.map((p) => p.section.id);
const names = networkStations(network).map((s) => s.station.name);

describe("Netz", () => {
  it("schließt den Ring auf gleicher Höhe, auch über die Abkürzung", () => {
    const rise = (id: string) => {
      const section = network.sections.get(id)!;
      const { grades } = trackOf(network, section);
      return elevationAtM(grades, section.toM) - elevationAtM(grades, section.fromM);
    };
    const sum = (list: string[]) => list.reduce((total, id) => total + rise(id), 0);
    expect(sum(file.ring)).toBeCloseTo(0, 1);
    expect(rise("talbahn")).toBeCloseTo(sum(["altenbrueck", "ost", "steige", "nord"]), 1);
  });

  it("lässt an den Grenzen kein Gleis enden, außer an echten Abzweigen", () => {
    for (const section of file.sections) {
      const track = trackOf(network, section);
      for (const { to } of section.next) {
        const next = network.sections.get(to)!;
        const others = trackOf(network, next).sideTracks;
        const reaching = track.sideTracks.filter((s) => {
          const span = sideSpan(s);
          return span.fromM < section.toM && span.toM >= section.toM;
        });
        for (const side of reaching) {
          const depthM = sideDepthM(side, section.toM);
          // Mündet genau hier in das eigene Gleis ein.
          if (depthM === 0) continue;
          const slope = sideDepthM(side, section.toM) - sideDepthM(side, section.toM - 1);
          expect(Math.abs(slope), `${side.id} schräg an der Grenze`).toBeLessThan(0.01);
          const goesOn = others.some(
            (o) =>
              sideSpan(o).fromM <= next.fromM &&
              sideSpan(o).toM > next.fromM &&
              Math.abs(sideDepthM(o, next.fromM) - depthM) < 0.01,
          );
          expect(goesOn, `${side.id}: ${section.id} → ${to}`).toBe(true);
        }
      }
    }
  });

  it("findet von jedem Bahnhof einen Weg zu jedem anderen, ohne Sprung im Fahrweg", () => {
    for (const start of names) {
      for (const target of names) {
        if (start === target) continue;
        const { leg, placed } = journey(start, target);
        const station = leg.track.stations.find((s) => s.positionM === leg.target!.positionM);
        expect(station?.name, `${start} → ${target}`).toBe(target);
        for (const list of [leg.track.grades, leg.track.speedLimits, leg.track.zones]) {
          for (let i = 1; i < list.length; i++) {
            expect(list[i]!.startM).toBeGreaterThan(list[i - 1]!.startM);
          }
        }
        expect(leg.track.endM - leg.target!.positionM).toBeGreaterThan(5000);
        expect(placed.length).toBeLessThan(14);
      }
    }
  });

  it("fährt nach Teststadt über die Talbahn, nach Geislingen über die Steige-Seite", () => {
    expect(ids(journey("Rheinfurt Hbf", "Teststadt Nord")).slice(1, 4)).toEqual([
      "rheinfurt",
      "talbahn",
      "teststadt",
    ]);
    const south = journey("Rheinfurt Hbf", "Amstetten (Württ)");
    expect(ids(south).slice(1, 5)).toEqual(["rheinfurt", "altenbrueck", "ost", "steige"]);
    expect(south.leg.turns[0]).toMatchObject({ positionM: 6430, turn: "straight" });
    expect(steepestPermille(gradesBetween(network, "Rheinfurt Hbf", "Teststadt Nord"))).toBe(6);
    expect(steepestPermille(gradesBetween(network, "Rheinfurt Hbf", "Amstetten (Württ)"))).toBe(22.5);
  });

  it("wechselt das Ziel unterwegs, ohne den Zug zu versetzen, und verlängert den Weg", () => {
    const j = journey("Rheinfurt Hbf", "Altenbrück Hbf");
    const before = j.leg;
    j.setTarget("Talmühle", 3000);
    expect(ids(j)).toContain("talbahn");
    const signalAt = (leg: typeof before, id: string) => leg.track.signals.find((s) => s.id === id)?.positionM;
    expect(signalAt(j.leg, "abzweig-hafen@1")).toBe(signalAt(before, "abzweig-hafen@1"));
    // Kurz vor der Weiche liegt sie fest.
    const late = journey("Rheinfurt Hbf", "Altenbrück Hbf");
    late.setTarget("Talmühle", 6100);
    expect(ids(late).slice(0, 2)).toEqual(["rheinfurt", "altenbrueck"]);
    expect(ids(late)).toContain("talbahn");
    const far = late.leg.track.endM;
    expect(late.extendIfNeeded(far - 3000)).toBe(true);
    expect(late.leg.track.endM).toBeGreaterThan(far);
    expect(late.leg.track.startM).toBeGreaterThan(-1301);
  });
});

describe("Gegenverkehr auf dem Ring", () => {
  const { options, ringTrains } = journey("Rheinfurt Hbf", "Teststadt Nord");
  const { line } = options.ring!;
  const gapsOk = (states: ReturnType<typeof createRingStates>) =>
    ringTrains.every((train, i) =>
      states.every(
        (other, o) => o === i || wrap(other.frontM - states[i]!.frontM, line.lengthM) >= train.lengthM,
      ),
    );

  it("kreist zwei Stunden lang, ohne dass sich Züge berühren, und hält an Bahnhöfen", () => {
    let states = createRingStates(ringTrains);
    const travelled = ringTrains.map(() => 0);
    const halts = ringTrains.map(() => 0);
    for (let t = 0; t < 7200; t += 0.25) {
      const next = stepRing(line, ringTrains, states, [], 0.25);
      next.forEach((s, i) => {
        travelled[i]! += wrap(states[i]!.frontM - s.frontM, line.lengthM);
        if (s.waitS > 0 && states[i]!.waitS === 0) halts[i]!++;
      });
      states = next;
      if (!gapsOk(states)) throw new Error(`Züge berühren sich nach ${t} s`);
    }
    for (const m of travelled) expect(m).toBeGreaterThan(line.lengthM * 2);
    ringTrains.forEach((train, i) => expect(halts[i]! > 0, train.id).toBe(train.stopS > 0));
  });

  it("bleibt vor einer gesperrten Stelle stehen und fährt danach weiter", () => {
    const train = { ...ringTrains[0]!, startM: 5000, stopS: 0 };
    const zone = { fromM: 2000, toM: 2200 };
    let states = createRingStates([train]);
    for (let t = 0; t < 400; t += 0.25) {
      expect(isZoneBusy(line, [train], states, zone) && states[0]!.frontM < 2200).toBe(false);
      states = stepRing(line, [train], states, [zone], 0.25);
    }
    expect(states[0]!.speedMps).toBeLessThan(0.1);
    expect(states[0]!.frontM).toBeGreaterThan(2200);
    expect(states[0]!.frontM).toBeLessThan(2300);
    for (let t = 0; t < 120; t += 0.25) states = stepRing(line, [train], states, [], 0.25);
    expect(states[0]!.frontM).toBeLessThan(2000);
  });
});

describe("Start mitten im Netz", () => {
  it("lässt Signale und Züge in Ruhe, die schon hinter einem liegen", () => {
    for (const start of names) {
      const { leg, options } = journey(start, "Rheinfurt Hbf");
      const cab = buildCab(loadCabs()[0]!);
      const train = buildTrain(loadTrains()[0]!, { wagon: loadWagons()[0]!, count: 0, loaded: false });
      const simulation = createSimulation(train, leg.track, cab, () => 0, leg.npcs, options);
      simulation.command({ type: "set", lever: "trainBrake", value: 1 });
      for (let t = 0; t < 60; t += 0.2) simulation.advance(0.2);
      for (const { signal } of simulation.takeEvents()) {
        expect(signal.positionM, `${start}: ${signal.id}`).toBeGreaterThan(options.startM!);
      }
    }
  });
});

describe("Testfahrten im Netz", () => {
  it.each([
    ["über die Talbahn, 40 beladene Wagen", "Rheinfurt Hbf", "Teststadt Nord", "vectron-193", 40, 0.99, "einfahrt-dreieck@2"],
    ["über die Steige, Talent 2", "Rheinfurt Hbf", "Amstetten (Württ)", "talent2-442-2", 0, 0, "abzweig-talbahn@1"],
    ["von Amstetten nach Rheinfurt", "Amstetten (Württ)", "Rheinfurt Hbf", "talent2-442-2", 0, 0.5, "einfahrt-rheinfurt@4"],
  ] as const)("kommt %s ohne Zusammenstoß an", (_n, start, target, unitId, wagonCount, random, passed) => {
    const lengthM = unitId === "vectron-193" ? 19 + wagonCount * 15.74 : 73;
    const j = journey(start, target, lengthM);
    const { leg } = j;
    const signal = leg.track.signals.find((s) => s.id === passed)!;
    expect(signal, passed).toBeDefined();
    const result = drive({
      unitId,
      wagonCount,
      loaded: true,
      random,
      track: leg.track,
      npcs: leg.npcs,
      npcDepths: leg.moving.map((m) => m.depthAt),
      goalM: leg.target!.positionM,
      ride: j.options,
      others: {
        list: j.ringTrains.map((t, i) => ({
          id: t.id,
          lengthM: t.lengthM,
          direction: -1,
          depthAt: leg.moving[leg.npcs.length + i]!.depthAt,
        })),
        views: j.ringViews,
      },
      limitS: 3600,
    });
    expect(result.collisions).toEqual([]);
    expect(result.events.filter((e) => e.startsWith("passedAtStop"))).toEqual([]);
    expect(result.timeS).toBeLessThan(3000);
    expect(result.met.some((id) => id.startsWith("ring-"))).toBe(true);
  }, 30_000);
});

describe("Karte und Wegweiser", () => {
  it("liegt auf der Karte an jeder Weiche Ende an Anfang", () => {
    for (const section of file.sections) {
      for (const { to } of section.next) {
        expect(network.sections.get(to)!.map[0], `${section.id} → ${to}`).toEqual(section.map[section.map.length - 1]);
      }
    }
  });

  it("schneidet den Weg an den richtigen Stellen aus", () => {
    const line = [[0, 0], [10, 0], [10, 30]] as const;
    expect(pointAt(line, 0)).toEqual([0, 0]);
    expect(pointAt(line, 0.5)).toEqual([10, 10]);
    expect(pointAt(line, 1)).toEqual([10, 30]);
    expect(slice(line, 0.125, 0.5)).toEqual([[5, 0], [10, 0], [10, 10]]);
  });

  it("zeigt den eigenen Zug, alle Ringzüge und den Weg bis zum Ziel", () => {
    const j = journey("Rheinfurt Hbf", "Talmühle");
    const ringM = j.ringTrains.map((t) => t.startM);
    const hidden = j.leg.npcs.map(() => ({ visible: false, frontM: 0 }));
    const state = j.mapState(ringM, hidden, 5000);
    expect(state.own).toEqual({ sectionId: "rheinfurt", positionM: 5000 });
    expect(state.route).toEqual([
      { sectionId: "rheinfurt", fromM: 5000, toM: 6430 },
      { sectionId: "talbahn", fromM: 0, toM: 2000 },
    ]);
    const seen = state.trains.filter((t) => t.spot).map((t) => [t.id, t.spot]);
    expect(seen).toEqual(file.trains.map((t) => [t.id, { sectionId: t.section, positionM: t.startM }]));
    j.arrive();
    expect(j.mapState(ringM, hidden, 5000).target).toBeNull();
  });

  it("nennt Ziel, Weiche und Signal", () => {
    const signal = { kind: "signal" as const, aspect: "stop" as const, distanceM: 804, label: "Abzweig Hafen" };
    expect(
      guideTexts({
        target: { name: "Talmühle", distanceM: 12340 },
        turn: { turn: "left", label: "Talbahn", distanceM: 1240 },
        signal,
      }),
    ).toEqual(["✓ Nach Talmühle · 12,3 km", "↰ Talbahn 1,2 km", "Signal Abzweig Hafen 800 m (rot)"]);
    const [passed] = guideTexts({ target: { name: "Talmühle", distanceM: -110 }, turn: null, signal: null });
    expect(passed).toBe("Talmühle überfahren: 110 m zurück");
    expect(guideTexts({ target: undefined, turn: null, signal: null })).toEqual(["", "", "kein Signal voraus"]);
  });
});
