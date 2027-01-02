/**
 * Verlauf der Gleise neben dem befahrenen. Die Tiefe in Metern ist positiv hinter dem
 * eigenen Gleis (weiter weg) und negativ davor (näher am Betrachter).
 */
import type { TrackFile } from "./schema";

export type SideTrack = TrackFile["sideTracks"][number];
export type DepthAt = (positionM: number) => number;

export interface Span {
  fromM: number;
  toM: number;
}

/** Quersteigung an einem Punkt des Verlaufs; an Enden und Wendepunkten läuft das Gleis parallel. */
function crossSlope(path: SideTrack["path"], i: number): number {
  const [a, b, c] = [path[i - 1], path[i]!, path[i + 1]];
  if (!a || !c) return 0;
  const before = (b.depthM - a.depthM) / (b.positionM - a.positionM);
  const after = (c.depthM - b.depthM) / (c.positionM - b.positionM);
  // Dieses Mittel verhindert, dass der Bogen über die Punkte hinausschwingt.
  return before * after > 0 ? (2 * before * after) / (before + after) : 0;
}

/**
 * Tiefe eines Gleises an einer Stelle: ein Bogen ohne Knick durch alle Punkte. Vor dem
 * Anfang und hinter dem Ende geht es gerade weiter.
 */
export function sideDepthM({ path }: Pick<SideTrack, "path">, positionM: number): number {
  const last = path[path.length - 1]!;
  if (positionM <= path[0]!.positionM) return path[0]!.depthM;
  if (positionM >= last.positionM) return last.depthM;
  // Halbierungssuche: Im Netz hat ein Gleis sehr viele Punkte.
  let low = 0;
  let high = path.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (path[middle]!.positionM <= positionM) low = middle;
    else high = middle;
  }
  const a = path[low]!;
  const b = path[high]!;
  if (a.depthM === b.depthM) return a.depthM;
  const lengthM = b.positionM - a.positionM;
  const t = (positionM - a.positionM) / lengthM;
  const rest = 1 - t;
  return (
    a.depthM +
    (b.depthM - a.depthM) * t * t * (3 - 2 * t) +
    lengthM * t * rest * (crossSlope(path, low) * rest - crossSlope(path, high) * t)
  );
}

export const sideSpan = ({ path }: Pick<SideTrack, "path">): Span => ({
  fromM: path[0]!.positionM,
  toM: path[path.length - 1]!.positionM,
});

/** Wie `sideSpan`, aber ein Gleis bis zum Streckenende läuft darüber hinaus weiter. */
export function openSideSpan(track: TrackEnds, side: SideTrack): Span {
  const { fromM, toM } = sideSpan(side);
  return {
    fromM: fromM <= track.startM ? -Infinity : fromM,
    toM: toM >= track.endM ? Infinity : toM,
  };
}

type TrackEnds = Pick<TrackFile, "startM" | "endM">;

/** So weit vorn liegt ein Gleis auch ganz herausgezoomt unterhalb des Bildes. */
export const LEAVES_FRONT_M = -110;

/** Gleisenden mitten im Bild: Dort ist weder eine Weiche noch verlässt das Gleis die Szene. */
export function deadEnds(track: Pick<TrackFile, "startM" | "endM" | "groundDepthM" | "sideTracks">) {
  return track.sideTracks.flatMap((side) =>
    ([-1, 1] as const).flatMap((facing) => {
      const { positionM, depthM } = side.path[facing === 1 ? side.path.length - 1 : 0]!;
      const others = track.sideTracks.filter((s) => {
        const { fromM, toM } = sideSpan(s);
        return s !== side && positionM >= fromM && positionM <= toM;
      });
      const joins = [0, ...others.map((s) => sideDepthM(s, positionM))];
      const goesOn =
        positionM <= track.startM ||
        positionM >= track.endM ||
        depthM > track.groundDepthM ||
        depthM <= LEAVES_FRONT_M ||
        joins.some((d) => Math.abs(d - depthM) < 0.5);
      return goesOn ? [] : [{ side, positionM, facing }];
    }),
  );
}

/** Weichen im eigenen Gleis: wo ein anderes davon abzweigt oder es kreuzt. */
export function switchPositionsM(track: Pick<TrackFile, "sideTracks">): number[] {
  return track.sideTracks.flatMap(({ path }) =>
    path.flatMap((b, i) => {
      const a = path[i - 1];
      if (!a) return [];
      if ((a.depthM === 0) !== (b.depthM === 0)) return [a.depthM === 0 ? a.positionM : b.positionM];
      if (a.depthM * b.depthM >= 0) return [];
      return [a.positionM + ((b.positionM - a.positionM) * a.depthM) / (a.depthM - b.depthM)];
    }),
  );
}

/** Kennung des befahrenen Gleises in einem Fahrweg. */
export const MAIN_TRACK = "haupt";

/**
 * Tiefe entlang eines Fahrwegs über mehrere Gleise. Liegen an einer Stelle zwei davon,
 * gilt das kürzere: Das ist der Abzweig, das längere das durchgehende Gleis.
 */
export function routeDepth(sides: SideTrack[], route: string[], direction: 1 | -1): DepthAt {
  const used = (direction === 1 ? route : [...route].reverse()).map((id) => {
    if (id === MAIN_TRACK) return null;
    const side = sides.find((s) => s.id === id);
    if (!side) throw new Error(`Fahrweg nennt unbekanntes Gleis "${id}"`);
    return { side, ...sideSpan(side) };
  });
  const byLength = used
    .filter((u) => u !== null)
    .sort((a, b) => a.toM - a.fromM - (b.toM - b.fromM));
  const first = used[0];
  const last = used[used.length - 1];
  return (positionM) => {
    // Vor dem ersten und hinter dem letzten Gleis geht es geradeaus weiter.
    if (first && positionM < first.fromM) return sideDepthM(first.side, positionM);
    if (last && positionM > last.toM) return sideDepthM(last.side, positionM);
    const here = byLength.find((u) => positionM >= u.fromM && positionM <= u.toM);
    return here ? sideDepthM(here.side, positionM) : 0;
  };
}
