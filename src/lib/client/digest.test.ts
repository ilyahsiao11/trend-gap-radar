import { afterEach, describe, expect, it, vi } from "vitest";
import { renderDigest, type DigestTopic } from "../engine/reports";
import { countSavedDigestTopics, digestExport, digestOverview } from "./digest";
import { downloadMarkdown } from "./download";
import { projectDigest } from "./filters";
import type { SavedStatuses } from "./library";

const date = "2026-11-25";
const lead: DigestTopic = {
  id: "lead", title: "归档头号", url: "https://example.org/lead", sourceIds: ["hackernews", "v2ex"],
  velocityScore: 50, gapScore: 55, heatIndex: 80, gapReason: "",
};
const tutorial: DigestTopic = {
  ...lead, id: "tutorial", title: "部署教程", sourceIds: ["devto"], velocityScore: 49, gapScore: 90,
};
const gap = { ...lead, gapScore: 70, gapReason: "核对价格变化" };
const report = renderDigest(date, lead, { tutorial: [tutorial], alternative: [], pain_point: [gap], deep_dive: [] });

describe("saved topics by digest group", () => {
  const statuses: SavedStatuses = new Map([[lead.id, "planned"], [tutorial.id, "drafting"], ["outside", "published"]]);

  it("counts distinct saved topic IDs within the given group regardless of status or shared titles", () => {
    const unrelated = { ...tutorial, id: "unrelated" };
    expect(countSavedDigestTopics([lead, gap, tutorial, unrelated], statuses)).toBe(2);
    expect(countSavedDigestTopics([unrelated], statuses)).toBe(0);
    expect(countSavedDigestTopics([], statuses)).toBe(0);
  });

  it("counts the projected edition without including hidden or unsaved topics", () => {
    const projected = projectDigest(report, ["devto"]);
    expect(countSavedDigestTopics(projected.topGaps.tutorial, statuses)).toBe(1);
    expect(countSavedDigestTopics(projected.topGaps.pain_point, statuses)).toBe(0);
    expect(countSavedDigestTopics(projected.topGaps.tutorial, new Map())).toBe(0);
  });
});

describe("selected daily edition", () => {
  it("counts distinct archived picks, golden topics and their contributing platforms", () => {
    expect(digestOverview(report)).toEqual({ gaps: 2, golden: 1, platforms: 3 });
    // A lead that isn't a top-three gap can still sit on the golden boundary.
    expect(digestOverview(renderDigest(date, lead, { ...report.topGaps, pain_point: [] })))
      .toEqual({ gaps: 1, golden: 1, platforms: 3 });
  });

  it("reflects the visible sources in an older summary-only edition, including an empty selection", () => {
    expect(digestOverview(projectDigest(report, ["devto"]))).toEqual({ gaps: 1, golden: 0, platforms: 1 });
    expect(digestOverview(projectDigest(report, []))).toEqual({ gaps: 0, golden: 0, platforms: 0 });
  });

  it("uses the selected archive date for the filename and honors the exported gap and source filters", () => {
    expect(digestExport(report, null)).toEqual({ filename: "trendgap-digest-2026-11-25.md", markdown: report.markdown });
    const { markdown } = digestExport(report, "tutorial");
    expect(markdown).toContain("## 求教程");
    expect(markdown).toContain("归档头号");
    expect(markdown).not.toContain("## 痛点吐槽");
    const filtered = digestExport(projectDigest(report, ["devto"]), null).markdown;
    expect(filtered).toContain("部署教程");
    expect(filtered).not.toContain("归档头号");
  });

  it("exports the on-screen edition overview even when only one gap section is shown", () => {
    const { gaps, golden, platforms } = digestOverview(report);
    const line = `日报概览 · 收录缺口 ${gaps} 条 · 黄金选题 ${golden} 个 · 涉及平台 ${platforms} 个`;
    const { markdown } = digestExport(report, "tutorial");
    expect(markdown.split("\n")[2]).toBe(line);
    expect(markdown).not.toContain("## 痛点吐槽");
    expect(digestExport(projectDigest(report, ["devto"]), null).markdown.split("\n")[2])
      .toBe("日报概览 · 收录缺口 1 条 · 黄金选题 0 个 · 涉及平台 1 个");
  });

  it("regenerates missing overview lines when exporting legacy Markdown", () => {
    const legacy = { ...report, markdown: "# 旧版日报\n" };
    expect(digestExport(legacy, null).markdown).toBe(report.markdown);
    expect(digestExport(legacy, null).markdown.split("\n")[2])
      .toBe("日报概览 · 收录缺口 2 条 · 黄金选题 1 个 · 涉及平台 3 个");
  });
});

describe("Markdown file download", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it("downloads the copy text verbatim with a dated filename and releases the temporary URL", async () => {
    vi.useFakeTimers();
    const link = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
    const append = vi.fn();
    vi.stubGlobal("document", { createElement: () => link, body: { append } });
    vi.stubGlobal("window", { setTimeout });
    const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:edition");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const file = digestExport(report, "pain_point");
    downloadMarkdown(file.filename, file.markdown);
    const blob = create.mock.calls[0][0];
    expect.assert(blob instanceof Blob);
    expect(blob.type).toBe("text/markdown;charset=utf-8");
    expect(await blob.text()).toBe(file.markdown);
    expect(link).toMatchObject({ href: "blob:edition", download: "trendgap-digest-2026-11-25.md" });
    expect(append).toHaveBeenCalledWith(link);
    expect(link.click).toHaveBeenCalledOnce();
    expect(link.remove).toHaveBeenCalledOnce();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith("blob:edition");
  });
});
