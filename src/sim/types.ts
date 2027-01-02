/** Alle Werte in SI-Einheiten. */

/** Ein Fahrzeugteil: eine Lok, ein Wagen oder ein Wagenkasten eines Triebzugs. */
export interface Vehicle {
  lengthM: number;
  massKg: number;
  /** Zuschlag für drehende Teile (Räder, Motoren), die mit beschleunigt werden. */
  rotatingMassFactor: number;
  /** Rollwiderstand als Anteil der Gewichtskraft (0,002 = 2 N je kN). */
  rollingCoefficient: number;
  /** Luftwiderstand = Beiwert × Geschwindigkeit², in N je (m/s)². */
  airDragNPerMps2: number;
  /** Kraft der Druckluftbremse bei voll angelegten Belägen. */
  pneumaticBrakeForceN: number;
  /** Zeit vom Lösezustand bis zur vollen Bremskraft. */
  brakeApplyS: number;
  brakeReleaseS: number;
}

export interface Traction {
  startingForceN: number;
  maxPowerW: number;
  /** Masse auf den angetriebenen Achsen. */
  drivenMassKg: number;
  maxSpeedMps: number;
  electricBrakeForceN: number;
  electricBrakePowerW: number;
}

export interface Supply {
  voltageV: number;
  /** Wirkungsgrad zwischen Stromabnehmer und Rad (0 bis 1). */
  efficiency: number;
  /** Heizung, Klima, Lüfter usw. */
  auxiliaryPowerW: number;
}

export interface Train {
  /** Von vorn nach hinten. */
  vehicles: Vehicle[];
  traction: Traction;
  supply: Supply;
  /** Wie schnell sich ein Bremsbefehl durch den Zug nach hinten ausbreitet. */
  brakeSignalSpeedMps: number;
}

/** Ein Neigungsabschnitt; er gilt bis zum Beginn des nächsten. */
export interface GradeSection {
  startM: number;
  /** Positiv = bergauf in Fahrtrichtung. */
  gradePermille: number;
}

/** 1 = vorwärts, -1 = rückwärts, 0 = keine Fahrtrichtung gewählt. */
export type Direction = -1 | 0 | 1;

/** Hebelstellungen, jeweils von 0 bis 1. */
export interface Controls {
  throttle: number;
  electricBrake: number;
  pneumaticBrake: number;
  /** Direkte Bremse: wirkt nur auf das Triebfahrzeug an der Spitze. */
  directBrake?: number;
  /** Ohne Angabe vorwärts. */
  direction?: Direction;
  /** Liegt der Stromabnehmer an? Ohne Strom gibt es weder Antrieb noch elektrische Bremse. */
  powered?: boolean;
}

export interface TrainState {
  /** Lage der Zugspitze auf der Strecke. */
  positionM: number;
  /** Negativ = der Zug rollt rückwärts. */
  speedMps: number;
  /** Frühere Befehle an die Druckluftbremse, der neueste zuerst. */
  brakeDemands: number[];
  /** Angelegter Anteil der Druckluftbremse je Fahrzeug (0 bis 1). */
  brakeLevels: number[];
  /** Aus der Oberleitung entnommene Energie. */
  drawnJ: number;
  /** In die Oberleitung zurückgespeiste Energie. */
  recoveredJ: number;
}

export interface StepResult extends TrainState {
  accelerationMps2: number;
  tractiveForceN: number;
  /** Gesamte Bremskraft beider Bremsen (Betrag). */
  brakeForceN: number;
  /** Mechanische Leistung am Rad; negativ beim elektrischen Bremsen. */
  wheelPowerW: number;
  /** Elektrische Leistung am Stromabnehmer; negativ = Rückspeisung. */
  electricPowerW: number;
  currentA: number;
}
