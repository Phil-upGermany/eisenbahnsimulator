import type { CabSpec } from "../sim/cab";
import type { NpcSpec } from "../sim/npc";
import type { Train, Vehicle } from "../sim/types";
import type { CabFile, ConsistFile, TrackFile, TractionFile, WagonFile } from "./schema";
import type { SpriteName } from "./spriteNames";

const KG_PER_T = 1000;
export const KMH_PER_MPS = 3.6;

export interface WagonOrder {
  wagon: WagonFile;
  count: number;
  loaded: boolean;
}

export interface VehicleLook {
  sprite: SpriteName;
  lengthM: number;
}

/** Bilder und Längen in derselben Reihenfolge wie `buildTrain(...).vehicles`. */
export function vehicleLooks(unit: TractionFile, order?: WagonOrder): VehicleLook[] {
  const looks: VehicleLook[] = unit.carLengthsM.map((car, i) => ({
    sprite: unit.carSprites[i] ?? unit.carSprites[0]!,
    lengthM: car.value,
  }));
  if (order) {
    const { wagon, count, loaded } = order;
    for (let i = 0; i < count; i++) {
      looks.push({
        sprite: loaded ? wagon.loadedSprite : wagon.sprite,
        lengthM: wagon.lengthM.value,
      });
    }
  }
  return looks;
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
  return consist.vehicles.flatMap((vehicle): VehicleLook[] => {
    if ("trainId" in vehicle) {
      const unit = units.find((u) => u.id === vehicle.trainId);
      if (!unit) throw new Error(`${consist.id}: Triebfahrzeug "${vehicle.trainId}" fehlt`);
      return vehicleLooks(unit);
    }
    if ("wagonId" in vehicle) {
      const wagon = wagons.find((w) => w.id === vehicle.wagonId);
      if (!wagon) throw new Error(`${consist.id}: Wagen "${vehicle.wagonId}" fehlt`);
      const sprite = vehicle.loaded ? wagon.loadedSprite : wagon.sprite;
      return Array(vehicle.count).fill({ sprite, lengthM: wagon.lengthM.value });
    }
    return Array(vehicle.count).fill({ sprite: vehicle.sprite, lengthM: vehicle.lengthM.value });
  });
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

/** Baut aus den Datendateien einen Zug für die Physik und rechnet in SI um. */
export function buildTrain(unit: TractionFile, order?: WagonOrder): Train {
  const totalLengthM = unit.carLengthsM.reduce((sum, car) => sum + car.value, 0);
  // Masse, Luftwiderstand und Bremskraft eines Triebzugs verteilen sich nach Wagenlänge.
  const vehicles: Vehicle[] = unit.carLengthsM.map((car) => {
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

  let maxSpeedKmh = unit.maxSpeedKmh.value;
  if (order && order.count > 0) {
    const { wagon, count, loaded } = order;
    const massT = wagon.emptyMassT.value + (loaded ? wagon.maxPayloadT.value : 0);
    const brake = loaded ? wagon.pneumaticBrakeForceLoadedKn : wagon.pneumaticBrakeForceEmptyKn;
    for (let i = 0; i < count; i++) {
      vehicles.push({
        lengthM: wagon.lengthM.value,
        massKg: massT * KG_PER_T,
        rotatingMassFactor: wagon.rotatingMassFactor.value,
        rollingCoefficient: wagon.rollingResistanceNPerKn.value / 1000,
        airDragNPerMps2: wagon.airDragNPerMps2.value,
        pneumaticBrakeForceN: brake.value * 1000,
        brakeApplyS: wagon.brakeApplyS.value,
        brakeReleaseS: wagon.brakeReleaseS.value,
      });
    }
    maxSpeedKmh = Math.min(maxSpeedKmh, wagon.maxSpeedKmh.value);
  }

  return {
    vehicles,
    traction: {
      startingForceN: unit.startingTractiveEffortKn.value * 1000,
      maxPowerW: unit.maxPowerKw.value * 1000,
      drivenMassKg: unit.drivenMassT.value * KG_PER_T,
      maxSpeedMps: maxSpeedKmh / KMH_PER_MPS,
      electricBrakeForceN: unit.electricBrakeForceKn.value * 1000,
      electricBrakePowerW: unit.electricBrakePowerKw.value * 1000,
    },
    supply: {
      voltageV: unit.supplyVoltageKv.value * 1000,
      efficiency: unit.drivetrainEfficiency.value,
      auxiliaryPowerW: unit.auxiliaryPowerKw.value * 1000,
    },
    brakeSignalSpeedMps: unit.brakeSignalSpeedMps.value,
  };
}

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
