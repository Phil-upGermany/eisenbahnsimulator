/**
 * Viele einfarbige Rechtecke in einem einzigen Netz. Das ist viel günstiger als einzelne
 * Formen, weil nur Eckpunkte überschrieben werden (z. B. für tausend Schwellen).
 */
import { MeshSimple, Texture } from "pixi.js";

export function createQuadMesh(color: number, capacity: number) {
  const vertices = new Float32Array(capacity * 8);
  const indices = new Uint32Array(capacity * 6);
  for (let i = 0; i < capacity; i++) {
    const first = i * 4;
    indices.set([first, first + 1, first + 2, first, first + 2, first + 3], i * 6);
  }
  const uvs = new Float32Array(capacity * 8);
  const mesh = new MeshSimple({ texture: Texture.WHITE, vertices, uvs, indices });
  mesh.tint = color;
  let count = 0;
  let drawn = 0;

  return {
    mesh,
    begin() {
      count = 0;
    },
    /** Überzählige Rechtecke fallen weg. */
    add(x: number, y: number, w: number, h: number) {
      if (count >= capacity) return;
      const target = mesh.vertices;
      const i = count++ * 8;
      target[i] = target[i + 6] = x;
      target[i + 1] = target[i + 3] = y;
      target[i + 2] = target[i + 4] = x + w;
      target[i + 5] = target[i + 7] = y + h;
    },
    end() {
      // Was im letzten Bild noch gebraucht wurde, auf einen Punkt zusammenziehen.
      if (drawn > count) mesh.vertices.fill(0, count * 8, drawn * 8);
      drawn = count;
      mesh.visible = count > 0;
    },
  };
}

export type QuadMesh = ReturnType<typeof createQuadMesh>;
