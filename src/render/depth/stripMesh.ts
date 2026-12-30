/**
 * Ein Fahrzeugbild, in senkrechte Streifen zerlegt, damit es sich in Kurven
 * biegen kann. Jeder Streifenrand wird einzeln an seine Stelle gerechnet.
 */
import { MeshSimple, type Texture } from "pixi.js";
import type { Point } from "./projection";

const SEGMENT_M = 2.5;

export interface StripPoint extends Point {
  /** So viel ist unten verdeckt, wenn das Fahrzeug hinter der Hügelkante verschwindet. */
  hiddenM: number;
}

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
    /** Stellt das Bild von `fromM` (linker Bildrand) bis `toM` auf; umgekehrt gespiegelt. */
    update(fromM: number, toM: number, place: (positionM: number) => StripPoint) {
      const target = mesh.vertices;
      const cut = uvBuffer.data as Float32Array;
      let cutChanged = false;
      for (let i = 0; i <= segments; i++) {
        const point = place(fromM + (i / segments) * (toM - fromM));
        const hiddenM = Math.min(point.hiddenM, heightM);
        target[i * 4] = point.x;
        target[i * 4 + 1] = point.y;
        target[i * 4 + 2] = point.x;
        target[i * 4 + 3] = point.y - (heightM - hiddenM) * point.size;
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
