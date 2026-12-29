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
}

export interface Traction {
  startingForceN: number;
  maxPowerW: number;
  /** Masse auf den angetriebenen Achsen. */
  drivenMassKg: number;
  maxSpeedMps: number;
}

export interface Train {
  /** Von vorn nach hinten. */
  vehicles: Vehicle[];
  traction: Traction;
}

/** Ein Neigungsabschnitt; er gilt bis zum Beginn des nächsten. */
export interface GradeSection {
  startM: number;
  /** Positiv = bergauf in Fahrtrichtung. */
  gradePermille: number;
}

export interface TrainState {
  /** Lage der Zugspitze auf der Strecke. */
  positionM: number;
  /** Negativ = der Zug rollt rückwärts. */
  speedMps: number;
}

export interface StepResult extends TrainState {
  accelerationMps2: number;
  tractiveForceN: number;
  /** Mechanische Leistung am Rad. */
  wheelPowerW: number;
}
