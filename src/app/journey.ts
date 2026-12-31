/**
 * Die Reise: worauf gerade gefahren wird und wohin. Auf einer einzelnen Strecke steht das
 * von Anfang an fest; im Netz entsteht der Fahrweg aus Start und Ziel und wächst mit.
 */
import type { TrackFile } from "../data/schema";
import {
  buildRing,
  meetingSpan,
  ringToRoute,
  ringWindows,
  zoneOnRing,
  type RingWindow,
} from "../data/ringLayout";
import {
  append,
  composeTrack,
  extend,
  networkStations,
  placedAt,
  placedEndM,
  sectionLengthM,
  shortestPath,
  trackOf,
  turnsOf,
  type Network,
  type Placed,
  type Turn,
} from "../data/route";
import { routeDepth, sideDepthM, sideSpan, type DepthAt } from "../data/sideTracks";
import { buildNpcs } from "../data/toTrain";
import type { VehicleLook } from "../data/toTrain";
import type { MovingTrain, ParkedTrain } from "../render/depth/depthScene";
import { coverScenery, randomScenery, type Standing } from "../render/depth/landscape";
import { npcDirection, type NpcView } from "../sim/npc";
import type { RingTrain } from "../sim/ring";
import type { MapState, Spot } from "../ui/mapView";
import type { Crossing, RideOptions, RideRoute } from "./simulation";

type LooksOf = (consistId: string) => VehicleLook[];

/** Alles, was Simulation und Darstellung über den Fahrweg wissen müssen. */
export interface Leg extends RideRoute {
  scenery: Standing[];
  parked: ParkedTrain[];
  /** Erst die ausgelösten Züge, dann die auf dem Ring. */
  moving: MovingTrain[];
  turns: Turn[];
  target: { name: string; positionM: number } | null;
}

/** Hinter dem Ziel ist mindestens so viel Strecke schon gebaut. */
const BEYOND_TARGET_M = 8000;
/** Kommt das Ende des Fahrwegs näher als das, wird er verlängert. */
const EXTEND_BEFORE_M = 4000;
/** So viel Strecke hinter dem Zug bleibt erhalten. */
const KEEP_BEHIND_M = 2500;
/** Näher vor einer Weiche lässt sie sich nicht mehr umstellen. */
export const SWITCH_LOCK_M = 700;

/** Feste und zufällige Kulisse einer Streckendatei. */
const decorate = (track: TrackFile): Standing[] => [
  ...track.scenery.map(({ kind, positionM, depthM }) => ({ name: kind, positionM, depthM })),
  ...randomScenery(track),
  ...coverScenery(track),
];

const parkedOn = (track: TrackFile, looksOf: LooksOf): ParkedTrain[] =>
  track.sideTracks.flatMap((side) =>
    side.parked.map((p) => ({ side, frontM: p.frontM, looks: looksOf(p.consist) })),
  );

const movingOn = (track: TrackFile, looksOf: LooksOf): MovingTrain[] =>
  track.npcTrains.map((t) => {
    const direction = npcDirection(t);
    return {
      looks: looksOf(t.consist),
      direction,
      depthAt: routeDepth(track.sideTracks, t.route, direction),
      comesInFront: track.sideTracks.some(
        (s) => t.route.includes(s.id) && s.path.some((p) => p.depthM < 0),
      ),
    };
  });

/** Fahrt auf einer einzelnen Strecke, ohne Ziel und ohne Weichen. */
export function trackLeg(track: TrackFile, looksOf: LooksOf): Leg {
  return {
    track,
    npcs: buildNpcs(track, looksOf),
    crossings: new Map(),
    scenery: decorate(track),
    parked: parkedOn(track, looksOf),
    moving: movingOn(track, looksOf),
    turns: [],
    target: null,
  };
}

export const lengthOf = (looks: VehicleLook[]) => looks.reduce((sum, l) => sum + l.lengthM, 0);

export function createNetworkJourney(
  network: Network,
  looksOf: LooksOf,
  trainLengthM: number,
  startName: string,
  targetName: string,
) {
  const stations = networkStations(network);
  const find = (name: string) => stations.find((s) => s.station.name === name);
  const start = find(startName) ?? find(network.file.start)!;
  const ring = buildRing(network);
  const ringLooks = network.file.trains.map((t) => looksOf(t.consist));
  const ringTrains = network.file.trains.map(
    (t, i): RingTrain => ({
      id: t.id,
      name: t.name,
      lengthM: lengthOf(ringLooks[i]!),
      maxSpeedMps: t.maxSpeedKmh / 3.6,
      stopS: t.stopS,
      startM: ring.offsets.get(t.section)! + t.startM - network.sections.get(t.section)!.fromM,
    }),
  );
  const decorated = new Map<string, Standing[]>();

  // Hinter dem Start liegt der Abschnitt, aus dem man gekommen wäre.
  const before = network.file.sections.find((s) => s.next.some((n) => n.to === start.section.id))!;
  const startM = start.section.fromM;
  let placed: Placed[] = append(
    [{ section: before, no: 0, startM: startM - sectionLengthM(before) }],
    [start.section],
  );
  let windows: RingWindow[] = [];
  let targetStation = find(targetName) ?? null;
  let leg: Leg;

  /** Kulisse der Abschnitte; je Streckendatei nur einmal ausgewürfelt. */
  const sceneryOn = (place: Placed): Standing[] => {
    const { section } = place;
    const track = trackOf(network, section);
    if (!decorated.has(track.id)) decorated.set(track.id, decorate(track));
    return decorated
      .get(track.id)!
      .filter((s) => s.positionM >= section.fromM && s.positionM < section.toM)
      .map((s) => ({ ...s, positionM: s.positionM - section.fromM + place.startM }));
  };

  function build(targetM: number | null): Leg {
    const { track, oppositeIds } = composeTrack(network, placed, start.station.name);
    const npcs = buildNpcs(track, looksOf);
    const moving = movingOn(track, looksOf);
    windows = ringWindows(network, ring, placed);
    const opposite = track.sideTracks.filter((s) => oppositeIds.includes(s.id));
    const oppositeDepth: DepthAt = (x) => {
      const side = opposite.find((s) => x <= sideSpan(s).toM) ?? opposite[opposite.length - 1]!;
      return sideDepthM(side, x);
    };

    const crossings = new Map<string, Crossing>();
    const secure = (owner: string, depthAt: DepthAt, fromM: number, toM: number) => {
      const span = meetingSpan(depthAt, oppositeDepth, fromM, toM);
      const zone = span && zoneOnRing(windows, ring.line.lengthM, span);
      if (zone) crossings.set(owner, { zone, clearM: span.toM });
    };
    npcs.forEach((npc, i) => {
      secure(npc.id, moving[i]!.depthAt, Math.min(npc.startM, npc.endM), Math.max(npc.startM, npc.endM));
    });
    for (const signal of track.signals) {
      if (signal.behaviour.type !== "junction") continue;
      secure(signal.id, () => 0, signal.positionM, Math.min(signal.positionM + 1500, track.endM));
    }

    return {
      track,
      npcs,
      crossings,
      scenery: placed.flatMap(sceneryOn),
      parked: parkedOn(track, looksOf),
      moving: [
        ...moving,
        ...ringLooks.map((looks) => ({
          looks,
          direction: -1 as const,
          depthAt: oppositeDepth,
          comesInFront: opposite.some((s) => s.path.some((p) => p.depthM < 0)),
        })),
      ],
      turns: turnsOf(placed),
      target:
        targetM === null || !targetStation
          ? null
          : { name: targetStation.station.name, positionM: targetM },
    };
  }

  /** Legt den Weg ab der Zugspitze neu; was schon befahren oder verschlossen ist, bleibt. */
  function plan(frontM: number) {
    const here = placedAt(placed, frontM);
    const lockedM = placedEndM(here) - frontM < SWITCH_LOCK_M ? placedEndM(here) : frontM;
    const kept = placed.filter(
      (p) => p.startM <= lockedM && placedEndM(p) > frontM - trainLengthM - KEEP_BEHIND_M,
    );
    let targetM: number | null = null;
    placed = kept;
    if (targetStation) {
      const { station, section } = targetStation;
      const positionOn = (p: Placed) => p.startM + station.positionM - section.fromM;
      let goal = kept.find((p) => p.section === section && positionOn(p) > frontM);
      if (!goal) {
        placed = append(kept, shortestPath(network, kept[kept.length - 1]!.section, section));
        goal = placed[placed.length - 1]!;
      }
      targetM = positionOn(goal);
    }
    const endM = placedEndM(placed[placed.length - 1]!);
    placed = extend(network, placed, BEYOND_TARGET_M - (endM - (targetM ?? frontM)));
    leg = build(targetM);
  }

  const startFrontM = placed[1]!.startM + start.station.positionM - start.section.fromM;
  if (targetStation?.station === start.station) targetStation = null;
  plan(startFrontM);

  return {
    network,
    stations,
    ringTrains,
    ringLengthM: ring.line.lengthM,
    ringOffsets: ring.offsets,
    startName: start.station.name,
    get leg() {
      return leg;
    },
    get placed() {
      return placed;
    },
    get options(): RideOptions {
      return {
        startM: startFrontM,
        ring: { line: ring.line, trains: ringTrains },
        crossings: leg.crossings,
      };
    },
    /** Wählt ein neues Ziel; `null` = ohne Ziel weiterfahren. */
    setTarget(name: string | null, frontM: number) {
      targetStation = name === null ? null : (find(name) ?? null);
      plan(frontM);
    },
    /** Verlängert den Fahrweg, wenn sein Ende näher kommt. */
    extendIfNeeded(frontM: number): boolean {
      if (leg.track.endM - frontM > EXTEND_BEFORE_M) return false;
      plan(frontM);
      return true;
    },
    /** Am Ziel angekommen: Der Fahrweg bleibt, nur das Ziel entfällt. */
    arrive() {
      targetStation = null;
      leg.target = null;
    },
    /** Alles für die Karte. */
    mapState(ringM: number[], npcs: NpcView[], frontM: number): MapState {
      const spotOn = (positionM: number): Spot => {
        const here = placedAt(placed, positionM);
        return {
          sectionId: here.section.id,
          positionM: positionM - here.startM + here.section.fromM,
        };
      };
      const spotOnRing = (m: number): Spot => {
        const ids = network.file.ring;
        const id = ids.filter((s) => ring.offsets.get(s)! <= m).pop() ?? ids[0]!;
        return { sectionId: id, positionM: m - ring.offsets.get(id)! + network.sections.get(id)!.fromM };
      };
      const goalM = leg.target?.positionM ?? frontM;
      return {
        own: spotOn(frontM),
        trains: [
          ...ringM.map((m, i) => ({ ...ringTrains[i]!, spot: spotOnRing(m) })),
          ...leg.npcs.map(({ id, name }, i) => ({
            id,
            name,
            spot: npcs[i]!.visible ? spotOn(npcs[i]!.frontM) : null,
          })),
        ],
        route: placed
          .filter((p) => p.startM < goalM && placedEndM(p) > frontM)
          .map((p) => ({
            sectionId: p.section.id,
            fromM: Math.max(frontM, p.startM) - p.startM + p.section.fromM,
            toM: Math.min(goalM, placedEndM(p)) - p.startM + p.section.fromM,
          })),
        target: leg.target?.name ?? null,
      };
    },
    /** Lage der Ringzüge auf dem Fahrweg. */
    ringViews(ringM: number[], frontM: number): NpcView[] {
      return ringM.map((m, i) => {
        const at = ringToRoute(windows, ring.line.lengthM, m, ringTrains[i]!.lengthM, frontM);
        return { visible: at !== null, frontM: at ?? 0 };
      });
    },
  };
}

export type NetworkJourney = ReturnType<typeof createNetworkJourney>;
