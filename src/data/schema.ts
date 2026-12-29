import { z } from "zod";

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
  /** Länge jedes Wagenteils von vorn nach hinten; eine Lok hat genau einen. */
  carLengthsM: z.array(value).min(1),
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
});

export type TractionFile = z.infer<typeof tractionSchema>;
export type WagonFile = z.infer<typeof wagonSchema>;
