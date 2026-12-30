import { z } from "zod";
import { SPRITE_NAMES } from "./spriteNames";

/**
 * Jede technische Zahl braucht eine Herkunft: entweder `source`
 * (Kürzel aus `sources`) oder `estimate` (Begründung der Schätzung).
 */
const value = z
  .strictObject({
    value: z.number().positive(),
    source: z.string().optional(),
    estimate: z.string().min(1).optional(),
  })
  .refine((v) => (v.source === undefined) !== (v.estimate === undefined), {
    message: "Genau eines angeben: 'source' oder 'estimate'",
  });

const source = z.strictObject({
  title: z.string().min(1),
  url: z.url(),
  accessed: z.iso.date(),
});

const common = {
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  sources: z.record(z.string(), source),
};

/** Werte, die jedes Fahrzeug für die Fahrphysik braucht. */
const running = {
  emptyMassT: value,
  maxSpeedKmh: value,
  rotatingMassFactor: value,
  rollingResistanceNPerKn: value,
  /** Luftwiderstand in N je (m/s)^2; beim Triebzug für den ganzen Zug. */
  airDragNPerMps2: value,
  /** Zeit, bis die Druckluftbremse voll angelegt bzw. gelöst ist. */
  brakeApplyS: value,
  brakeReleaseS: value,
};

/** Triebfahrzeug: Triebzug oder Lok. Einheiten stehen im Namen. */
export const tractionSchema = z.strictObject({
  ...common,
  ...running,
  kind: z.enum(["multipleUnit", "locomotive"]),
  /** Kennung des Führerstands aus `content/cabs/`. */
  cab: z.string().min(1),
  /** Länge jedes Wagenteils von vorn nach hinten; eine Lok hat genau einen. */
  carLengthsM: z.array(value).min(1),
  /** Bild je Wagenteil, in derselben Reihenfolge wie `carLengthsM`. */
  carSprites: z.array(z.enum(SPRITE_NAMES)).min(1),
  /** Masse auf den angetriebenen Achsen, begrenzt die Zugkraft (Haftung). */
  drivenMassT: value,
  continuousPowerKw: value,
  /** Höchste Leistung am Rad, die das Spiel zulässt. */
  maxPowerKw: value,
  startingTractiveEffortKn: value,
  electricBrakeForceKn: value,
  electricBrakePowerKw: value,
  pneumaticBrakeForceKn: value,
  brakeSignalSpeedMps: value,
  supplyVoltageKv: value,
  drivetrainEfficiency: value,
  auxiliaryPowerKw: value,
});

export const wagonSchema = z.strictObject({
  ...common,
  ...running,
  kind: z.literal("wagon"),
  lengthM: value,
  maxPayloadT: value,
  pneumaticBrakeForceEmptyKn: value,
  pneumaticBrakeForceLoadedKn: value,
  sprite: z.enum(SPRITE_NAMES),
  loadedSprite: z.enum(SPRITE_NAMES),
});

/** Herkunft einer Angabe: `source` oder `estimate`. */
const origin = {
  source: z.string().optional(),
  estimate: z.string().min(1).optional(),
};
const hasOrigin = (v: { source?: string | undefined; estimate?: string | undefined }) =>
  (v.source === undefined) !== (v.estimate === undefined);
const originMessage = { message: "Genau eines angeben: 'source' oder 'estimate'" };

const step = z.number().positive().max(1);
const control = <T extends z.ZodRawShape>(shape: T) =>
  z.strictObject({ ...shape, ...origin }).refine((v) => hasOrigin(v as { source?: string; estimate?: string }), originMessage);

/** Führerstand, zusammengesetzt aus Bausteinen. */
export const cabSchema = z
  .strictObject({
    ...common,
    controls: z.array(
      z.discriminatedUnion("type", [
        control({
          type: z.literal("driveLever"),
          step,
          pneumaticShare: z.number().min(0).max(1),
        }),
        control({ type: z.literal("trainBrake"), step }),
        control({ type: z.literal("directBrake"), step }),
        control({ type: z.literal("reverser"), style: z.enum(["buttons", "lever"]) }),
        control({
          type: z.literal("afb"),
          stepKmh: z.number().positive(),
          maxKmh: z.number().positive(),
        }),
      ]),
    ),
    displays: z.array(z.enum(["speed", "tractiveForce", "power", "current"])).min(1),
  })
  .refine(
    (cab) =>
      ["driveLever", "trainBrake", "reverser"].every((type) =>
        cab.controls.some((c) => c.type === type),
      ) && new Set(cab.controls.map((c) => c.type)).size === cab.controls.length,
    { message: "driveLever, trainBrake und reverser sind Pflicht, jedes höchstens einmal" },
  );

export type CabFile = z.infer<typeof cabSchema>;

const signal = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string().min(1),
    trackNo: z.number().int().positive(),
    positionM: z.number(),
    distantPositionM: z.number().nullable(),
    behaviour: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("departure"), redS: z.number().nonnegative() }),
      z.strictObject({
        type: z.literal("random"),
        chance: z.number().min(0).max(1),
        minWaitS: z.number().nonnegative(),
        maxWaitS: z.number().nonnegative(),
      }),
    ]),
    ...origin,
  })
  .refine((v) => hasOrigin(v as { source?: string; estimate?: string }), originMessage)
  .refine((s) => s.distantPositionM === null || s.distantPositionM < s.positionM, {
    message: "Das Vorsignal muss vor dem Hauptsignal stehen",
  });

/** Kurve in Fahrtrichtung steigender Lage; `left` biegt vom Betrachter weg. */
const curve = z.strictObject({
  startM: z.number(),
  lengthM: z.number().positive(),
  radiusM: z.number().positive(),
  turn: z.enum(["left", "right"]),
});

/** Weiche: Auf `lengthM` Metern geht das Gleis in das Gleis mit der Tiefe `depthM` über. */
const trackSwitch = z.strictObject({
  lengthM: z.number().positive(),
  /** 0 = das befahrene Gleis. */
  depthM: z.number().min(-20).max(20).default(0),
});

/** Weiteres Gleis neben dem befahrenen, mit Weichen und abgestellten Zügen. */
const sideTrack = z
  .strictObject({
    startM: z.number(),
    endM: z.number(),
    /** Abstand in die Tiefe: positiv = hinter dem eigenen Gleis, negativ = davor. */
    depthM: z.number().min(-20).max(20),
    /** Weiche am Anfang: Das Gleis zweigt in Fahrtrichtung ab. */
    startSwitch: trackSwitch.optional(),
    /** Weiche am Ende: Das Gleis mündet in Fahrtrichtung ein. */
    endSwitch: trackSwitch.optional(),
    parked: z
      .array(
        z.strictObject({
          /** Kennung eines Triebfahrzeugs aus `content/trains/`. */
          trainId: z.string().min(1),
          frontM: z.number(),
          wagons: z.number().int().nonnegative().default(0),
          loaded: z.boolean().default(false),
        }),
      )
      .default([]),
  })
  .refine((t) => t.endM > t.startM, { message: "endM muss hinter startM liegen" })
  .refine(
    (t) => (t.startSwitch?.lengthM ?? 0) + (t.endSwitch?.lengthM ?? 0) <= t.endM - t.startM,
    { message: "Die Weichen sind zusammen länger als das Gleis" },
  );

const scenery = z.strictObject({
  kind: z.enum(["tree", "fir", "house"]),
  positionM: z.number(),
  depthM: z.number().min(-20).max(16),
});

/** Strecke. Dieselben Daten soll später auch die Karte verwenden. */
export const trackSchema = z
  .strictObject({
    id: common.id,
    name: common.name,
    /** Herkunft der Angaben und was davon angenommen ist. */
    note: z.string().min(1),
    startM: z.number(),
    endM: z.number(),
    sources: common.sources,
    speedLimits: z
      .array(
        z
          .strictObject({ startM: z.number(), speedKmh: z.number().positive(), ...origin })
          .refine(hasOrigin, originMessage),
      )
      .min(1),
    grades: z.array(z.strictObject({ startM: z.number(), gradePermille: z.number() })).min(1),
    signals: z.array(signal),
    curves: z.array(curve).default([]),
    sideTracks: z.array(sideTrack).default([]),
    scenery: z.array(scenery).default([]),
    stations: z
      .array(
        z.strictObject({
          name: z.string().min(1),
          positionM: z.number(),
          platformLengthM: z.number().positive(),
          /** Name einer Zeichnung in `content/graphics/` (ohne .svg). */
          building: z.string().regex(/^[a-z0-9-]+$/).optional(),
        }),
      )
      .min(2),
  })
  .refine((t) => t.grades.every((g, i) => i === 0 || g.startM > t.grades[i - 1]!.startM), {
    message: "'grades' muss nach startM aufsteigend sortiert sein",
  })
  .refine((t) => t.speedLimits.every((l, i) => i === 0 || l.startM > t.speedLimits[i - 1]!.startM), {
    message: "'speedLimits' muss nach startM aufsteigend sortiert sein",
  });

export type TrackFile = z.infer<typeof trackSchema>;

export type TractionFile = z.infer<typeof tractionSchema>;
export type WagonFile = z.infer<typeof wagonSchema>;
