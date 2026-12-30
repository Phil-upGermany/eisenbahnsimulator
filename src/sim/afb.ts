/**
 * AFB (automatische Fahr- und Bremssteuerung), stark vereinfacht: ein Regler,
 * der nach der Abweichung vom Solltempo Zugkraft oder Bremse vorgibt.
 * Reglerwerte sind für das Spielgefühl angenommen.
 */
const FULL_TRACTION_ERROR_MPS = 0.5;
const BRAKE_DEADBAND_MPS = 0.3;
const FULL_BRAKE_ERROR_MPS = 1.5;

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);

/** `maxThrottle`: Der Fahrschalter begrenzt, wie stark die AFB beschleunigt. */
export function afbControl(targetKmh: number, speedMps: number, maxThrottle: number) {
  const errorMps = targetKmh / 3.6 - speedMps;
  return {
    throttle: Math.min(maxThrottle, clamp01(errorMps / FULL_TRACTION_ERROR_MPS)),
    brake: clamp01((-errorMps - BRAKE_DEADBAND_MPS) / FULL_BRAKE_ERROR_MPS),
  };
}
