import { Container } from "pixi.js";
import type { TrackFile } from "../data/schema";
import type { Atlas } from "./atlas";
import { CHUNK_M, createChunk } from "./chunk";

/** Lädt nur die sichtbaren Abschnitte und verwendet frei gewordene wieder. */
export function createWorld(track: TrackFile, atlas: Atlas) {
  const view = new Container();
  const active = new Map<number, ReturnType<typeof createChunk>>();
  const pool: ReturnType<typeof createChunk>[] = [];

  return {
    view,
    update(leftM: number, rightM: number) {
      const first = Math.floor(leftM / CHUNK_M) - 1;
      const last = Math.floor(rightM / CHUNK_M) + 1;
      for (const [index, chunk] of active) {
        if (index < first || index > last) {
          view.removeChild(chunk.view);
          active.delete(index);
          pool.push(chunk);
        }
      }
      for (let index = first; index <= last; index++) {
        if (active.has(index)) continue;
        const chunk = pool.pop() ?? createChunk(atlas);
        chunk.build(index, track);
        active.set(index, chunk);
        view.addChild(chunk.view);
      }
    },
  };
}
