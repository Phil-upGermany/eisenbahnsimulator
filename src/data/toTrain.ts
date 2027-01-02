import type { CabSpec } from "../sim/cab";
import type { NpcSpec } from "../sim/npc";
import type { Train, Vehicle } from "../sim/types";
import { resolveParts, unitsOf, type ResolvedPart, type WagonOrder } from "./formation";
import type { CabFile, ConsistFile, TrackFile, TractionFile, WagonFile } from "./schema";
import type { SpriteName } from "./spriteNames";

const KG_PER_T = 1000;
export const KMH_PER_MPS = 3.6;

export interface VehicleLook {
  sprite: SpriteName;
  lengthM: number;
}

/** Bilder und Längen in derselben Reihenfolge wie `buildTrainFrom(...).vehicles`. */
export function looksFrom(parts: ResolvedPart[]): VehicleLook[] {
  return parts.flatMap((part): VehicleLook[] => {
    if ("unit" in part) {
      const { carLengthsM, carSprites } = part.unit;
      return carLengthsM.map((car, i) => ({
        sprite: carSprites[i] ?? carSprites[0]!,
        lengthM: car.value,
      }));
    }
    const { wagon, count, loaded } = part;
    const sprites = loaded ? wagon.loadedSprites : wagon.sprites;
    return Array.from({ length: count }, (_, i) => ({
      sprite: sprites[i % sprites.length]!,
      lengthM: wagon.lengthM.value,
    }));
  });
}

/** Bilder und Längen eines fremden Zuges, von vorn nach hinten. */
export function looksOfConsist(
  id: string,
  consists: ConsistFile[],
  units: TractionFile[],
  wagons: WagonFile[],
): VehicleLook[] {
  const consist = consists.find((c) => c.id === id);
  if (!consist) throw new Error(`Zug "${id}" fehlt in content/consists/`);
  return looksFrom(resolveParts(consist.vehicles, { units, wagons }));
}

/** Züge, die auf einer Strecke von selbst fahren. */
export function buildNpcs(track: TrackFile, looksOf: (id: string) => VehicleLook[]): NpcSpec[] {
  return track.npcTrains.map((t) => ({
    id: t.id,
    name: t.name,
    lengthM: looksOf(t.consist).reduce((sum, look) => sum + look.lengthM, 0),
    startM: t.startM,
    endM: t.endM,
    speedMps: t.speedKmh / KMH_PER_MPS,
    triggerM: t.triggerM,
    delayS: t.delayS,
    waiting: t.waiting,
  }));
}

/** Masse, Luftwiderstand und Bremskraft eines Triebzugs verteilen sich nach Wagenlänge. */
function unitVehicles(unit: TractionFile): Vehicle[] {
  const totalLengthM = unit.carLengthsM.reduce((sum, car) => sum + car.value, 0);
  return unit.carLengthsM.map((car) => {
    const share = car.value / totalLengthM;
    return {
      lengthM: car.value,
      massKg: unit.emptyMassT.value * KG_PER_T * share,
      rotatingMassFactor: unit.rotatingMassFactor.value,
      rollingCoefficient: unit.rollingResistanceNPerKn.value / 1000,
      airDragNPerMps2: unit.airDragNPerMps2.value * share,
      pneumaticBrakeForceN: unit.pneumaticBrakeForceKn.value * 1000 * share,
      brakeApplyS: unit.brakeApplyS.value,
      brakeReleaseS: unit.brakeReleaseS.value,
    };
  });
}

function wagonVehicles({ wagon, count, loaded }: WagonOrder): Vehicle[] {
  const massT = wagon.emptyMassT.value + (loaded ? wagon.maxPayloadT.value : 0);
  const brake = loaded ? wagon.pneumaticBrakeForceLoadedKn : wagon.pneumaticBrakeForceEmptyKn;
  return Array.from({ length: count }, () => ({
    lengthM: wagon.lengthM.value,
    massKg: massT * KG_PER_T,
    rotatingMassFactor: wagon.rotatingMassFactor.value,
    rollingCoefficient: wagon.rollingResistanceNPerKn.value / 1000,
    airDragNPerMps2: wagon.airDragNPerMps2.value,
    pneumaticBrakeForceN: brake.value * 1000,
    brakeApplyS: wagon.brakeApplyS.value,
    brakeReleaseS: wagon.brakeReleaseS.value,
  }));
}

/**
 * Baut aus den Datendateien einen Zug für die Physik und rechnet in SI um. Alle
 * Triebfahrzeuge ziehen gemeinsam: Kräfte und Leistungen werden addiert. Das ist bei
 * gleichen Loks genau, bei verschiedenen etwas zu stark.
 */
export function buildTrainFrom(parts: ResolvedPart[]): Train {
  const units = unitsOf(parts);
  const lead = units[0];
  if (!lead) throw new Error("Ein Zug braucht ein Triebfahrzeug");
  const total = (read: (unit: TractionFile) => number) => units.reduce((sum, u) => sum + read(u), 0);
  const speeds = parts.flatMap((part) =>
    "unit" in part
      ? [part.unit.maxSpeedKmh.value]
      : part.count > 0
        ? [part.wagon.maxSpeedKmh.value]
        : [],
  );
  return {
    vehicles: parts.flatMap((part) => ("unit" in part ? unitVehicles(part.unit) : wagonVehicles(part))),
    traction: {
      startingForceN: total((u) => u.startingTractiveEffortKn.value) * 1000,
      maxPowerW: total((u) => u.maxPowerKw.value) * 1000,
      drivenMassKg: total((u) => u.drivenMassT.value) * KG_PER_T,
      maxSpeedMps: Math.min(...speeds) / KMH_PER_MPS,
      electricBrakeForceN: total((u) => u.electricBrakeForceKn.value) * 1000,
      electricBrakePowerW: total((u) => u.electricBrakePowerKw.value) * 1000,
    },
    supply: {
      voltageV: lead.supplyVoltageKv.value * 1000,
      efficiency: lead.drivetrainEfficiency.value,
      auxiliaryPowerW: total((u) => u.auxiliaryPowerKw.value) * 1000,
    },
    brakeSignalSpeedMps: lead.brakeSignalSpeedMps.value,
  };
}

/** Ein Triebfahrzeug, auf Wunsch mit einer Art Wagen. */
export const buildTrain = (unit: TractionFile, order?: WagonOrder): Train =>
  buildTrainFrom(order ? [{ unit }, order] : [{ unit }]);

/** Übersetzt die Führerstanddatei in das, was die Führerstandlogik braucht. */
export function buildCab(file: CabFile): CabSpec {
  const find = <T extends CabFile["controls"][number]["type"]>(type: T) =>
    file.controls.find(
      (c): c is Extract<CabFile["controls"][number], { type: T }> => c.type === type,
    );
  const drive = find("driveLever")!;
  const afb = find("afb");
  return {
    driveLever: { step: drive.step, pneumaticShare: drive.pneumaticShare },
    trainBrakeStep: find("trainBrake")!.step,
    directBrakeStep: find("directBrake")?.step ?? null,
    afb: afb ? { stepKmh: afb.stepKmh, maxKmh: afb.maxKmh } : null,
  };
}
