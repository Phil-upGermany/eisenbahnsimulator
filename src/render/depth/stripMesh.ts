/**
 * Ein Fahrzeugbild, in senkrechte Streifen zerlegt, damit es sich in Kurven
 * biegen kann. Jeder Streifenrand wird einzeln an seine Stelle gerechnet.
 */
import { MeshSimple, type Texture } from "pixi.js";
import type { Point } from "./projection";

const SEGMENT_M = 2.5;

export function createStripMesh(texture: Texture, lengthM: number, heightM: number) {
  const segments = Math.max(Math.ceil(lengthM / SEGMENT_M), 1);
  // Je Streifenrand ein Punkt unten und einer oben.
  const vertices = new Float32Array((segments + 1) * 4);
  const uvs = new Float32Array((segments + 1) * 4);
  const indices = new Uint32Array(segments * 6);
  for (let i = 0; i <= segments; i++) {
    uvs.set([i / segments, 1, i / segments, 0], i * 4);
  }
  for (let i = 0; i < segments; i++) {
    const first = i * 2;
    indices.set([first, first + 1, first + 3, first, first + 3, first + 2], i * 6);
  }
  const mesh = new MeshSimple({ texture, vertices, uvs, indices });

  return {
    mesh,
    /** `bottom` liefert für eine Stelle des Gleises den Punkt auf Schienenhöhe. */
    update(rearM: number, bottom: (positionM: number) => Point) {
      const target = mesh.vertices;
      for (let i = 0; i <= segments; i++) {
        const point = bottom(rearM + (i / segments) * lengthM);
        target[i * 4] = point.x;
        target[i * 4 + 1] = point.y;
        target[i * 4 + 2] = point.x;
        target[i * 4 + 3] = point.y - heightM * point.size;
      }
    },
  };
}
