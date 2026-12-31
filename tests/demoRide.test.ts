import { describe, expect, it } from "vitest";
import { loadTracks } from "../src/data/load";
import { routeDepth } from "../src/data/sideTracks";
import { buildNpcs } from "../src/data/toTrain";
import { npcDirection } from "../src/sim/npc";
import { drive, looksOf } from "./driver";

const track = loadTracks().find((t) => t.id === "demo-strecke")!;
const npcs = buildNpcs(track, looksOf);
const npcDepths = npcs.map((n, i) =>
  routeDepth(track.sideTracks, track.npcTrains[i]!.route, npcDirection(n)),
);

describe("Fahrt über die Demo-Strecke", () => {
  it.each([
    ["Talent 2", "talent2-442-2", 0, 0],
    ["Vectron mit 10 leeren Wagen", "vectron-193", 10, 0.99],
  ] as const)("kommt mit %s ohne Zusammenstoß ans Ziel", (_name, unitId, wagonCount, random) => {
    const goalM = track.stations[track.stations.length - 1]!.positionM;
    const result = drive({ unitId, wagonCount, random, track, npcs, npcDepths, goalM });
    expect(result.collisions).toEqual([]);
    expect(result.events.filter((e) => e.startsWith("passedAtStop"))).toEqual([]);
    expect(result.events).toContain("trainAhead abzweig-feldmark");
    expect(result.events).toContain("trainAhead abzweig-hafen");
    // Vor beiden Abzweigen muss man wirklich warten.
    expect(result.waitedAt).toEqual(expect.arrayContaining(["abzweig-feldmark", "abzweig-hafen"]));
    expect(result.timeS).toBeGreaterThan(300);
    expect(result.timeS).toBeLessThan(900);
  });
});
