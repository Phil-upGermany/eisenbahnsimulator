/** Testfahrer: fährt einen Fahrweg in der Simulation nach Signalen und Tempolimits ab. */
import type { NetworkJourney } from "../src/app/journey";
import { createSimulation, type RideOptions } from "../src/app/simulation";
import type { TrackFile } from "../src/data/schema";
import type { DepthAt } from "../src/data/sideTracks";
import { loadCabs, loadConsists, loadTrains, loadWagons } from "../src/data/load";
import { resolveParts, type Part } from "../src/data/formation";
import { buildCab, buildTrain, buildTrainFrom, looksOfConsist, type VehicleLook } from "../src/data/toTrain";
import { speedLimitAt } from "../src/sim/ahead";
import { npcDirection, type NpcSpec, type NpcView } from "../src/sim/npc";

const [units, wagons, consists] = [loadTrains(), loadWagons(), loadConsists()];
export const looksOf = (id: string): VehicleLook[] => looksOfConsist(id, consists, units, wagons);

/** Ein fremder Zug, dessen Abstand zum eigenen geprüft wird. */
interface Other {
  id: string;
  lengthM: number;
  direction: 1 | -1;
  depthAt: DepthAt;
}

export function drive(options: {
  unitId: string;
  wagonCount: number;
  loaded?: boolean;
  /** Zusammengestellter Zug statt `unitId` mit `wagonCount` Wagen. */
  parts?: Part[];
  random: number;
  track: TrackFile;
  npcs: NpcSpec[];
  npcDepths: DepthAt[];
  goalM: number;
  ride?: RideOptions;
  /** Weitere Züge, z. B. auf dem Ring. */
  others?: { list: Other[]; views: (ringM: number[], frontM: number) => NpcView[] };
  limitS?: number;
}) {
  const { track, npcs, goalM, others } = options;
  const unit = units.find((u) => u.id === options.unitId)!;
  const train = options.parts
    ? buildTrainFrom(resolveParts(options.parts, { units, wagons }))
    : buildTrain(unit, {
        wagon: wagons[0]!,
        count: options.wagonCount,
        loaded: options.loaded ?? false,
      });
  const lengthM = train.vehicles.reduce((sum, v) => sum + v.lengthM, 0);
  // Bremsverzögerung, Abstand zum Signal und Ansprechzeit der Bremse, mit denen er plant
  const heavy = options.loaded && options.wagonCount > 0;
  const [planMps2, marginM, lagS] = heavy ? [0.25, 30, 12] : [0.35, 10, 0];
  const cab = buildCab(loadCabs().find((c) => c.id === unit.cab)!);
  const simulation = createSimulation(train, track, cab, () => options.random, npcs, options.ride);
  const list: Other[] = [
    ...npcs.map((n, i) => ({ ...n, direction: npcDirection(n), depthAt: options.npcDepths[i]! })),
    ...(others?.list ?? []),
  ];
  const events: string[] = [];
  const collisions = new Set<string>();
  const waitedAt = new Set<string>();
  const met = new Set<string>();
  let timeS = 0;
  for (; timeS < (options.limitS ?? 1500) && simulation.state.positionM < goalM - 6; timeS += 0.2) {
    const { positionM, speedMps } = simulation.state;
    // Höchstens so schnell, dass jedes rote Signal, Tempolimit und das Ziel noch passt.
    const stops = track.signals.flatMap((s, i) =>
      simulation.signals[i]!.stop && s.positionM > positionM ? [s] : [],
    );
    let wanted = speedLimitAt(track.speedLimits, positionM)! / 3.6;
    for (const stopM of [...stops.map((s) => s.positionM - marginM), goalM]) {
      wanted = Math.min(wanted, Math.sqrt(2 * planMps2 * Math.max(stopM - positionM - speedMps * lagS, 0)));
    }
    for (const { startM, speedKmh } of track.speedLimits) {
      if (startM <= positionM) continue;
      wanted = Math.min(wanted, Math.sqrt((speedKmh / 3.6) ** 2 + 2 * planMps2 * Math.max(startM - positionM - speedMps * lagS, 0)));
    }
    // Im Stand festbremsen, sonst rollt ein langer Zug im Gefälle los.
    const lever = wanted < 0.1 ? -1 : Math.min(Math.max((wanted - speedMps) * 0.6, -1), 1);
    simulation.command({ type: "set", lever: "drive", value: lever });
    simulation.command({ type: "set", lever: "trainBrake", value: Math.max(-lever, 0) });
    simulation.advance(0.2);
    if (speedMps < 0.5 && stops[0] && stops[0].positionM - positionM < 80) waitedAt.add(stops[0].id);
    events.push(...simulation.takeEvents().map((e) => `${e.type} ${e.signal.id}`));
    const views = [...simulation.npcs, ...(others?.views(simulation.ring, positionM) ?? [])];
    views.forEach(({ visible, frontM }, i) => {
      if (!visible) return;
      const { id, lengthM: otherM, direction, depthAt } = list[i]!;
      for (let back = 0; back <= otherM; back += 5) {
        const x = frontM - direction * back;
        if (x <= positionM - lengthM || x >= positionM) continue;
        met.add(id);
        if (Math.abs(depthAt(x)) < 3) collisions.add(id);
      }
    });
  }
  return { timeS, events, collisions: [...collisions], waitedAt: [...waitedAt], met: [...met] };
}

/** Fährt eine Reise bis zu ihrem Ziel, mit allen fremden Zügen. */
export const driveJourney = (
  j: NetworkJourney,
  train: { unitId: string; wagonCount: number; random: number; parts?: Part[] },
) =>
  drive({
    ...train,
    loaded: true,
    track: j.leg.track,
    npcs: j.leg.npcs,
    npcDepths: j.leg.moving.map((m) => m.depthAt),
    goalM: j.leg.target!.positionM,
    ride: j.options,
    others: {
      list: j.ringTrains.map((t, i) => ({
        id: t.id,
        lengthM: t.lengthM,
        direction: -1,
        depthAt: j.leg.moving[j.leg.npcs.length + i]!.depthAt,
      })),
      views: j.ringViews,
    },
    limitS: 3600,
  });
