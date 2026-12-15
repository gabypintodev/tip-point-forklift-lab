/** Small numeric helpers shared across simulation, rendering and UI. */

/** Constrain `value` to the inclusive range `[min, max]`. */
export const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value))
