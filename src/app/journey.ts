/**
 * Die Reise: worauf gerade gefahren wird und wohin. Der Fahrweg entsteht aus Start,
 * Richtung und Ziel und wächst mit. In der Gegenrichtung fährt man auf dem gespiegelten
 * Netz; nach außen (Karte, Bahnhöfe) zählen immer die Lagen der Streckendateien.
 */
import type { TrackFile } from "../data/schema";
import { mirrorNetwork } from "../data/mirror";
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
  type Section,
  type Turn,
} from "../data/route";
import { routeDepth, sideDepthM, sideSpan, type DepthAt } from "../data/sideTracks";
import { buildNpcs } from "../data/toTrain";
import type { VehicleLook } from "../data/toTrain";
import type { MovingTrain, ParkedTrain } from "../render/depth/depthScene";
import {
  coverScenery,
  keepSignalsFree,
  randomScenery,
  type Standing,
} from "../render/depth/landscape";
import { npcDirection, type NpcView } from "../sim/npc";
import { wrap, type RingTrain } from "../sim/ring";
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
  /** Der Zug fährt im Bild nach links (Gegenrichtung). */
  flipped: boolean;
}

/** Hinter dem Ziel ist mindestens so viel Strecke schon gebaut. */
const BEYOND_TARGET_M = 8000;
/** Kommt das Ende des Fahrwegs näher als das, wird er verlängert. */
const EXTEND_BEFORE_M = 4000;
/** So viel Strecke hinter dem Zug bleibt erhalten. */
const KEEP_BEHIND_M = 2500;
/** Näher vor einer Weiche lässt sie sich nicht mehr umstellen; im Stand geht es länger. */
const SWITCH_LOCK_M = { moving: 700, standing: 150 };
/** So nah am eigenen Zug darf beim Wenden kein anderer sein. */
const TURN_CLEARANCE_M = 100;

/**
 * Feste und zufällige Kulisse einer Strecke. Gewürfelt wird immer in der Hauptrichtung,
 * damit jeder Ort in beiden Richtungen gleich aussieht.
 */
const fixedScenery = (track: TrackFile): TrackFile["scenery"] => [
  ...track.scenery,
  ...randomScenery(track).map(({ name, ...at }) => ({ kind: name, ...at })),
];
const standing = (track: TrackFile): Standing[] => [
  ...track.scenery.map(({ kind, positionM, depthM }) => ({ name: kind, positionM, depthM })),
  ...coverScenery(track),
];

const parkedOn = (track: TrackFile, looksOf: LooksOf): ParkedTrain[] =>
  track.sideTracks.flatMap((side) =>
    side.parked.map((p) => ({
      side,
      frontM: p.frontM,
      direction: p.facing,
      looks: looksOf(p.consist),
    })),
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

/** Setzt eine gespeicherte Reise fort. Wirft, wenn sie nicht mehr zum Netz passt. */
export const resumeJourney = (
  base: Network,
  looksOf: LooksOf,
  trainLengthM: number,
  journey: SavedJourney,
  frontM: number,
) =>
  createNetworkJourney(base, looksOf, trainLengthM, {
    station: journey.startName,
    target: journey.target?.name ?? null,
    back: journey.back,
    saved: { journey, frontM },
  });

export const lengthOf = (looks: VehicleLook[]) => looks.reduce((sum, l) => sum + l.lengthM, 0);

/** Der Fahrweg eines Spielstands. Mit denselben Nummern heißen auch alle Signale gleich. */
export interface SavedJourney {
  back: boolean;
  startName: string;
  placed: { sectionId: string; no: number; startM: number }[];
  target: { name: string; positionM: number } | null;
}

export interface JourneyStart {
  station: string;
  target: string | null;
  /** Gegenrichtung: entgegen der Zählung der Streckendateien. */
  back: boolean;
  /** Nach dem Wenden: genaue Lage statt des Haltepunkts, gezählt in der neuen Richtung. */
  turned?: {
    sectionId: string;
    frontM: number;
    /** Abschnitt dahinter, falls der Zug noch hineinreicht. */
    behindId: string | undefined;
    ringM: number[];
  };
  /** Aus einem Spielstand: der Fahrweg von damals und die Lage der Zugspitze darauf. */
  saved?: { journey: SavedJourney; frontM: number };
}

/** Passt ein gespeicherter Fahrweg noch zum Netz? Strecken können sich inzwischen geändert haben. */
function restorePlaced(network: Network, { placed }: SavedJourney, frontM: number): Placed[] {
  const restored = placed.map(({ sectionId, no, startM }): Placed => {
    const section = network.sections.get(sectionId);
    if (!section) throw new Error(`Abschnitt "${sectionId}" gibt es nicht mehr`);
    return { section, no, startM };
  });
  restored.forEach((place, i) => {
    const following = restored[i + 1];
    if (!following) return;
    const leads = place.section.next.some((n) => n.to === following.section.id);
    if (!leads || Math.abs(placedEndM(place) - following.startM) > 0.01) {
      throw new Error(`Abschnitt "${place.section.id}" hat sich geändert`);
    }
  });
  const [first, last] = [restored[0]!, restored[restored.length - 1]!];
  if (frontM < first.startM || frontM > placedEndM(last)) throw new Error("Zug neben der Strecke");
  return restored;
}

export function createNetworkJourney(
  base: Network,
  looksOf: LooksOf,
  trainLengthM: number,
  begin: JourneyStart,
) {
  const { back } = begin;
  const dressed: Network = {
    ...base,
    tracks: new Map(
      [...base.tracks].map(([id, t]) => [id, { ...t, scenery: fixedScenery(t) }]),
    ),
  };
  const network = back ? mirrorNetwork(dressed) : dressed;
  /** Lage in der Streckendatei, aus der Lage in Fahrtrichtung. */
  const fileM = (positionM: number) => (back ? -positionM : positionM) || 0;
  const stations = networkStations(network);
  const find = (name: string | null) => stations.find((s) => s.station.name === name);
  const start = find(begin.station) ?? find(network.file.start)!;
  const startSection = begin.turned
    ? network.sections.get(begin.turned.sectionId)!
    : start.section;
  const ring = buildRing(network);
  const ringLooks = network.file.trains.map((t) => looksOf(t.consist));
  const ringTrains = network.file.trains.map(
    (t, i): RingTrain => ({
      id: t.id,
      name: t.name,
      lengthM: lengthOf(ringLooks[i]!),
      maxSpeedMps: t.maxSpeedKmh / 3.6,
      stopS: t.stopS,
      startM:
        begin.turned?.ringM[i] ??
        ring.offsets.get(t.section)! + t.startM - network.sections.get(t.section)!.fromM,
    }),
  );
  const decorated = new Map<string, Standing[]>();
  const leadsTo = (id: string) => (s: Section) => s.next.some((n) => n.to === id);

  // Hinter dem Start liegt der Abschnitt, aus dem man gekommen wäre.
  const before =
    network.sections.get(begin.turned?.behindId ?? "") ??
    network.file.sections.find(leadsTo(startSection.id))!;
  const startM = startSection.fromM;
  let placed: Placed[] = append(
    [{ section: before, no: 0, startM: startM - sectionLengthM(before) }],
    [startSection],
  );
  let windows: RingWindow[] = [];
  let targetStation = find(begin.target) ?? null;
  let leg!: Leg;

  /** Kulisse der Abschnitte; je Streckendatei nur einmal ausgewürfelt. */
  const sceneryOn = (place: Placed): Standing[] => {
    const { section } = place;
    const track = trackOf(network, section);
    if (!decorated.has(track.id)) decorated.set(track.id, standing(track));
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
      scenery: keepSignalsFree(placed.flatMap(sceneryOn), track.signals),
      flipped: back,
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
  function plan(frontM: number, lockM: number = SWITCH_LOCK_M.moving) {
    const here = placedAt(placed, frontM);
    const lockedM = placedEndM(here) - frontM < lockM ? placedEndM(here) : frontM;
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

  const startFrontM = begin.saved?.frontM ?? begin.turned?.frontM ?? start.station.positionM;
  if (begin.saved) {
    placed = restorePlaced(network, begin.saved.journey, startFrontM);
    leg = build(targetStation ? begin.saved.journey.target!.positionM : null);
  } else {
    if (targetStation?.station === start.station) targetStation = null;
    plan(startFrontM, 0);
  }

  const ringViews = (ringM: number[], frontM: number): NpcView[] =>
    ringM.map((m, i) => {
      const at = ringToRoute(windows, ring.line.lengthM, m, ringTrains[i]!.lengthM, frontM);
      return { visible: at !== null, frontM: at ?? 0 };
    });

  return {
    network,
    back,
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
    /** Für den Spielstand. */
    snapshot(): SavedJourney {
      return {
        back,
        startName: start.station.name,
        placed: placed.map(({ section, no, startM: at }) => ({ sectionId: section.id, no, startM: at })),
        target: leg.target && { name: leg.target.name, positionM: leg.target.positionM },
      };
    },
    /** Wählt ein neues Ziel; `null` = ohne Ziel weiterfahren. */
    setTarget(name: string | null, frontM: number, isStanding = false) {
      targetStation = find(name) ?? null;
      plan(frontM, isStanding ? SWITCH_LOCK_M.standing : SWITCH_LOCK_M.moving);
    },
    /** Ist gerade ein anderer Zug neben dem eigenen? Dann kann man nicht wenden. */
    isTrafficNear(ringM: number[], npcs: NpcView[], frontM: number): boolean {
      const lengths = [...leg.npcs, ...ringTrains].map((t) => t.lengthM);
      const directions = leg.moving.map((m) => m.direction);
      return [...npcs, ...ringViews(ringM, frontM)].some(({ visible, frontM: at }, i) => {
        const rearM = at - directions[i]! * lengths[i]!;
        return (
          visible &&
          Math.max(at, rearM) > frontM - trainLengthM - TURN_CLEARANCE_M &&
          Math.min(at, rearM) < frontM + TURN_CLEARANCE_M
        );
      });
    },
    /**
     * Dieselbe Reise in die andere Richtung: Wo das Zugende stand, ist jetzt die Spitze.
     * Die Züge auf dem Ring bleiben, wo sie sind, und fahren ebenfalls anders herum.
     */
    turned(station: string, ringM: number[], frontM: number) {
      const rear = placedAt(placed, frontM - trainLengthM);
      const front = placedAt(placed, frontM);
      return createNetworkJourney(base, looksOf, trainLengthM, {
        station,
        target: leg.target?.name ?? null,
        back: !back,
        turned: {
          sectionId: rear.section.id,
          frontM: -(frontM - trainLengthM - rear.startM + rear.section.fromM),
          behindId: front === rear ? undefined : placed[placed.indexOf(rear) + 1]!.section.id,
          ringM: ringM.map((m, i) => wrap(-(m + ringTrains[i]!.lengthM), ring.line.lengthM)),
        },
      });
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
          positionM: fileM(positionM - here.startM + here.section.fromM),
        };
      };
      const spotOnRing = (m: number): Spot => {
        const ids = network.file.ring;
        const id = ids.filter((s) => ring.offsets.get(s)! <= m).pop() ?? ids[0]!;
        const inSectionM = m - ring.offsets.get(id)!;
        return {
          sectionId: id,
          positionM: fileM(inSectionM + network.sections.get(id)!.fromM),
        };
      };
      const goalM = leg.target?.positionM ?? frontM;
      return {
        own: spotOn(frontM),
        trains: [
          ...ringM.map((m, i) => ({
            ...ringTrains[i]!,
            consist: network.file.trains[i]!.consist,
            spot: spotOnRing(m),
          })),
          ...leg.npcs.map(({ id, name }, i) => ({
            id,
            name,
            consist: leg.track.npcTrains[i]!.consist,
            spot: npcs[i]!.visible ? spotOn(npcs[i]!.frontM) : null,
          })),
        ],
        route: placed
          .filter((p) => p.startM < goalM && placedEndM(p) > frontM)
          .map((p) => ({
            sectionId: p.section.id,
            fromM: fileM(Math.max(frontM, p.startM) - p.startM + p.section.fromM),
            toM: fileM(Math.min(goalM, placedEndM(p)) - p.startM + p.section.fromM),
          })),
        target: leg.target?.name ?? null,
      };
    },
    /** Lage der Ringzüge auf dem Fahrweg. */
    ringViews,
  };
}

export type NetworkJourney = ReturnType<typeof createNetworkJourney>;
