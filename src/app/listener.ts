/** Hört der Fahrt zu: aus Zug, Strecke und anderen Zügen wird, was gerade klingt. */
import { bogieOffsetsM, closeness, countClacks, curveRadiusAt } from "../audio/levels";
import type { SoundFrame } from "../audio/sound";
import { switchPositionsM } from "../data/sideTracks";
import type { NpcView } from "../sim/npc";
import type { StepResult, Train } from "../sim/types";
import { lengthOf, type Leg } from "./journey";

/** Springt der Zug weiter (nach dem Wenden), ist er nicht über Weichen gefahren. */
const JUMP_M = 50;
/** So schnell fährt nichts aneinander vorbei; dann ist ein Zug nur versetzt worden. */
const TOO_FAST_MPS = 200;

interface Heard {
  state: StepResult;
  pantograph: number;
  leg: Leg;
  /** In derselben Reihenfolge wie `leg.moving`. */
  views: NpcView[];
}

export function createListener({ vehicles, traction }: Train) {
  const bogiesM = bogieOffsetsM(vehicles.map((v) => v.lengthM));
  let heardLeg: Leg | null = null;
  let switchesM: number[] = [];
  let heardM: number | null = null;
  let heardBrake = 0;
  let heardTrains: number[] = [];

  /** Was in den letzten `dtS` Sekunden zu hören war. */
  return (dtS: number, { state, pantograph, leg, views }: Heard): SoundFrame => {
    const { positionM, speedMps, brakeLevels, tractiveForceN, wheelPowerW } = state;
    if (heardLeg !== leg) {
      heardLeg = leg;
      switchesM = switchPositionsM(leg.track);
      heardTrains = [];
    }
    const fromM = heardM ?? positionM;
    const movedM = positionM - fromM;
    // Der vordere Teil des Zuges, denn dort sitzt man.
    const near = brakeLevels.slice(0, 4);
    const brakeLevel = near.reduce((sum, level) => sum + level, 0) / near.length;
    const passing = { closeness: 0, speedMps: 0 };
    views.forEach(({ visible, frontM }, i) => {
      const { looks, direction } = leg.moving[i]!;
      const lengthM = lengthOf(looks);
      const close = visible ? closeness(positionM, { frontM, direction, lengthM }) : 0;
      const before = heardTrains[i];
      if (close <= passing.closeness || before === undefined) return;
      const relativeMps = Math.abs(frontM - before - movedM) / dtS;
      if (relativeMps < TOO_FAST_MPS) {
        Object.assign(passing, { closeness: close, speedMps: relativeMps });
      }
    });
    heardTrains = views.map((v) => v.frontM);
    const frame: SoundFrame = {
      speedMps: Math.abs(speedMps),
      effort: Math.max(
        tractiveForceN / traction.startingForceN,
        wheelPowerW / traction.maxPowerW,
        -wheelPowerW / traction.electricBrakePowerW,
      ),
      brakeLevel,
      brakeChangePerS: (brakeLevel - heardBrake) / dtS,
      powered: pantograph >= 1,
      curveRadiusM: curveRadiusAt(leg.track.curves, positionM),
      passing,
      clacks: Math.abs(movedM) < JUMP_M ? countClacks(bogiesM, switchesM, fromM, positionM) : 0,
    };
    heardM = positionM;
    heardBrake = brakeLevel;
    return frame;
  };
}
