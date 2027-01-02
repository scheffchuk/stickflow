import { describe, expect, it } from "vitest";
import { computeTouchStrike } from "@/domain/touchDynamics";

describe("touchDynamics", () => {
  it("produces accent velocity at center and softer velocity toward the outer edge", () => {
    const center = computeTouchStrike({ nx: 0.5, ny: 0.5 });
    const mid = computeTouchStrike({ nx: 0.75, ny: 0.5 });
    const edge = computeTouchStrike({ nx: 0.02, ny: 0.02 });

    expect(center.zone).toBe("accent");
    expect(center.velocity).toBeGreaterThanOrEqual(110);
    expect(mid.zone).toBe("normal");
    expect(mid.velocity).toBeLessThan(center.velocity);
    expect(edge.zone).toBe("soft");
    expect(edge.velocity).toBeLessThan(mid.velocity);
    expect(edge.velocity).toBeGreaterThanOrEqual(45);
  });

  it("modulates velocity with valid touch pressure and ignores default 0.5 mouse pressure", () => {
    const baseline = computeTouchStrike({ nx: 0.7, ny: 0.5 });
    const defaultMouse = computeTouchStrike({ nx: 0.7, ny: 0.5, pressure: 0.5 });
    const lightTouch = computeTouchStrike({ nx: 0.7, ny: 0.5, pressure: 0.15 });
    const firmTouch = computeTouchStrike({ nx: 0.7, ny: 0.5, pressure: 0.9 });

    expect(defaultMouse.velocity).toBe(baseline.velocity);
    expect(lightTouch.velocity).toBeLessThan(baseline.velocity);
    expect(firmTouch.velocity).toBeGreaterThan(baseline.velocity);
  });

  it("clamps out-of-bounds and non-finite coordinates safely", () => {
    const outOfBounds = computeTouchStrike({ nx: -2, ny: 5, pressure: 10 });
    const nanInput = computeTouchStrike({ nx: Number.NaN, ny: Number.POSITIVE_INFINITY });

    expect(outOfBounds.xPct).toBe(0);
    expect(outOfBounds.yPct).toBe(100);
    expect(outOfBounds.velocity).toBeGreaterThanOrEqual(45);
    expect(outOfBounds.velocity).toBeLessThanOrEqual(124);
    expect(nanInput.xPct).toBe(50);
    expect(nanInput.yPct).toBe(50);
    expect(nanInput.intensity).toBeLessThanOrEqual(1.25);
  });
});
