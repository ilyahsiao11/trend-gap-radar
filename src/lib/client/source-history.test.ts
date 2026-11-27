import { describe, expect, it } from "vitest";
import { historyWithSources, sourcesFromHistory } from "./source-history";
import { sourcesForPreset } from "./source-presets";
import { parseUrlState, urlForState } from "./url-state";

describe("source views across history and reloads", () => {
  it.each(["v2ex,baidu", "none", "all"])("restores a shared %s selection after the address is cleaned", list => {
    const url = new URL("https://radar.example/?sources=" + list + "#review");
    const view = parseUrlState(url);
    const entry = historyWithSources({ router: "keep" }, view.enabledSources);
    const address = urlForState(url, view);
    expect(address.href).toBe("https://radar.example/#review");
    expect(sourcesFromHistory(entry)).toEqual(view.enabledSources);
    expect(historyWithSources(entry, sourcesFromHistory(entry))).toBe(entry);
    expect(entry).toHaveProperty("router", "keep");
  });

  it("removes an earlier source override when switching to a single platform or the default", () => {
    const entry = historyWithSources({ router: "keep" }, ["baidu", "douyin"]);
    expect(historyWithSources(entry, ["zhihu"])).toEqual({ router: "keep" });
    expect(historyWithSources(entry)).toEqual({ router: "keep" });
    expect(sourcesFromHistory(entry)).toEqual(["baidu", "douyin"]);
  });

  it("retains a cleared full view across reloads and ignores malformed history", () => {
    const all = sourcesForPreset("all");
    expect(sourcesFromHistory(historyWithSources(null, all))).toEqual(all);
    expect(sourcesFromHistory({ trendgapSources: ["bogus"] })).toBeUndefined();
    expect(sourcesFromHistory(null)).toBeUndefined();
  });
});
