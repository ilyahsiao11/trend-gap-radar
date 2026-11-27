import { describe, expect, it, vi } from "vitest";
import { compareTopicSnapshot, deltaBaselineKey, readTopicBaseline, writeTopicBaseline } from "./deltas";

const start = Date.parse("2026-11-27T12:00:00Z");
const hour = 3_600_000;
function topic(id: string, velocityScore: number) { return { id, velocityScore }; }
function snapshot(time: number, ...topics: ReturnType<typeof topic>[]) {
  return { fetchedAt: new Date(time).toISOString(), dataMode: "live" as const, topics };
}

describe("topic deltas between successful radar snapshots", () => {
  const first = snapshot(start, topic("steady", 40), topic("warmer", 52), topic("cooler", 85));
  const second = snapshot(start + hour, topic("steady", 44), topic("warmer", 57), topic("cooler", 60), topic("debut", 40));
  const initial = compareTopicSnapshot(null, first, false, start);
  const next = compareTopicSnapshot(initial.baseline, second, false, start + hour);

  it("establishes a first baseline without labelling any first-visit topics", () => {
    expect(initial.deltas.size).toBe(0);
    expect(initial.baseline?.entries.get("warmer")).toEqual({ velocityScore: 52, seenAt: start });
    expect(compareTopicSnapshot(null, first, true, start).baseline).toBeNull();
  });

  it("labels a debut and exactly five points of growth, ignoring small growth and cooling", () => {
    expect([...next.deltas]).toEqual([["warmer", { kind: "warming", increase: 5 }], ["debut", { kind: "new" }]]);
    const third = snapshot(start + 2 * hour, topic("steady", 50), topic("warmer", 58), topic("debut", 41));
    const result = compareTopicSnapshot(next.baseline, third, false, start + 2 * hour);
    expect([...result.deltas]).toEqual([["steady", { kind: "warming", increase: 6 }]]);
  });

  it("replays the same snapshot on SWR restore and cache hits without moving its observation time", () => {
    for (const local of [true, false]) {
      const replay = compareTopicSnapshot(next.baseline, second, local, start + 2 * hour);
      expect(replay.deltas).toEqual(next.deltas);
      expect(replay.baseline).toBe(next.baseline);
      expect(replay.baseline?.entries.get("debut")?.seenAt).toBe(start + hour);
    }
  });

  it("never advances the baseline on older results, SWR previews, empty responses or an outage", () => {
    const later = snapshot(start + 2 * hour, topic("spurious", 99));
    for (const result of [
      compareTopicSnapshot(next.baseline, first, false, start + 2 * hour),
      compareTopicSnapshot(next.baseline, later, true, start + 2 * hour),
      ...(["stale", "offline"] as const).map(dataMode =>
        compareTopicSnapshot(next.baseline, { ...later, dataMode }, false, start + 2 * hour)),
      compareTopicSnapshot(next.baseline, { ...later, topics: [] }, false, start + 2 * hour),
    ]) {
      expect(result.baseline).toBe(next.baseline);
      expect(result.deltas.size).toBe(0);
    }
  });

  it("keeps recently absent topics across partial outages, then compares their last observed scores", () => {
    const partial = { ...snapshot(start + 2 * hour, topic("steady", 44)), dataMode: "partial" as const };
    const subset = compareTopicSnapshot(next.baseline, partial, false, start + 2 * hour);
    const recovery = snapshot(start + 3 * hour, topic("warmer", 67), topic("debut", 40));
    const recovered = compareTopicSnapshot(subset.baseline, recovery, false, start + 3 * hour);
    expect([...recovered.deltas]).toEqual([["warmer", { kind: "warming", increase: 10 }]]);
  });

  it("keeps entries at 48 hours, then prunes them on the next observation, even without a live response", () => {
    const partial = snapshot(start + hour, topic("steady", 41));
    const latest = compareTopicSnapshot(initial.baseline, partial, false, start + hour);
    const boundary = compareTopicSnapshot(latest.baseline, null, false, start + 48 * hour);
    expect(boundary.baseline?.entries.has("warmer")).toBe(true);
    const expired = compareTopicSnapshot(boundary.baseline, null, false, start + 48 * hour + 1);
    expect([...expired.baseline!.entries.keys()]).toEqual(["steady"]);
    const returned = snapshot(start + 48 * hour + 2, topic("warmer", 60));
    expect(compareTopicSnapshot(expired.baseline, returned, false, start + 48 * hour + 2).deltas.get("warmer"))
      .toEqual({ kind: "new" });
  });

  it("starts quietly again after the entire baseline has expired", () => {
    const later = snapshot(start + 49 * hour, topic("unseen", 60));
    expect(compareTopicSnapshot(initial.baseline, later, false, start + 49 * hour).deltas.size).toBe(0);
    expect(compareTopicSnapshot(next.baseline, second, true, start + 50 * hour).deltas.size).toBe(0);
  });

  it("caps storage at 400 and evicts least recently seen entries before current ones", () => {
    const many = Array.from({ length: 405 }, (_, index) => topic("item-" + index, 51));
    const full = compareTopicSnapshot(null, snapshot(start, ...many), false, start);
    expect(full.baseline?.entries.size).toBe(400);
    expect(full.baseline?.entries.has("item-400")).toBe(false);
    const revisit = snapshot(start + hour, many[399]);
    const recent = compareTopicSnapshot(full.baseline, revisit, false, start + hour);
    const fill = Array.from({ length: 399 }, (_, index) => topic("incoming-" + index, 20));
    const replaced = compareTopicSnapshot(recent.baseline, snapshot(start + 2 * hour, ...fill), false, start + 2 * hour);
    expect(replaced.baseline?.entries.size).toBe(400);
    expect(replaced.baseline?.entries.has("item-399")).toBe(true);
    expect(replaced.baseline?.entries.has("item-0")).toBe(false);
    expect(replaced.deltas.size).toBe(399);
  });

  it("round-trips compact scores, observations and sparse badges without storing whole topics", () => {
    const setItem = vi.fn();
    writeTopicBaseline(next.baseline!, { setItem });
    const [key, raw] = setItem.mock.calls[0];
    expect(key).toBe(deltaBaselineKey);
    expect(Object.keys(JSON.parse(raw).entries.debut).sort()).toEqual(["delta", "seenAt", "velocityScore"]);
    const recovered = readTopicBaseline({ getItem: () => raw });
    expect(compareTopicSnapshot(recovered, second, true, start + hour).deltas).toEqual(next.deltas);
  });

  it("ignores corrupt or unavailable storage and continues when quota is exhausted", () => {
    for (const raw of ["{", "[]", JSON.stringify({ fetchedAt: start, entries: { invalid: { velocityScore: "oops" } } })]) {
      expect(readTopicBaseline({ getItem: () => raw })).toBeNull();
    }
    const blocked = () => { throw new Error("Storage unavailable"); };
    expect(readTopicBaseline({ getItem: blocked })).toBeNull();
    expect(() => writeTopicBaseline(next.baseline!, { setItem: blocked })).not.toThrow();
  });
});
