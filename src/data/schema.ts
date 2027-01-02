import { z } from "zod";
import { SCENERY_NAMES, SPRITE_NAMES } from "./spriteNames";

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
  /** So viele gleiche Triebzüge lassen sich höchstens kuppeln; fehlt bei Loks. */
  maxCoupled: value.optional(),
  seats: value.optional(),
  supplyVoltageKv: value,
  drivetrainEfficiency: value,
  auxiliaryPowerKw: value,
  /** Klang, siehe `SoundProfile` in `src/audio/levels.ts`. */
  sound: z.strictObject({
    inverterHz: z.number().positive(),
    motorHzPerKmh: z.number().positive(),
    hornHz: z.array(z.number().positive()).min(1),
    estimate: z.string().min(1),
  }),
});

export const wagonSchema = z.strictObject({
  ...common,
  ...running,
  kind: z.literal("wagon"),
  lengthM: value,
  maxPayloadT: value,
  pneumaticBrakeForceEmptyKn: value,
  pneumaticBrakeForceLoadedKn: value,
  /** So heißt ein Zug aus Lok und diesen Wagen in der Zugauswahl. */
  trainName: z.string().min(1),
  /** Reisezug- oder Güterwagen; beide fahren nicht in einem Zug. */
  category: z.enum(["passenger", "freight"]),
  /** Was er befördert, z. B. „Container“. */
  cargo: z.string().min(1),
  seats: value.optional(),
  /** Bilder leer und beladen; mehrere wechseln sich im Zug ab. */
  sprites: z.array(z.enum(SPRITE_NAMES)).min(1),
  loadedSprites: z.array(z.enum(SPRITE_NAMES)).min(1),
  emptyName: z.string().min(1).default("leer"),
  loadedName: z.string().min(1).default("beladen"),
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

const signalShape = z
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
      z.strictObject({ type: z.literal("train"), trainId: z.string().min(1), clearM: z.number() }),
      z.strictObject({ type: z.literal("junction") }),
    ]),
    ...origin,
  })
  .refine((v) => hasOrigin(v as { source?: string; estimate?: string }), originMessage);
const distantMessage = { message: "Das Vorsignal muss vor dem Hauptsignal stehen" };
const signal = signalShape.refine(
  (s) => s.distantPositionM === null || s.distantPositionM < s.positionM,
  distantMessage,
);
/** Signal der Gegenrichtung: Der Zug kommt von der anderen Seite. */
const backSignal = signalShape.refine(
  (s) => s.distantPositionM === null || s.distantPositionM > s.positionM,
  distantMessage,
);

/** Kurve in Fahrtrichtung steigender Lage; `left` biegt vom Betrachter weg. */
const curve = z.strictObject({
  startM: z.number(),
  lengthM: z.number().positive(),
  radiusM: z.number().positive(),
  turn: z.enum(["left", "right"]),
});

const id = z.string().regex(/^[a-z0-9-]+$/);
/** Abstand in die Tiefe: positiv = hinter dem befahrenen Gleis, negativ = davor. */
const depthM = z.number().min(-160).max(160);

/** Weiteres Gleis mit abgestellten Zügen. */
const sideTrack = z
  .strictObject({
    id,
    /**
     * Verlauf: An den genannten Stellen hat das Gleis die genannte Tiefe, dazwischen liegt
     * ein weicher Bogen. Trifft es dabei die Tiefe eines anderen Gleises (0 = das
     * befahrene), ist dort eine Weiche.
     */
    path: z.array(z.strictObject({ positionM: z.number(), depthM })).min(2),
    /** Züge aus `content/consists/`, die hier stehen. */
    parked: z
      .array(
        z.strictObject({
          consist: id,
          frontM: z.number(),
          /** Wohin die Spitze zeigt: 1 = in Fahrtrichtung, -1 = entgegen. */
          facing: z.union([z.literal(1), z.literal(-1)]).default(1),
        }),
      )
      .default([]),
    /** Signale an diesem Gleis, nur als Bild. */
    signals: z.array(z.strictObject({ positionM: z.number(), stop: z.boolean() })).default([]),
  })
  .refine((t) => t.path.every((p, i) => i === 0 || p.positionM > t.path[i - 1]!.positionM), {
    message: "'path' muss nach positionM aufsteigend sortiert sein",
  });

/** Zug, der von selbst fährt. */
const npcTrain = z
  .strictObject({
    id,
    /** Name in Meldungen. */
    name: z.string().min(1),
    /** Zugzusammenstellung aus `content/consists/`. */
    consist: id,
    /** Gleise in Fahrreihenfolge; "haupt" ist das befahrene Gleis. */
    route: z.array(id).min(1),
    startM: z.number(),
    endM: z.number(),
    speedKmh: z.number().positive(),
    triggerM: z.number(),
    delayS: z.number().nonnegative().default(0),
    waiting: z.boolean().default(false),
  })
  .refine((t) => t.startM !== t.endM, { message: "startM und endM müssen verschieden sein" });

/**
 * Was nur für die Gegenrichtung gilt. Alle Lagen zählen wie im Rest der Datei, ein Zug
 * der Gegenrichtung fährt also zu kleineren Werten.
 */
const backDirection = z.strictObject({
  /** Gleise, die er nacheinander befährt; "haupt" ist das Gleis der Hauptrichtung. */
  route: z.array(id).min(1),
  /** Gleise, auf denen ihm andere Züge entgegenkommen. */
  opposite: z.array(id).default(["haupt"]),
  signals: z.array(backSignal).default([]),
  npcTrains: z.array(npcTrain).default([]),
});

/** Landschaft ab einer Stelle, bis die nächste beginnt. */
export const ZONE_KINDS = [
  "stadt",
  "vorort",
  "wald",
  "feld",
  "dorf",
  "industrie",
  "fluss",
] as const;

/** Bahnsteig zwischen den Gleisen, `depthM` ist die vordere Kante. */
const platform = z.strictObject({
  startM: z.number(),
  endM: z.number(),
  depthM,
  widthM: z.number().positive(),
  roof: z.boolean().default(false),
});

const scenery = z.strictObject({
  kind: z.enum(SCENERY_NAMES),
  positionM: z.number(),
  depthM,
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
    npcTrains: z.array(npcTrain).default([]),
    back: backDirection.optional(),
    zones: z.array(z.strictObject({ startM: z.number(), kind: z.enum(ZONE_KINDS) })).default([]),
    platforms: z.array(platform).default([]),
    /** Lärmschutzwände, nur hinter den Gleisen. */
    walls: z
      .array(z.strictObject({ startM: z.number(), endM: z.number(), depthM: depthM.positive() }))
      .default([]),
    /** So weit reicht der Boden hinter das Gleis; dahinter verschwindet alles. */
    groundDepthM: z.number().positive().default(16),
    scenery: z.array(scenery).default([]),
    stations: z
      .array(
        z.strictObject({
          name: z.string().min(1),
          positionM: z.number(),
          platformLengthM: z.number().positive(),
          /** Name einer Zeichnung in `content/graphics/` (ohne .svg). */
          building: id.optional(),
          buildingDepthM: z.number().positive().default(12),
          /** Ohne Angabe ein Viertel der Bahnsteiglänge vor dem Haltepunkt. */
          buildingPositionM: z.number().optional(),
          /** Platz, den das Gebäude braucht; dort steht sonst nichts. */
          buildingWidthM: z.number().positive().default(30),
          platformWidthM: z.number().positive().default(2.7),
          /** Vordere Kante des Bahnsteigs; negativ = vor dem eigenen Gleis. */
          platformDepthM: depthM.default(1.8),
          platformRoof: z.boolean().default(false),
        }),
      )
      /** Reine Verbindungen im Netz haben keine; wählbar ist eine Strecke erst ab zwei. */
      .default([]),
  })
  .refine((t) => t.grades.every((g, i) => i === 0 || g.startM > t.grades[i - 1]!.startM), {
    message: "'grades' muss nach startM aufsteigend sortiert sein",
  })
  .refine((t) => t.speedLimits.every((l, i) => i === 0 || l.startM > t.speedLimits[i - 1]!.startM), {
    message: "'speedLimits' muss nach startM aufsteigend sortiert sein",
  });

/** Weiter geht es am Ende eines Abschnitts; der erste Eintrag ist die Hauptrichtung. */
const nextSection = z.strictObject({
  to: id,
  turn: z.enum(["left", "straight", "right"]),
  /** Richtungsangabe für den Wegweiser, z. B. "Talbahn". */
  label: z.string().min(1),
  /** Nebengleis der Hauptrichtung, das diesen Abzweig dort darstellt. */
  via: id.optional(),
});

/** Abschnitt des Netzes: ein Stück einer Streckendatei, in Richtung steigender Lage befahren. */
const section = z
  .strictObject({
    id,
    track: id,
    fromM: z.number(),
    toM: z.number(),
    next: z.array(nextSection).min(1),
    /** Dasselbe für die Gegenrichtung, also am Anfang des Abschnitts. */
    back: z.array(nextSection).default([]),
    /** Verlauf auf der Karte, in beliebigen Einheiten. */
    map: z.array(z.tuple([z.number(), z.number()])).min(2),
    /**
     * Stücke, auf denen das Gegengleis eines Ringabschnitts mit zu sehen ist, z. B. weil
     * sich die Strecken dort erst trennen: `atM` hier entspricht `fromM` dort.
     */
    shared: z
      .array(z.strictObject({ atM: z.number(), lengthM: z.number().positive(), section: id, fromM: z.number() }))
      .default([]),
  })
  .refine((s) => s.toM > s.fromM, { message: "toM muss größer als fromM sein" });

/** Netz aus mehreren Strecken. */
export const networkSchema = z.strictObject({
  id: common.id,
  name: common.name,
  note: z.string().min(1),
  sources: common.sources,
  /** Bahnhof, an dem die Fahrt ohne andere Wahl beginnt. */
  start: z.string().min(1),
  sections: z.array(section).min(1),
  /** Abschnitte des Rings in Fahrtrichtung. */
  ring: z.array(id).min(1),
  /** Kennung des Gleises, auf dem der Gegenverkehr den Ring befährt. */
  oppositeTrack: id,
  /** Züge, die dauerhaft auf dem Gegengleis kreisen. */
  trains: z
    .array(
      z.strictObject({
        id,
        name: z.string().min(1),
        consist: id,
        section: id,
        startM: z.number(),
        maxSpeedKmh: z.number().positive(),
        /** Haltezeit an jedem Bahnhof; 0 = fährt durch. */
        stopS: z.number().nonnegative(),
      }),
    )
    .default([]),
});

export type NetworkFile = z.infer<typeof networkSchema>;

export type ZoneKind = (typeof ZONE_KINDS)[number];
export type TrackFile = z.infer<typeof trackSchema>;

export type TractionFile = z.infer<typeof tractionSchema>;
export type WagonFile = z.infer<typeof wagonSchema>;

/**
 * Zusammenstellung eines fremden Zuges, von vorn nach hinten. Er wird nur gezeichnet,
 * deshalb genügen Bild und Länge.
 */
export const consistSchema = z.strictObject({
  ...common,
  /** Fernverkehr, Nahverkehr oder Güterzug; bestimmt die Farbe auf der Karte. */
  kind: z.enum(["fern", "nah", "gueter"]),
  vehicles: z
    .array(
      z.union([
        /** Triebfahrzeug aus `content/trains/`. */
        z.strictObject({ trainId: id }),
        /** Wagen aus `content/wagons/`. */
        z.strictObject({ wagonId: id, count: z.number().int().positive(), loaded: z.boolean() }),
      ]),
    )
    .min(1),
});

export type ConsistFile = z.infer<typeof consistSchema>;
