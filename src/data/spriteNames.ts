/** Fahrzeugbilder, die Datendateien verwenden dürfen. */
export const SPRITE_NAMES = [
  "locomotive",
  "emuHead",
  "emuCar",
  "emuTail",
  "gondolaEmpty",
  "gondolaLoaded",
] as const;

export type SpriteName = (typeof SPRITE_NAMES)[number];
