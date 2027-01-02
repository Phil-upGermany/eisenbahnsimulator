/** Fahrzeugbilder, die Datendateien verwenden dürfen. */
export const SPRITE_NAMES = [
  "locomotive",
  "emuHead",
  "emuCar",
  "emuTail",
  "gondolaEmpty",
  "gondolaLoaded",
  "iceHead",
  "iceCar",
  "iceTail",
  "doubleDecker",
  "containerEmpty",
  "containerRed",
  "containerBlue",
  "containerMixed",
  "tank",
  "carCarrierEmpty",
  "carCarrierLoaded",
  "hopperEmpty",
  "hopperLoaded",
  "logsEmpty",
  "logsLoaded",
] as const;

/** Bilder für Dinge neben dem Gleis. */
export const SCENERY_NAMES = [
  "tree",
  "fir",
  "house",
  "bush",
  "tower",
  "apartments",
  "townhouse",
  "timbered",
  "barn",
  "church",
  "factory",
  "silo",
  "windmill",
  "hill",
] as const;

export type SceneryName = (typeof SCENERY_NAMES)[number];
export type SpriteName = (typeof SPRITE_NAMES)[number];
