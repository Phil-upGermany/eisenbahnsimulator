/** Ein Testfahrer fährt die Demo-Strecke von Anfang bis Ende in der Simulation ab. */
import { describe, expect, it } from "vitest";
import { createSimulation } from "../src/app/simulation";
import { loadCabs, loadConsists, loadTracks, loadTrains, loadWagons } from "../src/data/load";
import { buildCab, buildNpcs, buildTrain, looksOfConsist } from "../src/data/toTrain";
import { routeDepth } from "../src/render/depth/projection";
import { speedLimitAt } from "../src/sim/ahead";
import { npcDirection } from "../src/sim/npc";

const track = loadTracks().find((t) => t.id === "demo-strecke")!;
const [units, wagons, consists] = [loadTrains(), loadWagons(), loadConsists()];
const npcs = buildNpcs(track, (id) => looksOfConsist(id, consists, units, wagons));
/** Bremsverzögerung, mit der der Testfahrer plant. */
const PLAN_MPS2 = 0.35;

function ride(unitId: string, wagonCount: number, random: number) {
  const unit = units.find((u) => u.id === unitId)!;
  const train = buildTrain(unit, { wagon: wagons[0]!, count: wagonCount, loaded: false });
  const lengthM = train.vehicles.reduce((sum, v) => sum + v.lengthM, 0);
  const cab = buildCab(loadCabs().find((c) => c.id === unit.cab)!);
  const simulation = createSimulation(train, track, cab, () => random, npcs);
  const goalM = track.stations[track.stations.length - 1]!.positionM;
  const depths = npcs.map((n, i) =>
    routeDepth(track.sideTracks, track.npcTrains[i]!.route, npcDirection(n)),
  );
  const events: string[] = [];
  const collisions = new Set<string>();
  const waitedAt = new Set<string>();
  let timeS = 0;
  for (; timeS < 1500 && simulation.state.positionM < goalM - 6; timeS += 0.2) {
    const { positionM, speedMps } = simulation.state;
    // Höchstens so schnell, dass jedes rote Signal, Tempolimit und das Ziel noch passt.
    const stops = track.signals.flatMap((s, i) =>
      simulation.signals[i]!.stop && s.positionM > positionM ? [s.positionM - 10] : [],
    );
    let wanted = speedLimitAt(track.speedLimits, positionM)! / 3.6;
    for (const stopM of [...stops, goalM]) {
      wanted = Math.min(wanted, Math.sqrt(2 * PLAN_MPS2 * Math.max(stopM - positionM, 0)));
    }
    for (const { startM, speedKmh } of track.speedLimits) {
      if (startM <= positionM) continue;
      wanted = Math.min(wanted, Math.sqrt((speedKmh / 3.6) ** 2 + 2 * PLAN_MPS2 * (startM - positionM)));
    }
    const lever = Math.min(Math.max((wanted - speedMps) * 0.6, -1), 1);
    simulation.command({ type: "set", lever: "drive", value: lever });
    simulation.command({ type: "set", lever: "trainBrake", value: Math.max(-lever, 0) });
    simulation.advance(0.2);
    if (simulation.waitingFor && speedMps < 0.5) waitedAt.add(simulation.waitingFor.id);
    events.push(...simulation.takeEvents().map((e) => `${e.type} ${e.signal.id}`));
    simulation.npcs.forEach(({ visible, frontM }, i) => {
      if (!visible) return;
      for (let back = 0; back <= npcs[i]!.lengthM; back += 5) {
        const x = frontM - npcDirection(npcs[i]!) * back;
        const beside = x > positionM - lengthM && x < positionM;
        if (beside && Math.abs(depths[i]!(x)) < 3) collisions.add(npcs[i]!.id);
      }
    });
  }
  return { timeS, events, collisions: [...collisions], waitedAt: [...waitedAt] };
}

describe("Fahrt über die Demo-Strecke", () => {
  it.each([
    ["Talent 2", "talent2-442-2", 0, 0],
    ["Vectron mit 10 leeren Wagen", "vectron-193", 10, 0.99],
  ] as const)("kommt mit %s ohne Zusammenstoß ans Ziel", (_name, unitId, count, random) => {
    const result = ride(unitId, count, random);
    expect(result.collisions).toEqual([]);
    expect(result.events.filter((e) => e.startsWith("passedAtStop"))).toEqual([]);
    expect(result.events).toContain("trainAhead abzweig-feldmark");
    expect(result.events).toContain("trainAhead abzweig-hafen");
    // Vor beiden Abzweigen muss man wirklich warten.
    expect(result.waitedAt).toEqual(["abzweig-feldmark", "abzweig-hafen"]);
    expect(result.timeS).toBeGreaterThan(300);
    expect(result.timeS).toBeLessThan(900);
  });
});
