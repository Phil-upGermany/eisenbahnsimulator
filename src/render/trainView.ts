import { Container, Sprite } from "pixi.js";
import type { VehicleLook } from "../data/toTrain";
import { elevationAtM } from "../sim/track";
import type { GradeSection } from "../sim/types";
import { lookKey, PIXELS_PER_M, type Atlas } from "./atlas";

export function createTrainView(looks: VehicleLook[], atlas: Atlas) {
  const view = new Container();
  const sprites = looks.map((look) => {
    const sprite = new Sprite(atlas(lookKey(look)));
    sprite.anchor.set(0.5, 1);
    sprite.scale.set(1 / PIXELS_PER_M);
    view.addChild(sprite);
    return sprite;
  });

  return {
    view,
    update(frontM: number, grades: GradeSection[], leftM: number, rightM: number) {
      let offsetM = 0;
      looks.forEach((look, i) => {
        const centreM = frontM - offsetM - look.lengthM / 2;
        offsetM += look.lengthM;
        const sprite = sprites[i]!;
        sprite.visible =
          centreM + look.lengthM > leftM && centreM - look.lengthM < rightM;
        if (!sprite.visible) return;
        // Starr zwischen den beiden Wagenenden: Geknickt wird nur an der Kupplung.
        const noseM = elevationAtM(grades, centreM + look.lengthM / 2);
        const tailM = elevationAtM(grades, centreM - look.lengthM / 2);
        sprite.position.set(centreM, -(noseM + tailM) / 2);
        sprite.rotation = -Math.atan((noseM - tailM) / look.lengthM);
      });
    },
  };
}
