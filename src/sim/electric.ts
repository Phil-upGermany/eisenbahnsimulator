import type { Supply } from "./types";

export const JOULES_PER_KWH = 3_600_000;

/**
 * Leistung am Stromabnehmer. Beim Fahren geht ein Teil als Wärme verloren,
 * beim elektrischen Bremsen kommt entsprechend weniger im Netz an.
 */
export function electricPowerW(supply: Supply, drivePowerW: number, brakePowerW: number): number {
  return (
    supply.auxiliaryPowerW + drivePowerW / supply.efficiency - brakePowerW * supply.efficiency
  );
}

/** Stromstärke, vereinfacht ohne Blindstrom. */
export function currentA(supply: Supply, powerW: number): number {
  return powerW / supply.voltageV;
}
