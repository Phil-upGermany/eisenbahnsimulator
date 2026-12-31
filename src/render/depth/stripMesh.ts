/**
 * Ein Fahrzeugbild zwischen zwei Punkten des Gleises. Der Wagen bleibt dabei gerade, nur
 * seine Enden können verschieden groß und hoch sein. Die Streifen halten das Bild auch
 * dann unverzerrt und lassen es hinter einer Kante versinken.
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
  const uvBuffer = mesh.geometry.getBuffer("aUV");

  return {
    mesh,
    /**
     * Stellt das Bild zwischen linkem und rechtem Ende auf (vertauscht: gespiegelt).
     * `hiddenAt`: So viel ist an einer Stelle (0 bis 1) unten verdeckt, in Metern.
     */
    update(left: Point, right: Point, hiddenAt: (part: number) => number) {
      const target = mesh.vertices;
      const cut = uvBuffer.data as Float32Array;
      let cutChanged = false;
      for (let i = 0; i <= segments; i++) {
        const part = i / segments;
        const x = left.x + (right.x - left.x) * part;
        const y = left.y + (right.y - left.y) * part;
        const size = left.size + (right.size - left.size) * part;
        const hiddenM = Math.min(hiddenAt(part), heightM);
        target[i * 4] = x;
        target[i * 4 + 1] = y;
        target[i * 4 + 2] = x;
        target[i * 4 + 3] = y - (heightM - hiddenM) * size;
        const v = Math.fround(1 - hiddenM / heightM);
        if (cut[i * 4 + 1] !== v) {
          cut[i * 4 + 1] = v;
          cutChanged = true;
        }
      }
      if (cutChanged) uvBuffer.update();
    },
  };
}
