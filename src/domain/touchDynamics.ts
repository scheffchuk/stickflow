export type TouchDynamicZone = "soft" | "normal" | "accent";

export interface TouchStrikeSample {
  velocity: number;
  intensity: number;
  zone: TouchDynamicZone;
  xPct: number;
  yPct: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.max(0, Math.min(1, value));
}

export function computeTouchStrike(input: {
  nx: number;
  ny: number;
  pressure?: number;
}): TouchStrikeSample {
  const nx = clamp01(input.nx);
  const ny = clamp01(input.ny);
  const distFromCenter = Math.min(1, Math.hypot((nx - 0.5) * 2, (ny - 0.5) * 2));

  let rawVelocity = 120 - distFromCenter * 68;
  const pressure = input.pressure;
  if (
    pressure !== undefined &&
    Number.isFinite(pressure) &&
    pressure > 0 &&
    pressure < 1 &&
    Math.abs(pressure - 0.5) > 0.02
  ) {
    rawVelocity += (pressure - 0.5) * 28;
  }

  const velocity = Math.round(Math.max(45, Math.min(124, rawVelocity)));
  const intensity = Math.max(0.35, Math.min(1.25, velocity / 100));
  const zone: TouchDynamicZone =
    velocity >= 104 ? "accent" : velocity >= 64 ? "normal" : "soft";

  return {
    velocity,
    intensity,
    zone,
    xPct: Math.round(nx * 1000) / 10,
    yPct: Math.round(ny * 1000) / 10,
  };
}
