/**
 * Fahrwege durch ein Netz. Für ein Ziel wird aus den Abschnitten des Netzes eine einzige
 * durchgehende Strecke zusammengesetzt. Physik, Signale und Darstellung brauchen dadurch
 * nichts vom Netz zu wissen: Welche Weiche wie liegt, steckt in der Reihenfolge.
 */
import type { NetworkFile, TrackFile } from "./schema";
import { MAIN_TRACK, sideDepthM, sideSpan, type SideTrack } from "./sideTracks";
import { buildingPositionM } from "./stations";

export type Section = NetworkFile["sections"][number];
export type Station = TrackFile["stations"][number];

/** Ein Abschnitt an seiner Stelle auf dem Fahrweg. */
export interface Placed {
  section: Section;
  /** Laufende Nummer seit Fahrtbeginn; unterscheidet mehrere Runden. */
  no: number;
  /** Lage seines Anfangs auf dem Fahrweg. */
  startM: number;
}

export interface Network {
  file: NetworkFile;
  tracks: Map<string, TrackFile>;
  sections: Map<string, Section>;
}

export function buildNetwork(file: NetworkFile, tracks: TrackFile[]): Network {
  const sections = new Map(file.sections.map((s) => [s.id, s]));
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const need = (what: string, id: string, known: { has(id: string): boolean }) => {
    if (!known.has(id)) throw new Error(`Netz "${file.id}" nennt unbekannten ${what} "${id}"`);
  };
  for (const section of file.sections) {
    need("Streckennamen", section.track, byId);
    for (const { to } of section.next) need("Abschnitt", to, sections);
    for (const { section: other } of section.shared) need("Abschnitt", other, sections);
  }
  const edges = (key: "next" | "back") =>
    file.sections.flatMap((s) =>
      s[key].map(({ to }) => (key === "next" ? `${s.id} → ${to}` : `${to} → ${s.id}`)),
    );
  const backEdges = edges("back");
  if (backEdges.length > 0 && edges("next").sort().join() !== backEdges.sort().join()) {
    throw new Error(`Netz "${file.id}": 'back' passt nicht zu 'next'`);
  }
  for (const id of file.ring) need("Abschnitt", id, sections);
  for (const { section } of file.trains) need("Abschnitt", section, sections);
  return { file, tracks: byId, sections };
}

export const sectionLengthM = (section: Section) => section.toM - section.fromM;
export const trackOf = (network: Network, section: Section) => network.tracks.get(section.track)!;
const within = (section: Section, x: number) => x >= section.fromM && x < section.toM;

/** Alle Bahnhöfe mit ihrem Abschnitt, in der Reihenfolge der Netzdatei. */
export function networkStations(network: Network): { station: Station; section: Section }[] {
  return network.file.sections.flatMap((section) =>
    trackOf(network, section)
      .stations.filter((s) => within(section, s.positionM))
      .map((station) => ({ station, section })),
  );
}

/**
 * Kürzester Weg vom Ende des Abschnitts `from` bis in den Abschnitt `to` (Dijkstra).
 * Führt `from` direkt wieder zu sich selbst, ist das eine ganze Runde.
 */
export function shortestPath(network: Network, from: Section, to: Section): Section[] {
  const best = new Map<string, { lengthM: number; path: Section[] }>();
  const open = [{ lengthM: 0, path: [] as Section[], last: from }];
  while (open.length > 0) {
    open.sort((a, b) => a.lengthM - b.lengthM);
    const { lengthM, path, last } = open.shift()!;
    if (path.length > 0 && last === to) return path;
    for (const { to: id } of last.next) {
      const section = network.sections.get(id)!;
      const total = lengthM + sectionLengthM(section);
      const known = best.get(id);
      if (known && known.lengthM <= total) continue;
      const next = { lengthM: total, path: [...path, section] };
      best.set(id, next);
      open.push({ ...next, last: section });
    }
  }
  throw new Error(`Von "${from.id}" führt kein Weg nach "${to.id}"`);
}

/** Hängt Abschnitte lückenlos an. */
export function append(placed: Placed[], sections: Section[]): Placed[] {
  const all = [...placed];
  for (const section of sections) {
    const last = all[all.length - 1]!;
    all.push({ section, no: last.no + 1, startM: last.startM + sectionLengthM(last.section) });
  }
  return all;
}

/** Geht ab dem letzten Abschnitt in der Hauptrichtung weiter, mindestens `extraM`. */
export function extend(network: Network, placed: Placed[], extraM: number): Placed[] {
  let all = placed;
  for (let addedM = 0; addedM < extraM; ) {
    const section = network.sections.get(all[all.length - 1]!.section.next[0]!.to)!;
    all = append(all, [section]);
    addedM += sectionLengthM(section);
  }
  return all;
}

export const placedEndM = ({ section, startM }: Placed) => startM + sectionLengthM(section);

export function placedAt(placed: Placed[], positionM: number): Placed {
  return placed.find((p) => positionM < placedEndM(p)) ?? placed[placed.length - 1]!;
}

/** Schneidet den Verlauf eines Gleises auf einen Abschnitt zu und verschiebt ihn. */
function cutPath(side: SideTrack, { section, startM }: Placed): SideTrack["path"] {
  const span = sideSpan(side);
  const fromM = Math.max(span.fromM, section.fromM);
  const toM = Math.min(span.toM, section.toM);
  const inside = side.path.filter((p) => p.positionM > fromM && p.positionM < toM);
  const ends = [fromM, toM].map((x) => ({ positionM: x, depthM: sideDepthM(side, x) }));
  return [ends[0]!, ...inside, ends[1]!].map((p) => ({
    positionM: p.positionM - section.fromM + startM,
    depthM: p.depthM,
  }));
}

/** Profil (Neigung, Tempo, Landschaft): Am Anfang gilt, was dort in der Datei gilt. */
function cutProfile<T extends { startM: number }>(profile: T[], { section, startM }: Placed): T[] {
  return profile
    .filter((p, i) => p.startM < section.toM && (profile[i + 1]?.startM ?? Infinity) > section.fromM)
    .map((p) => ({ ...p, startM: Math.max(p.startM, section.fromM) - section.fromM + startM }));
}

export const uniqueId = (id: string, no: number) => `${id}@${no}`;

/** Eine Weiche auf dem Fahrweg und wohin sie führt. */
export interface Turn {
  positionM: number;
  turn: Section["next"][number]["turn"];
  label: string;
}

/** An allen Verzweigungen des Fahrwegs: wohin es geht. */
export function turnsOf(placed: Placed[]): Turn[] {
  return placed.flatMap((p, i) => {
    const following = placed[i + 1];
    if (!following || p.section.next.length < 2) return [];
    const { turn, label } = p.section.next.find((n) => n.to === following.section.id)!;
    return [{ positionM: following.startM, turn, label }];
  });
}

export interface RouteTrack {
  track: TrackFile;
  /** Kennungen der Gleise, auf denen der Gegenverkehr fährt. */
  oppositeIds: string[];
}

/** Setzt die Abschnitte zu einer einzigen Strecke zusammen. */
export function composeTrack(network: Network, placed: Placed[], startStation: string): RouteTrack {
  const { file } = network;
  const first = placed[0]!;
  const last = placed[placed.length - 1]!;
  const track: TrackFile = {
    id: file.id,
    name: file.name,
    note: file.note,
    sources: file.sources,
    startM: first.startM,
    endM: placedEndM(last),
    groundDepthM: trackOf(network, first.section).groundDepthM,
    speedLimits: [],
    grades: [],
    signals: [],
    curves: [],
    sideTracks: [],
    npcTrains: [],
    zones: [],
    platforms: [],
    walls: [],
    scenery: [],
    stations: [],
  };
  const oppositeIds: string[] = [];
  /** Kennung in der Datei, je Abschnitt → Kennung auf dem Fahrweg. */
  const names = new Map<string, string>();

  placed.forEach((place, i) => {
    const { section, no, startM } = place;
    const data = trackOf(network, section);
    const move = startM - section.fromM;
    const following = placed[i + 1];
    if (data.groundDepthM !== track.groundDepthM) {
      throw new Error(`"${data.id}" hat eine andere groundDepthM als der Rest des Netzes`);
    }

    track.speedLimits.push(...cutProfile(data.speedLimits, place));
    track.grades.push(...cutProfile(data.grades, place));
    track.zones.push(...cutProfile(data.zones, place));
    for (const curve of data.curves) {
      const fromM = Math.max(curve.startM, section.fromM);
      const toM = Math.min(curve.startM + curve.lengthM, section.toM);
      if (toM > fromM) track.curves.push({ ...curve, startM: fromM + move, lengthM: toM - fromM });
    }
    const shifted = <T extends { startM: number; endM: number }>(list: T[]) =>
      list
        .filter((x) => within(section, x.startM))
        .map((x) => ({ ...x, startM: x.startM + move, endM: x.endM + move }));
    track.platforms.push(...shifted(data.platforms));
    track.walls.push(...shifted(data.walls));
    for (const thing of data.scenery) {
      if (!within(section, thing.positionM)) continue;
      track.scenery.push({ ...thing, positionM: thing.positionM + move });
    }
    for (const station of data.stations) {
      if (!within(section, station.positionM)) continue;
      track.stations.push({
        ...station,
        positionM: station.positionM + move,
        buildingPositionM: buildingPositionM(station) + move,
      });
    }

    for (const signal of data.signals) {
      if (!within(section, signal.positionM)) continue;
      const { behaviour } = signal;
      const atStart = data.stations.some(
        (s) => s.name === startStation && Math.abs(s.positionM - signal.positionM) < 100,
      );
      track.signals.push({
        ...signal,
        id: uniqueId(signal.id, no),
        positionM: signal.positionM + move,
        distantPositionM: signal.distantPositionM === null ? null : signal.distantPositionM + move,
        behaviour:
          behaviour.type === "train"
            ? { ...behaviour, trainId: uniqueId(behaviour.trainId, no), clearM: behaviour.clearM + move }
            : behaviour.type === "departure" && !(atStart && no <= 1)
              ? // Unterwegs zählt die Wartezeit erst ab dem Halt.
                { type: "random", chance: 1, minWaitS: behaviour.redS, maxWaitS: behaviour.redS }
              : behaviour,
      });
    }

    for (const side of data.sideTracks) {
      const span = sideSpan(side);
      if (span.fromM >= section.toM || span.toM <= section.fromM) continue;
      const path = cutPath(side, place);
      const parked = side.parked
        .filter((p) => within(section, p.frontM))
        .map((p) => ({ ...p, frontM: p.frontM + move }));
      const signals = side.signals
        .filter((s) => within(section, s.positionM))
        .map((s) => ({ ...s, positionM: s.positionM + move }));
      const [start] = path;
      // Endet an der Grenze ein Gleis in derselben Tiefe, ist es dasselbe.
      const isOpposite = side.id === file.oppositeTrack;
      const meeting = track.sideTracks.filter((other) => {
        const end = other.path[other.path.length - 1]!;
        return end.positionM === start!.positionM && Math.abs(end.depthM - start!.depthM) < 0.01;
      });
      // Wo mehrere zusammenlaufen, geht nur das Gegengleis als Gegengleis weiter.
      const before = meeting.find((other) => oppositeIds.includes(other.id) === isOpposite);
      if (before) {
        before.path.push(...path.slice(1));
        before.parked.push(...parked);
        before.signals.push(...signals);
        names.set(uniqueId(side.id, no), before.id);
        continue;
      }
      const id = uniqueId(`${side.id}${names.has(uniqueId(side.id, no)) ? "-2" : ""}`, no);
      if (!names.has(uniqueId(side.id, no))) names.set(uniqueId(side.id, no), id);
      if (isOpposite) oppositeIds.push(id);
      track.sideTracks.push({ id, path, parked, signals });
    }

    // Kreist der Gegenverkehr dauerhaft, entfallen die ausgelösten Züge auf diesem Gleis;
    // wer es nur kreuzt, fährt weiterhin.
    for (const npc of data.npcTrains) {
      const ends = [npc.route[0], npc.route[npc.route.length - 1]];
      if (!within(section, npc.triggerM) || ends.includes(file.oppositeTrack)) continue;
      const branch = section.next.find((n) => n.to === following?.section.id)?.via;
      const route = npc.route.map((id) => {
        if (id === MAIN_TRACK || id === branch) return MAIN_TRACK;
        const here = data.sideTracks.find((s) => s.id === id)!;
        const own = sideSpan(here).fromM < section.toM;
        return uniqueId(id, own ? no : no + 1);
      });
      track.npcTrains.push({
        ...npc,
        id: uniqueId(npc.id, no),
        route,
        startM: npc.startM + move,
        endM: npc.endM + move,
        triggerM: npc.triggerM + move,
      });
    }
  });
  for (const npc of track.npcTrains) npc.route = npc.route.map((id) => names.get(id) ?? id);
  // Ein Zug, dessen Weg es hier nicht ganz gibt, fährt nicht (nur am Ende des Fahrwegs möglich).
  const known = new Set([MAIN_TRACK, ...track.sideTracks.map((s) => s.id)]);
  const dropped = new Set(
    track.npcTrains.filter((n) => n.route.some((id) => !known.has(id))).map((n) => n.id),
  );
  track.npcTrains = track.npcTrains.filter((n) => !dropped.has(n.id));
  track.signals = track.signals.map((s) =>
    s.behaviour.type === "train" && dropped.has(s.behaviour.trainId)
      ? { ...s, behaviour: { type: "junction" } }
      : s,
  );
  return { track, oppositeIds };
}

/** Der nächste Bahnhof auf der Hauptrichtung, z. B. als Name der Fahrtrichtung. */
export function stationAfter(network: Network, name: string): string {
  const stations = networkStations(network);
  const here = stations.find((s) => s.station.name === name) ?? stations[0]!;
  let { section } = here;
  let afterM = here.station.positionM;
  for (;;) {
    const ahead = stations
      .filter((s) => s.section === section && s.station.positionM > afterM)
      .sort((a, b) => a.station.positionM - b.station.positionM)[0];
    if (ahead) return ahead.station.name;
    section = network.sections.get(section.next[0]!.to)!;
    afterM = -Infinity;
  }
}

/** Neigungen auf dem kürzesten Weg zwischen zwei Bahnhöfen, z. B. für die Steigungswarnung. */
export function gradesBetween(network: Network, startName: string, targetName: string) {
  const stations = networkStations(network);
  const start = stations.find((s) => s.station.name === startName);
  const target = stations.find((s) => s.station.name === targetName);
  if (!start || !target) return [];
  const from = { ...start.section, fromM: start.station.positionM };
  const to = { ...target.section, toM: target.station.positionM };
  const direct = start.section === target.section && from.fromM < to.toM;
  const sections = direct
    ? [{ ...from, toM: to.toM }]
    : [from, ...shortestPath(network, start.section, target.section).slice(0, -1), to];
  return sections.flatMap((section) =>
    cutProfile(trackOf(network, section).grades, { section, no: 0, startM: 0 }),
  );
}
