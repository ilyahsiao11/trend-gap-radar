import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { autoRefreshInterval, autoRefreshKey, readAutoRefresh, startRadarRefresh, writeAutoRefresh } from "./auto-refresh";

class Page extends EventTarget {
  hidden = false;
  setHidden(hidden: boolean) {
    this.hidden = hidden;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

describe("radar refresh scheduling", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("loads once with automatic refresh off and accepts a manual forced refresh", async () => {
    const page = new Page();
    const load = vi.fn(async (_force: boolean) => {});
    const schedule = startRadarRefresh(page, false, load);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval * 2);
    page.setHidden(true);
    page.setHidden(false);
    expect(load.mock.calls).toEqual([[false]]);
    expect(vi.getTimerCount()).toBe(0);
    schedule.refresh();
    expect(load.mock.calls).toEqual([[false], [true]]);
    schedule.dispose();
  });

  it("subscribes to a full 15-minute interval when enabled and cancels it when disabled", async () => {
    const load = vi.fn(async (_force: boolean) => {});
    const schedule = startRadarRefresh(new Page(), false, load);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval * 2);
    schedule.setEnabled(true);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval - 1);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1 + autoRefreshInterval);
    expect(load.mock.calls).toEqual([[false], [false], [false]]);
    schedule.setEnabled(false);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval * 3);
    expect(load).toHaveBeenCalledTimes(3);
    schedule.dispose();
  });

  it("suspends timers in the background and does exactly one overdue check on return", async () => {
    const page = new Page();
    const load = vi.fn(async (_force: boolean) => {});
    const schedule = startRadarRefresh(page, true, load);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval - 1);
    page.setHidden(true);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval * 8);
    expect(load).toHaveBeenCalledTimes(1);
    page.setHidden(false);
    page.setHidden(true);
    page.setHidden(false);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval - 1);
    expect(load.mock.calls).toEqual([[false], [false]]);
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(3);
    schedule.dispose();
  });

  it("resumes the remaining part of the interval after a brief background stay", async () => {
    const page = new Page();
    const load = vi.fn(async () => {});
    const schedule = startRadarRefresh(page, true, load);
    await vi.advanceTimersByTimeAsync(10_000);
    page.setHidden(true);
    await vi.advanceTimersByTimeAsync(5_000);
    page.setHidden(false);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval - 15_001);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(2);
    schedule.dispose();
  });

  it.each([true, false])("defers the initial snapshot request in a hidden tab (enabled %s)", async enabled => {
    const page = new Page();
    page.hidden = true;
    const load = vi.fn(async (_force: boolean) => {});
    const schedule = startRadarRefresh(page, enabled, load);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval * 3);
    expect(load).not.toHaveBeenCalled();
    page.setHidden(false);
    expect(load.mock.calls).toEqual([[false]]);
    schedule.dispose();
  });

  it("avoids overlapping requests and starts a fresh interval even after a failed check", async () => {
    const page = new Page();
    const load = vi.fn(async (_force: boolean) => {});
    let fail!: (reason: Error) => void;
    load.mockImplementationOnce(() => new Promise<void>((_, reject) => { fail = reject; }));
    const schedule = startRadarRefresh(page, true, load);
    schedule.refresh();
    await vi.advanceTimersByTimeAsync(autoRefreshInterval * 2);
    page.setHidden(false);
    expect(load).toHaveBeenCalledTimes(1);
    fail(new Error("Offline"));
    await Promise.resolve();
    page.setHidden(true);
    page.setHidden(false);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval - 1);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(2);
    schedule.dispose();
  });

  it("postpones the scheduled check after a successful manual refresh", async () => {
    const load = vi.fn(async (_force: boolean) => {});
    const schedule = startRadarRefresh(new Page(), true, load);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval - 100);
    schedule.refresh();
    await vi.advanceTimersByTimeAsync(autoRefreshInterval - 1);
    expect(load.mock.calls).toEqual([[false], [true]]);
    await vi.advanceTimersByTimeAsync(1);
    expect(load.mock.calls).toEqual([[false], [true], [false]]);
    schedule.dispose();
  });

  it("reports a manual refresh already in flight to either caller without starting or queuing another", async () => {
    const load = vi.fn(async (_force: boolean) => {});
    const schedule = startRadarRefresh(new Page(), false, load);
    expect(schedule.refresh()).toBe("busy");
    await Promise.resolve();
    expect(schedule.refresh()).toBe("started");
    expect(schedule.refresh()).toBe("busy");
    await Promise.resolve();
    expect(load.mock.calls).toEqual([[false], [true]]);
    schedule.dispose();
    expect(schedule.refresh()).toBeUndefined();
  });

  it("leaves no timer or visibility listener after unmount with a request in flight", async () => {
    const page = new Page();
    const load = vi.fn(async () => {});
    const beforeRemount = startRadarRefresh(page, true, load);
    beforeRemount.dispose();
    page.setHidden(true);
    const afterRemount = startRadarRefresh(page, true, load);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval * 2);
    page.setHidden(false);
    await vi.advanceTimersByTimeAsync(autoRefreshInterval);
    expect(load).toHaveBeenCalledTimes(3);
    afterRemount.dispose();
    page.setHidden(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("automatic refresh preference", () => {
  it("defaults to off and enables only for the stored opt-in value", () => {
    const entries = new Map<string, string>();
    const storage = { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => entries.set(key, value) };
    expect(readAutoRefresh(storage)).toBe(false);
    entries.set(autoRefreshKey, "unexpected");
    expect(readAutoRefresh(storage)).toBe(false);
    writeAutoRefresh(true, storage);
    expect(readAutoRefresh(storage)).toBe(true);
    writeAutoRefresh(false, storage);
    expect(readAutoRefresh(storage)).toBe(false);
  });

  it("works when the browser blocks storage", () => {
    const blocked = () => { throw new Error("Storage disabled"); };
    expect(readAutoRefresh({ getItem: blocked })).toBe(false);
    expect(() => writeAutoRefresh(true, { setItem: blocked })).not.toThrow();
  });
});
