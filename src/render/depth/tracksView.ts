/** Zeichnet alle Gleise mit Schotter, Schwellen, Schienen und Brücken. */
import { Container, Graphics } from "pixi.js";
import type { DepthAt, Span } from "../../data/sideTracks";
import type { Project } from "./projection";
import { createQuadMesh } from "./quadMesh";

const SLEEPER_M = 1.2;
/** Abstand der beiden Schienen (Regelspur, 1435 mm). Die vordere liegt auf der Gleistiefe. */
export const GAUGE_M = 1.435;
/** Ab so vielen Bildpunkten je Meter sind einzelne Schwellen zu erkennen. */
const SLEEPERS_FROM_PX = 5;
const BRIDGE_HEIGHT_M = 1.4;
/** So viele Schwellen passen höchstens ins Bild. */
const MAX_SLEEPERS = 6000;

/** Ein sichtbares Gleisstück; die Tiefe ändert sich in Bögen und Weichen. */
export interface Rails {
  span: Span;
  depthAt: DepthAt;
}

/** Abstand der Stützstellen; springt nur in Zweierpotenzen, damit nichts flimmert. */
export const stepFor = (viewWidthM: number) => 2 ** Math.max(Math.ceil(Math.log2(viewWidthM / 48)), 0);

/** Die Abschnitte eines Gleises, in denen seine Tiefe zwischen den Grenzen liegt. */
export function partsWithin(
  { span, depthAt }: Rails,
  nearestM: number,
  farthestM: number,
  stepM: number,
): Rails[] {
  const parts: Rails[] = [];
  let fromM: number | null = null;
  let lastM = span.fromM;
  for (let x = span.fromM; ; x = Math.min(x + stepM, span.toM)) {
    const depthM = depthAt(x);
    const inside = depthM >= nearestM && depthM <= farthestM;
    if (inside && fromM === null) fromM = x;
    if (inside) lastM = x;
    if (fromM !== null && (!inside || x >= span.toM)) {
      if (lastM > fromM) parts.push({ span: { fromM, toM: lastM }, depthAt });
      fromM = null;
    }
    if (x >= span.toM) return parts;
  }
}

/**
 * Erst jeder Schotter, dann alle Schwellen, dann alle Schienen: So wachsen die Gleise in
 * Weichen zusammen, statt sich gegenseitig zu überdecken.
 */
export function createTracksView() {
  const view = new Container();
  const bed = new Graphics();
  const sleepers = createQuadMesh(0x4f4034, MAX_SLEEPERS);
  const rails = new Graphics();
  view.addChild(bed, sleepers.mesh, rails);
  return {
    view,
    update: (project: Project, tracks: Rails[], bridges: Span[], stepM: number) =>
      drawTracks(bed.clear(), sleepers, rails.clear(), project, tracks, bridges, stepM),
  };
}

function drawTracks(
  bed: Graphics,
  sleepers: ReturnType<typeof createQuadMesh>,
  rails: Graphics,
  project: Project,
  tracks: Rails[],
  bridges: Span[],
  stepM: number,
) {
  const along = ({ span, depthAt }: Rails, offsetM: number, heightM = 0) => {
    const points: number[] = [];
    for (let x = span.fromM; x < span.toM + stepM; x += stepM) {
      const at = Math.min(x, span.toM);
      const p = project(at, depthAt(at) + offsetM, heightM);
      points.push(p.x, p.y);
    }
    return points;
  };
  const band = (track: Rails, nearM: number, farM: number, nearHeightM = 0) => {
    const near = along(track, nearM, nearHeightM);
    const far = along(track, farM);
    for (let i = far.length - 2; i >= 0; i -= 2) near.push(far[i]!, far[i + 1]!);
    bed.poly(near);
  };

  let hasBridge = false;
  for (const bridge of bridges) {
    for (const { span, depthAt } of tracks) {
      const part = {
        depthAt,
        span: { fromM: Math.max(span.fromM, bridge.fromM), toM: Math.min(span.toM, bridge.toM) },
      };
      if (part.span.toM <= part.span.fromM) continue;
      band(part, -1.8, -1.8, -BRIDGE_HEIGHT_M);
      hasBridge = true;
    }
  }
  if (hasBridge) bed.fill(0x4f565f);

  for (const track of tracks) band(track, -1.2, GAUGE_M + 1.2);
  bed.fill(0x7f7263);

  const sizeOf = ({ span, depthAt }: Rails) => {
    const middleM = (span.fromM + span.toM) / 2;
    return project(middleM, depthAt(middleM), 0).size;
  };
  sleepers.begin();
  for (const track of tracks) {
    const { span, depthAt } = track;
    // Weit herausgezoomt wären einzelne Schwellen nur noch Flimmern.
    if (sizeOf(track) < SLEEPERS_FROM_PX) continue;
    for (let x = Math.ceil(span.fromM / SLEEPER_M) * SLEEPER_M; x < span.toM; x += SLEEPER_M) {
      const depthM = depthAt(x);
      const near = project(x, depthM - 0.5, 0);
      const far = project(x, depthM + GAUGE_M + 0.5, 0);
      sleepers.add(near.x, far.y, 0.3 * near.size, Math.max(near.y - far.y, 0.12 * near.size));
    }
  }
  sleepers.end();

  for (const track of tracks) {
    const start = track.span.fromM;
    const farY = project(start, track.depthAt(start) + GAUGE_M, 0).y;
    const nearY = project(start, track.depthAt(start), 0).y;
    // Liegen beide Schienen fast aufeinander, genügt eine.
    for (const offsetM of nearY - farY < 2 ? [0] : [GAUGE_M, 0]) {
      const points = along(track, offsetM);
      rails.moveTo(points[0]!, points[1]!);
      for (let i = 2; i < points.length; i += 2) rails.lineTo(points[i]!, points[i + 1]!);
      rails.stroke({ width: Math.max(0.08 * sizeOf(track), 1), color: 0xc4c1bc });
    }
  }
}
