import type { Train, Vehicle } from "../sim/types";
import type { TractionFile, WagonFile } from "./schema";

const KG_PER_T = 1000;
const KMH_PER_MPS = 3.6;

export interface WagonOrder {
  wagon: WagonFile;
  count: number;
  loaded: boolean;
}

/** Baut aus den Datendateien einen Zug für die Physik und rechnet in SI um. */
export function buildTrain(unit: TractionFile, order?: WagonOrder): Train {
  const totalLengthM = unit.carLengthsM.reduce((sum, car) => sum + car.value, 0);
  // Masse und Luftwiderstand eines Triebzugs verteilen sich nach Wagenlänge.
  const vehicles: Vehicle[] = unit.carLengthsM.map((car) => ({
    lengthM: car.value,
    massKg: (unit.emptyMassT.value * KG_PER_T * car.value) / totalLengthM,
    rotatingMassFactor: unit.rotatingMassFactor.value,
    rollingCoefficient: unit.rollingResistanceNPerKn.value / 1000,
    airDragNPerMps2: (unit.airDragNPerMps2.value * car.value) / totalLengthM,
  }));

  let maxSpeedKmh = unit.maxSpeedKmh.value;
  if (order && order.count > 0) {
    const { wagon, count, loaded } = order;
    const massT = wagon.emptyMassT.value + (loaded ? wagon.maxPayloadT.value : 0);
    for (let i = 0; i < count; i++) {
      vehicles.push({
        lengthM: wagon.lengthM.value,
        massKg: massT * KG_PER_T,
        rotatingMassFactor: wagon.rotatingMassFactor.value,
        rollingCoefficient: wagon.rollingResistanceNPerKn.value / 1000,
        airDragNPerMps2: wagon.airDragNPerMps2.value,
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
    },
  };
}
