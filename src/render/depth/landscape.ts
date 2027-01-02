/** Landschaft einer Strecke: Bodenfarbe und zufällige Kulisse je Zone. */
import type { Graphics } from "pixi.js";
import type { TrackFile, ZoneKind } from "../../data/schema";
import { sideDepthM, sideSpan, type Span } from "../../data/sideTracks";
import { buildingPositionM } from "../../data/stations";
import { SCENERY, type SceneryName } from "../pixelArt/scenery";
import type { Project } from "./projection";

/** Feste „Zufallszahl“ zwischen 0 und 1: derselbe Ort sieht immer gleich aus. */
function noise(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** So viel Platz bleibt zwischen einem Gleis und zufälligen Bäumen und Häusern. */
const CLEARANCE_M = 3.5;

interface Row {
  names: SceneryName[];
  spacingM: number;
  chance: number;
  /** Tiefenbereich; negative Werte zählen von der hinteren Bodenkante. */
  depthM: [from: number, to: number];
}

/** Farbfläche auf dem Boden, die sich alle `everyM` wiederholt. */
interface Patch {
  colors: number[];
  everyM: number;
  depthM: [from: number, to: number];
}

interface ZoneLook {
  ground: number;
  rows: Row[];
  patches?: Patch[];
}

const ZONES: Record<ZoneKind, ZoneLook> = {
  stadt: {
    ground: 0x7d8186,
    patches: [{ colors: [0x54585f], everyM: 1000, depthM: [-9, -5] }],
    rows: [
      { names: ["tower", "apartments", "tower"], spacingM: 27, chance: 0.9, depthM: [-2, -0.5] },
      { names: ["townhouse", "townhouse", "apartments", "townhouse"], spacingM: 16, chance: 0.8, depthM: [-4.8, -3] },
      { names: ["tree", "bush"], spacingM: 23, chance: 0.6, depthM: [-11, -10] },
    ],
  },
  vorort: {
    ground: 0x679a4c,
    patches: [{ colors: [0x63676d], everyM: 1000, depthM: [-11, -8] }],
    rows: [
      { names: ["house", "townhouse", "house", "apartments"], spacingM: 23, chance: 0.9, depthM: [-7, -3] },
      { names: ["tree", "bush", "bush"], spacingM: 11, chance: 0.7, depthM: [10, -12] },
    ],
  },
  wald: {
    ground: 0x3d6b33,
    rows: [
      { names: ["fir", "fir", "tree"], spacingM: 3.4, chance: 0.95, depthM: [-3, 0] },
      { names: ["fir", "tree", "fir"], spacingM: 5, chance: 0.9, depthM: [16, -5] },
      { names: ["fir", "bush", "tree"], spacingM: 8, chance: 0.8, depthM: [9.5, 16] },
    ],
  },
  feld: {
    ground: 0x6d9c45,
    patches: [
      { colors: [0xcdb75a, 0x86a848, 0x94754a, 0xd6c67a, 0x5f9040], everyM: 110, depthM: [13, -2] },
    ],
    rows: [
      { names: ["windmill"], spacingM: 130, chance: 0.75, depthM: [-2, 0] },
      { names: ["tree", "bush", "bush"], spacingM: 34, chance: 0.6, depthM: [-3, 0] },
      { names: ["barn", "bush", "tree"], spacingM: 90, chance: 0.6, depthM: [10, 12] },
    ],
  },
  dorf: {
    ground: 0x5f9a49,
    patches: [{ colors: [0x8d8472], everyM: 1000, depthM: [-14, -11] }],
    rows: [
      { names: ["timbered", "timbered", "house", "barn"], spacingM: 18, chance: 0.85, depthM: [-9, -5] },
      { names: ["church"], spacingM: 270, chance: 1, depthM: [-3, -2] },
      { names: ["tree", "tree", "bush"], spacingM: 12, chance: 0.6, depthM: [-3, 0] },
      { names: ["bush", "tree"], spacingM: 17, chance: 0.6, depthM: [11, -15] },
    ],
  },
  industrie: {
    ground: 0x85806f,
    patches: [{ colors: [0x6b6d70, 0x77736a], everyM: 140, depthM: [17, -3] }],
    rows: [
      { names: ["factory", "silo", "factory", "apartments"], spacingM: 41, chance: 0.95, depthM: [-7, -3] },
      { names: ["bush"], spacingM: 15, chance: 0.5, depthM: [10, 16] },
    ],
  },
  fluss: { ground: 0x4a8dc2, rows: [], patches: [{ colors: [0x6aa6d4, 0x4a8dc2, 0x5b9acb], everyM: 17, depthM: [6, 9] }] },
};

export interface Standing {
  name: SceneryName;
  positionM: number;
  depthM: number;
}

/** Abschnitte mit ihrer Landschaft; ohne Zonen eine einzige Wiese. */
export function zonesOf(track: TrackFile): { span: Span; kind: ZoneKind | null }[] {
  if (track.zones.length === 0) {
    return [{ span: { fromM: -Infinity, toM: Infinity }, kind: null }];
  }
  return track.zones.map(({ startM, kind }, i) => ({
    kind,
    span: { fromM: i === 0 ? -Infinity : startM, toM: track.zones[i + 1]?.startM ?? Infinity },
  }));
}

/** Steht dort schon ein Gleis, ein Bahnsteig oder ein Bahnhofsgebäude? */
function isTaken(track: TrackFile, { name, positionM, depthM }: Standing): boolean {
  const half = SCENERY[name].widthM / 2 + 2;
  // Große Gebäude reichen auch nach hinten.
  const thickM = SCENERY[name].widthM >= 9 ? 8 : CLEARANCE_M;
  for (const side of track.sideTracks) {
    const { fromM, toM } = sideSpan(side);
    for (const x of [positionM - half, positionM, positionM + half]) {
      if (x < fromM || x > toM) continue;
      const gapM = sideDepthM(side, x) + 0.7 - depthM;
      if (gapM > -CLEARANCE_M && gapM < thickM) return true;
    }
  }
  return (
    track.platforms.some(
      (p) =>
        positionM + half > p.startM &&
        positionM - half < p.endM &&
        depthM > p.depthM - 1.5 &&
        depthM < p.depthM + p.widthM + 1.5,
    ) ||
    track.stations.some(
      (s) =>
        s.building !== undefined &&
        Math.abs(positionM - buildingPositionM(s)) < half + s.buildingWidthM / 2 &&
        Math.abs(depthM - s.buildingDepthM) < 9,
    )
  );
}

/** So weit vor der hinteren Bodenkante steht, was ein verschwindendes Gleis verdeckt. */
const COVER_BEFORE_EDGE_M = 5;
/** So weit hinter der Kante ist ein Zug ganz versunken. */
const SUNK_BEHIND_EDGE_M = 12;

/**
 * Wo ein Gleis hinter die Bodenkante läuft, sähe man sonst sein Ende. Davor kommt ein
 * bewaldeter Hügel, in der Stadt eine Häuserzeile.
 */
export function coverScenery(track: TrackFile): Standing[] {
  const G = track.groundDepthM;
  const depthM = G - COVER_BEFORE_EDGE_M;
  const zones = zonesOf(track);
  /** Stücke, auf denen ein Gleis schon hinter dem Hügel liegt, aber noch zu sehen wäre. */
  const hidden = track.sideTracks.flatMap((side) => {
    const span = sideSpan(side);
    const runs: { side: typeof side; fromM: number; toM: number }[] = [];
    for (let x = span.fromM; x <= span.toM; x += 2) {
      const at = sideDepthM(side, x);
      if (at <= depthM + 1.5 || at >= G + SUNK_BEHIND_EDGE_M) continue;
      const last = runs[runs.length - 1];
      if (last && last.toM === x - 2) last.toM = x;
      else runs.push({ side, fromM: x, toM: x });
    }
    return runs;
  });
  return hidden.flatMap(({ side, fromM, toM }) => {
    const middleM = (fromM + toM) / 2;
    const kind = zones.find((z) => middleM >= z.span.fromM && middleM < z.span.toM)?.kind;
    const inTown = kind === "stadt" || kind === "vorort" || kind === "industrie";
    const { widthM } = SCENERY[inTown ? "apartments" : "hill"];
    // Häuser stehen Wand an Wand, Hügel gehen ineinander über.
    const stepM = inTown ? widthM : widthM * 0.6;
    const count = Math.max(Math.ceil((toM - fromM - widthM) / stepM) + 1, 1);
    // Bündig an der Stelle, an der das Gleis dahinter verschwindet; der Rest ragt nach außen.
    const comesOutAtEnd = sideDepthM(side, toM) < sideDepthM(side, fromM);
    return Array.from({ length: count }, (_, i) => ({
      name: inTown ? ("apartments" as const) : ("hill" as const),
      positionM: comesOutAtEnd ? toM - widthM / 2 - i * stepM : fromM + widthM / 2 + i * stepM,
      depthM: depthM - (inTown ? 0 : (i % 2) * 0.4),
    }));
  });
}

/**
 * Nimmt Bäume und Häuser weg, die irgendwann vor einem Signal zu sehen wären. Was vorn
 * steht, wandert beim Vorbeifahren schneller durchs Bild: je näher, desto weiter reicht es.
 */
export function keepSignalsFree(
  standing: Standing[],
  signals: TrackFile["signals"],
): Standing[] {
  const at = signals.flatMap((s) =>
    s.distantPositionM === null ? [s.positionM] : [s.positionM, s.distantPositionM],
  );
  return standing.filter(({ name, positionM, depthM }) => {
    if (depthM >= 0) return true;
    const reachM = -depthM * 0.75 + SCENERY[name].widthM / 2 + 3;
    return at.every((x) => Math.abs(x - positionM) > reachM);
  });
}

/** Zufällige, aber bei jedem Start gleiche Kulisse hinter dem Gleis. */
export function randomScenery(track: TrackFile): Standing[] {
  const found: Standing[] = [];
  const add = (thing: Standing) => {
    if (!isTaken(track, thing)) found.push(thing);
  };
  if (track.zones.length === 0) {
    for (let i = 0, x = track.startM; x < track.endM; i++, x += 17) {
      const nearStation = track.stations.some((s) => Math.abs(s.positionM - x) < 400);
      const name: SceneryName =
        nearStation && noise(i + 1) < 0.5 ? "house" : noise(i + 2) < 0.5 ? "tree" : "fir";
      if (noise(i + 3) >= 0.7) continue;
      add({ name, positionM: x + noise(i) * 14, depthM: 8 + noise(i + 4) * 7 });
    }
    return found;
  }
  const G = track.groundDepthM;
  zonesOf(track).forEach(({ span, kind }, z) => {
    if (!kind) return;
    const fromM = Math.max(span.fromM, track.startM);
    const toM = Math.min(span.toM, track.endM);
    ZONES[kind].rows.forEach((row, r) => {
      const [nearM, farM] = row.depthM.map((d, i) => (d < 0 || (i === 1 && d === 0) ? G + d : d));
      for (let i = 0; ; i++) {
        const seed = z * 7919 + r * 1013 + i * 5;
        const name = row.names[Math.floor(noise(seed) * row.names.length)]!;
        const half = SCENERY[name].widthM / 2;
        const positionM = fromM + (i + 0.5 + (noise(seed + 1) - 0.5) * 0.5) * row.spacingM;
        if (positionM > toM) break;
        // Nichts ragt in die nächste Zone, damit z. B. kein Haus im Fluss steht.
        if (positionM - half < fromM || positionM + half > toM) continue;
        if (noise(seed + 2) > row.chance) continue;
        add({ name, positionM, depthM: nearM! + noise(seed + 3) * (farM! - nearM!) });
      }
    });
  });
  return found;
}

/** Boden bis zur hinteren Kante, je Zone in ihrer Farbe. */
export function drawGround(
  g: Graphics,
  project: Project,
  track: TrackFile,
  visible: Span,
  bottomY: number,
  stepM: number,
) {
  const G = track.groundDepthM;
  const edge = (fromM: number, toM: number, depthM: number) => {
    const points: number[] = [];
    for (let x = fromM; x < toM + stepM; x += stepM) {
      const p = project(Math.min(x, toM), depthM, 0);
      points.push(p.x, p.y);
    }
    return points;
  };
  /** Punkt am unteren Bildrand auf derselben Stelle der Strecke. */
  const down = (positionM: number): [number, number] => {
    const far = project(positionM, G, 0);
    const near = project(positionM, 0, 0);
    return [far.x + ((near.x - far.x) * (bottomY - far.y)) / (near.y - far.y), bottomY];
  };
  g.clear();
  for (const { span, kind } of zonesOf(track)) {
    const fromM = Math.max(span.fromM, visible.fromM);
    const toM = Math.min(span.toM, visible.toM);
    if (toM <= fromM) continue;
    const look = kind ? ZONES[kind] : null;
    g.poly([...edge(fromM, toM, G), ...down(toM), ...down(fromM)]).fill(look?.ground ?? 0x4f8a3c);
    for (const patch of look?.patches ?? []) {
      const [nearM, farM] = patch.depthM.map((d) => (d < 0 ? G + d : d)) as [number, number];
      const start = Math.floor(fromM / patch.everyM);
      for (let i = start; i * patch.everyM < toM; i++) {
        const a = Math.max(i * patch.everyM, fromM);
        const b = Math.min((i + 1) * patch.everyM, toM);
        if (b <= a) continue;
        const points = edge(a, b, farM);
        const near = edge(a, b, nearM);
        for (let n = near.length - 2; n >= 0; n -= 2) points.push(near[n]!, near[n + 1]!);
        const color = patch.colors[((i % patch.colors.length) + patch.colors.length) % patch.colors.length]!;
        g.poly(points).fill(color);
      }
    }
  }
}
