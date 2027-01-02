import { describe, expect, it } from "vitest";
import {
  bogieOffsetsM,
  closeness,
  countClacks,
  curveRadiusAt,
  motorHz,
  soundLevels,
  type RideSound,
} from "../src/audio/levels";
import { loudness, readVolumes, VOLUME_NAMES } from "../src/audio/volumes";
import { createFrameLimiter } from "../src/app/frameLimit";
import { loadTracks, loadTrains } from "../src/data/load";
import { parseRadio, parseSearch, searchPath, toStoredRadio } from "../src/data/radioStations";
import { switchPositionsM } from "../src/data/sideTracks";

const standing: RideSound = {
  speedMps: 0,
  effort: 0,
  brakeLevel: 0,
  brakeChangePerS: 0,
  powered: true,
  curveRadiusM: null,
  passing: { closeness: 0, speedMps: 0 },
};
const profiles = loadTrains().map((t) => t.sound);

describe("Geräusche", () => {
  it("sind ohne Strom im Stand still", () => {
    for (const profile of profiles) {
      const levels = soundLevels(profile, { ...standing, powered: false });
      for (const { gain } of Object.values(levels)) expect(gain).toBe(0);
    }
  });

  it("bleiben bei jedem Tempo in hörbarem und ungefährlichem Rahmen", () => {
    for (const profile of profiles) {
      for (let speedMps = 0; speedMps <= 92; speedMps++) {
        const ride = { ...standing, speedMps, effort: 1, brakeLevel: 1, brakeChangePerS: -2, curveRadiusM: 180 };
        const levels = soundLevels(profile, { ...ride, passing: { closeness: 1, speedMps: 150 } });
        for (const { gain, hz } of Object.values(levels)) {
          expect(gain).toBeGreaterThanOrEqual(0);
          expect(gain).toBeLessThanOrEqual(1);
          expect(hz).toBeGreaterThan(20);
          expect(hz).toBeLessThan(6000);
        }
      }
    }
  });

  it("lässt den Antrieb beim Anfahren in Stufen singen", () => {
    const profile = { inverterHz: 480, motorHzPerKmh: 1.1, hornHz: [370] };
    expect(motorHz(profile, 5)).toBe(480);
    const tones = Array.from({ length: 160 }, (_, kmh) => motorHz(profile, kmh));
    const drops = tones.filter((hz, i) => i > 0 && hz < tones[i - 1]! - 50);
    expect(drops.length).toBeGreaterThanOrEqual(4);
  });

  it("quietscht nur in engen Kurven und nicht im Stand", () => {
    const squeal = (speedMps: number, curveRadiusM: number | null) =>
      soundLevels(profiles[0]!, { ...standing, speedMps, curveRadiusM }).curveSqueal.gain;
    expect(squeal(20, 300)).toBeGreaterThan(0);
    expect(squeal(20, 2000)).toBe(0);
    expect(squeal(0, 300)).toBe(0);
    expect(curveRadiusAt([{ startM: 100, lengthM: 50, radiusM: 300 }], 120)).toBe(300);
    expect(curveRadiusAt([{ startM: 100, lengthM: 50, radiusM: 300 }], 90)).toBeNull();
  });

  it("zählt jedes Drehgestell auf einer Weiche genau einmal", () => {
    const offsets = bogieOffsetsM([20, 20]);
    expect(offsets).toEqual([3, 17, 23, 37]);
    let clacks = 0;
    for (let m = 90; m < 160; m += 1.3) clacks += countClacks(offsets, [100], m, m + 1.3);
    expect(clacks).toBe(4);
  });

  it("findet die Weichen im eigenen Gleis", () => {
    const side = (points: [number, number][]) => ({
      path: points.map(([positionM, depthM]) => ({ positionM, depthM })),
    });
    const sideTracks = [
      side([[0, 0], [50, 4], [200, 4], [250, 0]]),
      side([[300, 4], [340, -4]]),
      side([[0, 4], [500, 4]]),
    ];
    expect(switchPositionsM({ sideTracks } as never)).toEqual([0, 250, 320]);
    const demo = loadTracks().find((t) => t.id === "demo-strecke")!;
    expect(switchPositionsM(demo).length).toBeGreaterThan(0);
  });

  it("hört einen Zug am lautesten, wenn er danebensteht", () => {
    const at = (frontM: number) => closeness(0, { frontM, direction: 1, lengthM: 100 });
    expect(at(50)).toBe(1);
    expect(at(-50)).toBeLessThan(at(-10));
  });
});

describe("Lautstärken", () => {
  it("nimmt für Fehlendes und Unsinn den Standard", () => {
    const stored: Record<string, string> = { "ton-radio": "0", "ton-horn": "35", "ton-rollen": "laut", "ton-gesamt": "900" };
    const volumes = readVolumes((param) => stored[param] ?? null);
    expect(volumes).toMatchObject({ radio: 0, horn: 35, rollen: 80, gesamt: 70 });
    expect(Object.keys(volumes)).toEqual([...VOLUME_NAMES]);
    expect(loudness(100)).toBe(1);
  });
});

describe("Radiosender", () => {
  const entry = { name: " SWR3 \t", url_resolved: "https://example.test/swr3.mp3", codec: "MP3", hls: 0 };

  it("übernimmt aus der Suche nur, was der Browser abspielen kann und darf", () => {
    const found = parseSearch([
      entry,
      { ...entry, url_resolved: "https://example.test/doppelt.mp3" },
      { ...entry, name: "unverschlüsselt", url_resolved: "http://example.test/a.mp3" },
      { ...entry, name: "HLS", hls: 1 },
      { ...entry, name: "verboten", url_resolved: "https://ice2.somafm.com/groovesalad-128-mp3" },
      { ...entry, name: "kaputt", url_resolved: "javascript:alert(1)" },
    ]);
    expect(found).toEqual([{ name: "SWR3", url: "https://example.test/swr3.mp3" }]);
  });

  it("sucht ohne Suchwort in Deutschland", () => {
    expect(searchPath("")).toContain("countrycode=DE");
    expect(searchPath("Jazz & Soul")).toContain("name=Jazz+%26+Soul");
  });

  it("übersteht Speichern und Lesen, auch mit unbrauchbarem Inhalt", () => {
    const choice = { stations: [{ name: "SWR3", url: "https://example.test/a" }], index: 0 };
    expect(parseRadio(toStoredRadio(choice))).toEqual(choice);
    expect(parseRadio({ ...toStoredRadio(choice), index: 7 }).index).toBe(0);
    for (const raw of [null, { version: 9 }, { version: 1, stations: [{ name: "x", url: "http://x" }], index: 0 }]) {
      expect(parseRadio(raw)).toEqual({ stations: [], index: 0 });
    }
  });
});

describe("Begrenzte Bildrate", () => {
  /** Gezeichnete Bilder je Sekunde auf einem Bildschirm mit leicht schwankendem Takt. */
  const measure = (screenHz: number, limitFps: number) => {
    const limiter = createFrameLimiter(limitFps);
    let drawn = 0;
    for (let i = 0; i < screenHz * 10; i++) {
      if (limiter.shouldDraw((i * 1000) / screenHz + Math.sin(i * 7) * 0.3)) drawn++;
    }
    return drawn / 10;
  };

  it.each([
    [165, 60],
    [165, 120],
    [120, 30],
    [120, 60],
    [120, 90],
    [60, 30],
    [60, 60],
  ])("trifft auf %i Hz die Grenze %i", (screenHz, limitFps) => {
    expect(Math.abs(measure(screenHz, limitFps) - limitFps)).toBeLessThanOrEqual(1);
  });

  it("bremst nie unter den Takt des Bildschirms und lässt „offen“ alles durch", () => {
    expect(measure(60, 90)).toBe(60);
    expect(measure(165, 0)).toBe(165);
  });

  it("holt nach einer Pause nichts nach", () => {
    const limiter = createFrameLimiter(30);
    limiter.shouldDraw(0);
    limiter.shouldDraw(5000);
    expect(limiter.shouldDraw(5006)).toBe(false);
  });
});
