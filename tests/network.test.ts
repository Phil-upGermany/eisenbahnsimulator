import { describe, expect, it } from "vitest";
import { createNetworkJourney } from "../src/app/journey";
import { createSimulation } from "../src/app/simulation";
import { loadCabs, loadNetworks, loadTracks, loadTrains, loadWagons } from "../src/data/load";
import { buildCab, buildTrain } from "../src/data/toTrain";
import { buildNetwork, gradesBetween, networkStations, stationAfter, trackOf } from "../src/data/route";
import { sideDepthM, sideSpan } from "../src/data/sideTracks";
import { steepestPermille } from "../src/sim/climb";
import { createRingStates, isZoneBusy, stepRing, wrap } from "../src/sim/ring";
import { speedLimitAt } from "../src/sim/ahead";
import { gradePermilleAt } from "../src/sim/forces";
import { buildingPositionM, platformSpan } from "../src/data/stations";
import { elevationAtM } from "../src/sim/track";
import { factsOf, problemsOf, resolveParts } from "../src/data/formation";
import { guideTexts } from "../src/ui/guide";
import { pointAt, slice } from "../src/ui/mapGeometry";
import { mirrorNetwork } from "../src/data/mirror";
import { driveJourney, looksOf } from "./driver";

const network = buildNetwork(loadNetworks()[0]!, loadTracks());
const { file } = network;
const mirrored = mirrorNetwork(network);
const bothWays = [["Hinrichtung", network, false], ["Gegenrichtung", mirrored, true]] as const;
const journey = (station: string, target: string, trainLengthM = 80, back = false) =>
  createNetworkJourney(network, looksOf, trainLengthM, { station, target, back });
const ids = (j: ReturnType<typeof journey>) => j.placed.map((p) => p.section.id);
const names = networkStations(network).map((s) => s.station.name);

describe("Vorsignale", () => {
  it("stehen vor jedem Hauptsignal, weit genug zum Anhalten aus dem erlaubten Tempo", () => {
    for (const net of [network, mirrored]) {
      for (const section of net.file.sections) {
        const track = trackOf(net, section);
        for (const { id, positionM, distantPositionM } of track.signals) {
          expect(distantPositionM, id).not.toBeNull();
          const distanceM = positionM - distantPositionM!;
          const speedMps = speedLimitAt(track.speedLimits, distantPositionM!)! / 3.6;
          expect(distanceM, id).toBeLessThanOrEqual(1000);
          expect(speedMps ** 2 / (2 * distanceM), id).toBeLessThan(0.6);
        }
      }
    }
  });
});

describe("Netz", () => {
  it.each(bothWays)("schließt den Ring auf gleicher Höhe, auch über die Abkürzung (%s)", (_n, net) => {
    const rise = (id: string) => {
      const section = net.sections.get(id)!;
      const { grades } = trackOf(net, section);
      return elevationAtM(grades, section.toM) - elevationAtM(grades, section.fromM);
    };
    const sum = (list: string[]) => list.reduce((total, id) => total + rise(id), 0);
    expect(sum(net.file.ring)).toBeCloseTo(0, 1);
    expect(rise("talbahn")).toBeCloseTo(sum(["altenbrueck", "ost", "steige", "nord"]), 1);
  });

  it.each(bothWays)("lässt an den Grenzen kein Gleis enden, außer an echten Abzweigen (%s)", (_n, net) => {
    for (const section of net.file.sections) {
      const track = trackOf(net, section);
      for (const { to } of section.next) {
        const next = net.sections.get(to)!;
        const others = trackOf(net, next).sideTracks;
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

  it.each(bothWays)("findet von jedem Bahnhof einen Weg zu jedem anderen, ohne Sprung im Fahrweg (%s)", (_n, _net, back) => {
    for (const start of names) {
      for (const target of names) {
        if (start === target) continue;
        const { leg, placed } = journey(start, target, 80, back);
        const station = leg.track.stations.find((s) => s.positionM === leg.target!.positionM);
        expect(station?.name, `${start} → ${target}`).toBe(target);
        for (const list of [leg.track.grades, leg.track.speedLimits, leg.track.zones]) {
          for (let i = 1; i < list.length; i++) {
            expect(list[i]!.startM).toBeGreaterThan(list[i - 1]!.startM);
          }
        }
        // Das Gleis der Ringzüge läuft durch, ohne zur Seite zu springen.
        const opposite = leg.moving[leg.moving.length - 1]!.depthAt;
        const ownM = leg.track.stations[0]!.positionM;
        for (let x = ownM; x < leg.target!.positionM; x += 5) {
          if (opposite(x) < -100) continue;
          expect(Math.abs(opposite(x + 1) - opposite(x)), `Gegengleis bei ${x} m`).toBeLessThan(0.6);
        }
        expect(leg.track.endM - leg.target!.positionM).toBeGreaterThan(5000);
        expect(placed.length).toBeLessThan(14);
      }
    }
  }, 30_000);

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
  it.each(bothWays)("lässt Signale und Züge in Ruhe, die schon hinter einem liegen (%s)", (_n, _net, back) => {
    for (const start of names) {
      const target = names.find((n) => n !== start)!;
      const { leg, options } = journey(start, target, 80, back);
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

describe("Gegenrichtung", () => {
  it("zeigt denselben Ort: gleiche Abstände zwischen allen Gleisen, Gebäuden und Bahnsteigen", () => {
    for (const section of file.sections) {
      const track = trackOf(network, section);
      const back = trackOf(mirrored, mirrored.sections.get(section.id)!);
      // Tiefe des bisherigen Hauptgleises, gesehen vom neuen eigenen
      const mains = back.sideTracks.filter((s) =>
        track.back!.route.includes("haupt") ? s.id === "hauptgleis" : s.id === "gegengleis",
      );
      const mainM = (x: number) => {
        const side = mains.find((s) => -x >= sideSpan(s).fromM && -x <= sideSpan(s).toM);
        return side ? sideDepthM(side, -x) : 0;
      };
      const kept = back.sideTracks.filter((s) => !mains.includes(s));
      const shown = track.sideTracks.filter((s) => !track.back!.route.includes(s.id));
      expect(kept.length).toBe(shown.length);
      shown.forEach((side, i) => {
        const { fromM, toM } = sideSpan(side);
        for (let x = fromM; x <= toM; x += 7) {
          expect(sideDepthM(kept[i]!, -x) - mainM(x), `${side.id} bei ${x}`).toBeCloseTo(sideDepthM(side, x), 0);
        }
      });
      track.stations.forEach((station) => {
        const other = back.stations.find((s) => s.name === station.name)!;
        const x = buildingPositionM(station);
        expect(buildingPositionM(other)).toBeCloseTo(-x);
        expect(other.buildingDepthM - mainM(x)).toBeCloseTo(station.buildingDepthM);
        expect(platformSpan(other).startM).toBeCloseTo(-platformSpan(station).endM);
      });
      for (const x of [section.fromM + 50, (section.fromM + section.toM) / 2, section.toM - 50]) {
        expect(speedLimitAt(back.speedLimits, -x)).toBe(speedLimitAt(track.speedLimits, x));
        expect(gradePermilleAt(back.grades, -x)).toBeCloseTo(-gradePermilleAt(track.grades, x));
      }
    }
  });

  it("heißt nach dem nächsten Bahnhof und führt auf kurzem Weg zurück", () => {
    expect(stationAfter(network, "Rheinfurt Hbf")).toBe("Waldtal");
    expect(stationAfter(mirrored, "Rheinfurt Hbf")).toBe("Teststadt Nord");
    expect(stationAfter(mirrored, "Altenbrück Hbf")).toBe("Waldtal");
    const j = journey("Teststadt Süd", "Talmühle", 80, true);
    expect(ids(j).slice(0, 2)).toEqual(["teststadt", "talbahn"]);
    expect(j.leg.turns[0]).toMatchObject({ turn: "right", label: "Talbahn" });
    // Bergab wird bergauf: nach Amstetten sind es jetzt 21 ‰.
    expect(steepestPermille(gradesBetween(mirrored, "Teststadt Süd", "Amstetten (Württ)"))).toBe(21);
  });

  it("zeigt auf der Karte die Lage in den Streckendateien", () => {
    const j = journey("Teststadt Süd", "Talmühle", 80, true);
    const ringM = j.ringTrains.map((t) => t.startM);
    const hidden = j.leg.npcs.map(() => ({ visible: false, frontM: 0 }));
    const state = j.mapState(ringM, hidden, j.options.startM!);
    expect(state.own).toEqual({ sectionId: "teststadt", positionM: -190 });
    expect(state.route).toEqual([
      { sectionId: "teststadt", fromM: -190, toM: -700 },
      { sectionId: "talbahn", fromM: 4000, toM: 1870 },
    ]);
    const seen = state.trains.filter((t) => t.spot).map((t) => [t.id, t.spot]);
    expect(seen).toEqual(file.trains.map((t) => [t.id, { sectionId: t.section, positionM: t.startM }]));
  });

  it("wendet am Bahnsteig, ohne den Zug oder die Ringzüge auf der Karte zu versetzen", () => {
    const lengthM = 600;
    const first = journey("Altenbrück Hbf", "Geislingen (Steige)", lengthM);
    const frontM = first.options.startM!;
    const ringM = first.ringTrains.map((t) => t.startM);
    const hidden = (j: typeof first) => j.leg.npcs.map(() => ({ visible: false, frontM: 0 }));
    const second = first.turned("Altenbrück Hbf", ringM, frontM);
    expect(second.back).toBe(true);
    expect(second.leg.target?.name).toBe("Geislingen (Steige)");
    // Die neue Spitze steht, wo vorher der Schluss war.
    const turnedM = second.options.startM!;
    expect(second.mapState(ringM, hidden(second), turnedM).own).toEqual(
      first.mapState(ringM, hidden(first), frontM - lengthM).own,
    );
    // Ringzüge belegen dasselbe Stück, nur mit der Spitze am anderen Ende.
    const turnedRing = second.options.ring!.trains.map((t) => t.startM);
    const before = first.mapState(ringM, hidden(first), frontM).trains;
    second.ringTrains.forEach((train, i) => {
      const rear = second.mapState(
        turnedRing.map((m) => wrap(m + train.lengthM, second.ringLengthM)), hidden(second), turnedM,
      ).trains[i]!.spot!;
      expect(rear.sectionId).toBe(before[i]!.spot!.sectionId);
      expect(rear.positionM).toBeCloseTo(before[i]!.spot!.positionM);
    });
    const third = second.turned("Altenbrück Hbf", turnedRing, turnedM);
    expect(third.back).toBe(false);
    expect(third.options.startM).toBeCloseTo(frontM);
  });

  it("wendet nicht, solange ein anderer Zug danebensteht", () => {
    const j = journey("Rheinfurt Hbf", "Waldtal");
    const frontM = j.options.startM!;
    const gone = j.leg.npcs.map(() => ({ visible: false, frontM: 0 }));
    const at = (m: number) => j.ringTrains.map((_, i) => j.ringOffsets.get("rheinfurt")! + 1300 + (i === 0 ? m : 20000 + i));
    expect(j.isTrafficNear(at(frontM - 30), gone, frontM)).toBe(true);
    expect(j.isTrafficNear(at(frontM + 3000), gone, frontM)).toBe(false);
  });
});

describe("Testfahrten mit zusammengestellten Zügen", () => {
  const loco = { trainId: "vectron-193" };
  const wagons = (wagonId: string, count: number) => ({ wagonId, count, loaded: true });
  it.each([
    ["20 Kohlewagen mit Schiebelok über die Steige", "Altenbrück Hbf", "Amstetten (Württ)", [loco, wagons("eaos-5334", 20), loco], false],
    ["740 m langer gemischter Zug über die Talbahn", "Rheinfurt Hbf", "Teststadt Nord", [loco, loco, wagons("zacns-97", 20), wagons("laaers-4371", 5), wagons("falns-181", 15), loco], false],
    ["740 m langer gemischter Zug zurück", "Teststadt Süd", "Rheinfurt Hbf", [loco, loco, wagons("zacns-97", 20), wagons("laaers-4371", 5), wagons("falns-181", 15), loco], true],
  ] as const)("%s kommt ohne Zusammenstoß an", (_n, start, target, list, back) => {
    const parts = [...list];
    const catalog = { units: loadTrains(), wagons: loadWagons() };
    expect(problemsOf(resolveParts(parts, catalog))).toEqual([]);
    const { lengthM } = factsOf(resolveParts(parts, catalog));
    const result = driveJourney(journey(start, target, lengthM, back), {
      unitId: "vectron-193", wagonCount: 40, random: 0.99, parts,
    });
    expect(result.collisions).toEqual([]);
    expect(result.events.filter((e) => e.startsWith("passedAtStop"))).toEqual([]);
    expect(result.timeS).toBeLessThan(3000);
  });
});

describe("Testfahrten im Netz", () => {
  it.each([
    ["Kohlezug über die Talbahn", "Rheinfurt Hbf", "Teststadt Nord", "vectron-193", 40, 0.99, false],
    ["Talent 2 über die Steige", "Rheinfurt Hbf", "Amstetten (Württ)", "talent2-442-2", 0, 0, false],
    ["Talent 2 von Amstetten nach Rheinfurt", "Amstetten (Württ)", "Rheinfurt Hbf", "talent2-442-2", 0, 0.5, false],
    ["Talent 2 zurück nach Rheinfurt", "Altenbrück Hbf", "Rheinfurt Hbf", "talent2-442-2", 0, 0, true],
    ["ICE zurück über die Steige", "Teststadt Süd", "Altenbrück Hbf", "ice3-403", 0, 0.5, true],
    ["Kohlezug zurück über die Talbahn", "Teststadt Süd", "Rheinfurt Hbf", "vectron-193", 40, 0.99, true],
  ] as const)("%s kommt ohne Zusammenstoß an", (_n, start, target, unitId, wagonCount, random, back) => {
    const unit = loadTrains().find((u) => u.id === unitId)!;
    const order = { wagon: loadWagons()[0]!, count: wagonCount, loaded: true };
    const lengthM = buildTrain(unit, order).vehicles.reduce((sum, v) => sum + v.lengthM, 0);
    const result = driveJourney(journey(start, target, lengthM, back), { unitId, wagonCount, random });
    expect(result.collisions).toEqual([]);
    expect(result.events.filter((e) => e.startsWith("passedAtStop"))).toEqual([]);
    expect(result.timeS).toBeLessThan(3000);
    expect(result.met.some((id) => id.startsWith("ring-"))).toBe(true);
    // Vor den Abzweigen zwischen Rheinfurt und Altenbrück muss man wirklich warten.
    if (random === 0) {
      const junctions = back ? ["abzweig-hafen-ost@1", "abzweig-feldmark-ost@2"] : ["abzweig-feldmark@1", "abzweig-hafen@1"];
      expect(result.waitedAt).toEqual(expect.arrayContaining(junctions));
      expect(result.events).toEqual(expect.arrayContaining(junctions.map((id) => `trainAhead ${id}`)));
    }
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

  it("zweigt auf der Karte nie nach hinten ab, auch nicht in der Gegenrichtung", () => {
    for (const [, net] of bothWays) {
      for (const { id, map, next } of net.file.sections) {
        const [a, b] = map.slice(-2);
        for (const { to } of next) {
          const [c, d] = net.sections.get(to)!.map;
          const turn = Math.atan2(d![1] - c![1], d![0] - c![0]) - Math.atan2(b![1] - a![1], b![0] - a![0]);
          const degrees = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) * (180 / Math.PI);
          expect(degrees, `${id} → ${to}`).toBeLessThan(50);
        }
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
        distant: null,
      }),
    ).toEqual(["✓ Nach Talmühle · 12,3 km", "↰ Talbahn 1,2 km", "Signal Abzweig Hafen 800 m (rot)"]);
    const distant = { ...signal, kind: "distant" as const, distanceM: 250 };
    expect(guideTexts({ target: null, turn: null, signal, distant })[2]).toBe("Vorsignal Abzweig Hafen 250 m (gelb)");
    expect(guideTexts({ target: null, turn: null, signal, distant: { ...distant, distanceM: 900 } })[2]).toContain("Signal Abzweig");
    const [passed] = guideTexts({ target: { name: "Talmühle", distanceM: -110 }, turn: null, signal: null, distant: null });
    expect(passed).toBe("Talmühle überfahren: 110 m zurück");
    expect(guideTexts({ target: null, turn: null, signal: null, distant: null })[2]).toBe("kein Signal voraus");
  });
});
