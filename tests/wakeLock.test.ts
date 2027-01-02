import { describe, expect, it, vi } from "vitest";
import {
  createScreenWakeLockController,
  type WakeLockLike,
  type WakeLockSentinelLike,
} from "@/hooks/useWakeLock";

function createFakeSentinel(): {
  sentinel: WakeLockSentinelLike;
  releaseSpy: ReturnType<typeof vi.fn>;
  triggerBrowserRelease: () => void;
} {
  const listeners = new Set<() => void>();
  let released = false;
  const releaseSpy = vi.fn(async () => {
    released = true;
    for (const listener of listeners) listener();
  });

  const sentinel: WakeLockSentinelLike = {
    get released() {
      return released;
    },
    release: releaseSpy,
    addEventListener: (_type, listener) => {
      listeners.add(listener);
    },
    removeEventListener: (_type, listener) => {
      listeners.delete(listener);
    },
  };

  return {
    sentinel,
    releaseSpy,
    triggerBrowserRelease: () => {
      released = true;
      for (const listener of listeners) listener();
    },
  };
}

describe("createScreenWakeLockController", () => {
  it("acquires and releases screen wake lock cleanly", async () => {
    const fake = createFakeSentinel();
    const request = vi.fn(async () => fake.sentinel);
    const wakeLock: WakeLockLike = { request };
    const controller = createScreenWakeLockController(() => wakeLock);

    expect(await controller.acquire()).toBe(true);
    expect(controller.isHeld()).toBe(true);
    expect(request).toHaveBeenCalledWith("screen");

    await controller.release();
    expect(fake.releaseSpy).toHaveBeenCalledTimes(1);
    expect(controller.isHeld()).toBe(false);
  });

  it("releases a sentinel immediately if release() is called while request() is still pending", async () => {
    const fake = createFakeSentinel();
    let resolveRequest!: (s: WakeLockSentinelLike) => void;
    const wakeLock: WakeLockLike = {
      request: () =>
        new Promise<WakeLockSentinelLike>((resolve) => {
          resolveRequest = resolve;
        }),
    };
    const controller = createScreenWakeLockController(() => wakeLock);

    const pending = controller.acquire();
    await controller.release();
    resolveRequest(fake.sentinel);

    expect(await pending).toBe(false);
    expect(fake.releaseSpy).toHaveBeenCalledTimes(1);
    expect(controller.isHeld()).toBe(false);
  });

  it("re-acquires cleanly after the browser releases the lock on tab switch", async () => {
    const first = createFakeSentinel();
    const second = createFakeSentinel();
    const request = vi
      .fn<WakeLockLike["request"]>()
      .mockResolvedValueOnce(first.sentinel)
      .mockResolvedValueOnce(second.sentinel);
    const controller = createScreenWakeLockController(() => ({ request }));

    expect(await controller.acquire()).toBe(true);
    first.triggerBrowserRelease();
    expect(controller.isHeld()).toBe(false);

    expect(await controller.acquire()).toBe(true);
    expect(controller.isHeld()).toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("returns false safely when Screen Wake Lock API is unsupported or rejects", async () => {
    const unsupported = createScreenWakeLockController(() => undefined);
    expect(await unsupported.acquire()).toBe(false);
    await unsupported.release();

    const rejected = createScreenWakeLockController(() => ({
      request: async () => {
        throw new Error("Low battery");
      },
    }));
    expect(await rejected.acquire()).toBe(false);
    expect(rejected.isHeld()).toBe(false);
  });
});
