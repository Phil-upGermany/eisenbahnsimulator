/**
 * Gegenrichtung. Aus einer Strecke entsteht dieselbe Strecke, wie sie ein Zug der anderen
 * Richtung erlebt: Die Lage zählt wieder in Fahrtrichtung aufwärts (x wird zu −x), und
 * die Tiefe zählt ab seinem Gleis. Physik, Signale und Züge brauchen dadurch nichts von
 * der Richtung zu wissen; nur das Bild zeigt alles seitenverkehrt, sodass jeder Ort
 * aussieht wie vorher und der Zug nach links fährt.
 */
import type { NetworkFile, TrackFile } from "./schema";
import { buildNetwork, type Network } from "./route";
import { MAIN_TRACK, routeDepth, sideSpan, sideDepthM, type DepthAt, type SideTrack } from "./sideTracks";
import { buildingPositionM, PLATFORM_AHEAD_M } from "./stations";

/** Übliche Kennung des Gleises für die Gegenrichtung. */
export const OPPOSITE_TRACK = "gegengleis";

/** Abstand der Stützstellen, wo sich beide Gleise zugleich verschieben. */
const SAMPLE_M = 10;

const negative = (x: number) => (x === 0 ? 0 : -x);

/** Profil (Neigung, Tempo, Landschaft): Ein Abschnitt beginnt jetzt, wo er vorher endete. */
function mirrorProfile<T extends { startM: number }>(profile: T[], endM: number): T[] {
  return profile.map((p, i) => ({ ...p, startM: negative(profile[i + 1]?.startM ?? endM) })).reverse();
}

const mirrorSpan = <T extends { startM: number; endM: number }>(x: T): T => ({
  ...x,
  startM: negative(x.endM),
  endM: negative(x.startM),
});

/** Zeigt das Signal der anderen Richtung im Bild Halt? */
const looksRed = ({ behaviour }: TrackFile["signals"][number]) =>
  behaviour.type !== "random" || behaviour.chance >= 1;

type Picture = SideTrack["signals"][number];
const pictures = (signals: TrackFile["signals"]): Picture[] =>
  signals.map((s) => ({ positionM: s.positionM, stop: looksRed(s) }));

/** Stellt die Signale der Gegenrichtung als Bild an ihr Gleis. */
export function withOpposingSignals(track: TrackFile): TrackFile {
  const { back } = track;
  if (!back) return track;
  const signals = pictures(back.signals);
  return {
    ...track,
    sideTracks: track.sideTracks.map((side) => {
      if (!back.route.includes(side.id)) return side;
      const { fromM, toM } = sideSpan(side);
      const own = signals.filter((s) => s.positionM >= fromM && s.positionM <= toM);
      return { ...side, signals: [...side.signals, ...own] };
    }),
  };
}

export function mirrorTrack(track: TrackFile, oppositeId = OPPOSITE_TRACK): TrackFile {
  const { back } = track;
  if (!back) throw new Error(`"${track.id}" hat keine Angaben für die Gegenrichtung`);
  const own = routeDepth(track.sideTracks, back.route, -1);
  const isOwn = (side: SideTrack) => back.route.includes(side.id);
  /** Stellen, an denen sich die Tiefe des eigenen Gleises ändern kann. */
  const turns = track.sideTracks.filter(isOwn).flatMap((s) => s.path.map((p) => p.positionM));

  /** Verlauf eines Gleises, gemessen ab dem eigenen; `points` sind seine Stützstellen. */
  const relative = (depthAt: DepthAt, points: number[]): SideTrack["path"] => {
    const [fromM, toM] = [points[0]!, points[points.length - 1]!];
    const inside = turns.filter((x) => x > fromM && x < toM);
    const isFlat = (a: number, b: number, f: DepthAt) => f(a) === f(b) && f((a + b) / 2) === f(a);
    const corners = [...new Set([...points, ...inside])].sort((a, b) => a - b);
    // Bleibt das eigene Gleis gerade, verschiebt sich das andere als Ganzes.
    const straight = corners.every((x, i) => i === 0 || isFlat(corners[i - 1]!, x, own));
    const at = straight ? points : [fromM];
    if (!straight) {
      for (let i = 1; i < corners.length; i++) {
        const [a, b] = [corners[i - 1]!, corners[i]!];
        const parts = isFlat(a, b, own) && isFlat(a, b, depthAt) ? 1 : Math.ceil((b - a) / SAMPLE_M);
        for (let n = 1; n <= parts; n++) at.push(a + ((b - a) * n) / parts);
      }
    }
    return at
      .map((x) => ({ positionM: negative(x), depthM: depthAt(x) - own(x) }))
      .reverse();
  };

  /** Neuer Name eines Gleises. */
  const opposing = back.opposite;
  const rename = (id: string) =>
    back.route.includes(id)
      ? MAIN_TRACK
      : opposing.includes(id)
        ? oppositeId
        : id === oppositeId
          ? "ringgleis"
          : id === MAIN_TRACK
            ? "hauptgleis"
            : id;

  const sideTracks = track.sideTracks
    .filter((side) => !isOwn(side))
    .map(
      (side): SideTrack => ({
        id: rename(side.id),
        path: relative((x) => sideDepthM(side, x), side.path.map((p) => p.positionM)),
        parked: side.parked.map((p) => ({
          ...p,
          frontM: negative(p.frontM),
          facing: p.facing === 1 ? -1 : 1,
        })),
        signals: side.signals.map((s) => ({ ...s, positionM: negative(s.positionM) })),
      }),
    );

  // Das bisher befahrene Gleis ist jetzt ein Nebengleis, soweit es nicht dasselbe ist.
  const corners = [...new Set([track.startM, ...turns, track.endM])].sort((a, b) => a - b);
  const signals = pictures(track.signals);
  let run: number[] = [];
  const closeRun = () => {
    if (run.length > 1) {
      const [fromM, toM] = [run[0]!, run[run.length - 1]!];
      sideTracks.push({
        id: back.route.includes(MAIN_TRACK) ? "hauptgleis" : rename(MAIN_TRACK),
        path: relative(() => 0, run),
        parked: [],
        signals: signals
          .filter((s) => s.positionM >= fromM && s.positionM <= toM)
          .map((s) => ({ ...s, positionM: negative(s.positionM) })),
      });
    }
    run = [];
  };
  corners.forEach((x, i) => {
    const before = corners[i - 1];
    if (before === undefined) return;
    if (own(before) === 0 && own(x) === 0 && own((before + x) / 2) === 0) return closeRun();
    if (run.length === 0) run.push(before);
    run.push(x);
  });
  closeRun();

  const shiftAt = <T extends { positionM: number; depthM: number }>(x: T): T => ({
    ...x,
    positionM: negative(x.positionM),
    depthM: x.depthM - own(x.positionM),
  });
  const shiftSpan = <T extends { startM: number; endM: number; depthM: number }>(x: T): T => ({
    ...mirrorSpan(x),
    depthM: x.depthM - own((x.startM + x.endM) / 2),
  });

  return {
    id: track.id,
    name: track.name,
    note: track.note,
    sources: track.sources,
    startM: negative(track.endM),
    endM: negative(track.startM),
    groundDepthM: track.groundDepthM - own(track.startM),
    speedLimits: mirrorProfile(track.speedLimits, track.endM),
    grades: mirrorProfile(track.grades, track.endM).map((g) => ({
      ...g,
      gradePermille: negative(g.gradePermille),
    })),
    zones: mirrorProfile(track.zones, track.endM),
    curves: track.curves.map((c) => ({ ...c, startM: negative(c.startM + c.lengthM) })).reverse(),
    sideTracks,
    platforms: track.platforms.map(shiftSpan),
    // Lärmschutzwände stehen nie vor dem eigenen Gleis.
    walls: track.walls.map(shiftSpan).filter((w) => w.depthM > 0),
    scenery: track.scenery.map(shiftAt),
    stations: track.stations
      .map((s) => {
        // Der Haltepunkt liegt am anderen Ende desselben Bahnsteigs.
        const positionM = negative(s.positionM - s.platformLengthM) - PLATFORM_AHEAD_M;
        const middleM = s.positionM - s.platformLengthM / 2;
        const buildingM = buildingPositionM(s);
        return {
          ...s,
          positionM,
          platformDepthM: s.platformDepthM - own(middleM),
          buildingPositionM: negative(buildingM),
          buildingDepthM: s.buildingDepthM - own(buildingM),
        };
      })
      .reverse(),
    signals: back.signals
      .map((s) => ({
        ...s,
        positionM: negative(s.positionM),
        distantPositionM: s.distantPositionM === null ? null : negative(s.distantPositionM),
        behaviour:
          s.behaviour.type === "train"
            ? { ...s.behaviour, clearM: negative(s.behaviour.clearM) }
            : s.behaviour,
      }))
      .sort((a, b) => a.positionM - b.positionM),
    npcTrains: back.npcTrains.map((n) => ({
      ...n,
      route: n.route.map(rename),
      startM: negative(n.startM),
      endM: negative(n.endM),
      triggerM: negative(n.triggerM),
    })),
  };
}

/** Kann man das ganze Netz auch in Gegenrichtung befahren? */
export const hasBack = ({ sections }: NetworkFile) => sections.every((s) => s.back.length > 0);

/** Dasselbe Netz, von Zügen der Gegenrichtung befahren. Die Kennungen bleiben gleich. */
export function mirrorNetwork({ file, tracks }: Network): Network {
  const used = new Set(file.sections.map((s) => s.track));
  return buildNetwork(
    {
      ...file,
      sections: file.sections.map((s) => ({
        ...s,
        fromM: negative(s.toM),
        toM: negative(s.fromM),
        next: s.back,
        back: s.next,
        map: [...s.map].reverse(),
        shared: s.shared.map((part) => ({
          ...part,
          atM: negative(part.atM + part.lengthM),
          fromM: negative(part.fromM + part.lengthM),
        })),
      })),
      ring: [...file.ring].reverse(),
      trains: file.trains.map((t) => ({ ...t, startM: negative(t.startM) })),
    },
    [...tracks.values()].filter((t) => used.has(t.id)).map((t) => mirrorTrack(t, file.oppositeTrack)),
  );
}
