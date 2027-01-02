/** Ton des Spiels: startet nach der ersten Bedienung und folgt dann der Fahrt. */
import { soundLevels, type RideSound, type SoundProfile } from "./levels";
import { createSoundGraph, type SoundGraph } from "./soundGraph";
import { readVolumes, type SoundGroup, type Volumes } from "./volumes";

/** Öfter neu zu rechnen hört man nicht. */
const UPDATE_S = 0.05;
const PREVIEW_S = 1.6;

const SILENCE: RideSound = {
  speedMps: 0,
  effort: 0,
  brakeLevel: 0,
  brakeChangePerS: 0,
  powered: false,
  curveRadiusM: null,
  passing: { closeness: 0, speedMps: 0 },
};
/** Hörprobe zu jedem Regler im Menü. */
const PREVIEWS: Record<SoundGroup, Partial<RideSound>> = {
  antrieb: { speedMps: 8, effort: 1, powered: true },
  rollen: { speedMps: 30 },
  bremsen: { speedMps: 2, brakeLevel: 1, brakeChangePerS: 0.5 },
  horn: {},
  umgebung: { passing: { closeness: 1, speedMps: 40 } },
};

export interface SoundFrame extends RideSound {
  /** Drehgestelle, die seit dem letzten Mal über eine Weiche gerollt sind. */
  clacks: number;
}

export function createSound() {
  let volumes = readVolumes(() => null);
  let profile: SoundProfile | null = null;
  let running: { ctx: AudioContext; graph: SoundGraph } | null = null;
  let hornOn = false;
  let preview: { group: SoundGroup; restS: number } | null = null;
  let ageS = 0;

  // Browser erlauben Ton erst, nachdem jemand geklickt, getippt oder eine Taste gedrückt hat.
  const gestures = ["pointerdown", "pointerup", "keydown"] as const;
  const unlock = () => {
    if (!profile) return;
    if (!running) {
      const ctx = new AudioContext();
      running = { ctx, graph: createSoundGraph(ctx, profile) };
      running.graph.setVolumes(volumes, false);
    }
    void running.ctx.resume();
    if (running.ctx.state === "running") {
      for (const type of gestures) removeEventListener(type, unlock, true);
    }
  };
  for (const type of gestures) addEventListener(type, unlock, true);
  document.addEventListener("visibilitychange", () => {
    if (!running) return;
    if (document.hidden) void running.ctx.suspend();
    else void running.ctx.resume();
  });

  return {
    get isRunning() {
      return running?.ctx.state === "running";
    },
    /** Klang des eigenen Zuges; gilt ab sofort. */
    setProfile(next: SoundProfile) {
      if (next === profile) return;
      profile = next;
      if (!running) return;
      running.graph.stop();
      running.graph = createSoundGraph(running.ctx, next);
    },
    setVolumes(next: Volumes) {
      volumes = next;
    },
    /** Kurze Hörprobe im Menü; dort ist der Rest stumm. */
    preview(group: SoundGroup) {
      preview = { group, restS: PREVIEW_S };
    },
    setHorn(on: boolean) {
      hornOn = on;
    },
    warn() {
      running?.graph.warn();
    },
    remind() {
      running?.graph.remind();
    },
    /** `read` liefert die Fahrt seit dem letzten Aufruf von `read`, vor `dtS` Sekunden. */
    update(frameS: number, muted: boolean, read: (dtS: number) => SoundFrame) {
      ageS += frameS;
      if (ageS < UPDATE_S) return;
      const dtS = ageS;
      ageS = 0;
      // Auch stumm lesen, sonst käme danach alles auf einmal.
      const ride = read(dtS);
      if (!running || !profile) return;
      const { graph } = running;
      if (preview && (preview.restS -= dtS) <= 0) preview = null;
      if (muted && preview) {
        const sample = { ...SILENCE, ...PREVIEWS[preview.group] };
        // Nur die eine Gruppe, auch wenn zum Beispiel beim Bremsen etwas rollt.
        const only = { ...volumes, antrieb: 0, rollen: 0, bremsen: 0, horn: 0, umgebung: 0 };
        graph.setVolumes({ ...only, [preview.group]: volumes[preview.group] }, false);
        graph.update(soundLevels(profile, sample), preview.group === "horn");
        return;
      }
      graph.setVolumes(volumes, muted);
      graph.update(soundLevels(profile, ride), hornOn && !muted);
      if (ride.clacks > 0 && !muted) graph.clack(ride.clacks, ride.speedMps);
    },
  };
}

export type Sound = ReturnType<typeof createSound>;
