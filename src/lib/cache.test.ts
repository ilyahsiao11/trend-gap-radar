import { describe, expect, it, vi } from "vitest";
import { CACHE_TTL_MS, createCache } from "./cache";

describe("server cache", () => {
  it("peeks at the last completed entry without waiting for a refresh or renewing its TTL", async () => {
    let finish!: (value: number) => void;
    let now = 0;
    const load = vi.fn(() => new Promise<number>(resolve => { finish = resolve; }));
    const read = createCache(load, () => 10, () => now);
    expect(read.peek()).toBeUndefined();
    expect(load).not.toHaveBeenCalled();
    const first = read();
    expect(read.peek()).toBeUndefined();
    finish(1);
    await first;
    now = 10;
    expect(read.peek()).toEqual({ value: 1, expiresAt: 10 });
    const second = read();
    expect(read.peek()).toEqual({ value: 1, expiresAt: 10 });
    finish(2);
    await second;
    expect(read.peek()).toEqual({ value: 2, expiresAt: 20 });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("coalesces simultaneous cold reads and forced refreshes", async () => {
    const load = vi.fn(async () => 42);
    const read = createCache(load);
    const readers = await Promise.all([read(), read(true), read()]);
    expect(readers.map(({ status }) => status)).toEqual(["miss", "shared", "shared"]);
    expect(load).toHaveBeenCalledTimes(1);
    await read(true);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("expires after 15 minutes and retains the previous result on a rejected refresh", async () => {
    let now = 0;
    const load = vi.fn<() => Promise<number>>().mockResolvedValue(1);
    const read = createCache(load, undefined, () => now);
    await read();
    load.mockRejectedValueOnce(new Error("failed"));
    await expect(read(true)).rejects.toThrow("failed");
    now = CACHE_TTL_MS - 1;
    expect(await read()).toMatchObject({ value: 1, status: "hit" });
    now++;
    load.mockResolvedValueOnce(2);
    expect(await read()).toMatchObject({ value: 2, status: "miss" });
  });
});
