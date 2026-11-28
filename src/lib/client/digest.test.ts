import { afterEach, describe, expect, it, vi } from "vitest";
import { renderDigest, type DigestTopic } from "../engine/reports";
import { countSavedDigestTopics, digestDetailTopic, digestExport, digestGroupAction, digestOverview, digestReadingSequence, digestSocialBrief } from "./digest";
import { gapTypes } from "./gap-distribution";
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

describe("daily reading sequence", () => {
  const other = { ...tutorial, id: "other", title: "另一个角度" };
  const detail = { ...other, id: "detail" };
  const edition = renderDigest(date, lead, {
    tutorial: [tutorial, other], alternative: [other], pain_point: [gap], deep_dive: [detail],
  });

  it("starts with the headliner then follows displayed groups and entries, visiting each ID once", () => {
    const opened = digestDetailTopic(edition, lead);
    const order = digestReadingSequence(edition, gapTypes, opened);
    expect(order.map(topic => topic.id)).toEqual(["lead", "tutorial", "other", "detail"]);
    expect(order[0]).toBe(opened);
    expect(order[0]).toMatchObject({ archived: true, date, gapType: "pain_point", gapScore: lead.gapScore });
    expect(order[2].gapType).toBe("tutorial");
  });

  it("keeps the clicked observation when a category card shares its ID with the headliner", () => {
    const opened = digestDetailTopic(edition, gap, "pain_point");
    const order = digestReadingSequence(edition, gapTypes, opened);
    expect(order[0]).toBe(opened);
    expect(order[0]).toMatchObject({ gapScore: gap.gapScore, gapReason: gap.gapReason });
    expect(order.filter(topic => topic.id === gap.id)).toHaveLength(1);
  });

  it("limits navigation to expanded groups and retains the visible lead when every group is collapsed", () => {
    const opened = digestDetailTopic(edition, lead);
    expect(digestReadingSequence(edition, ["deep_dive"], opened).map(topic => topic.id)).toEqual(["lead", "detail"]);
    expect(digestReadingSequence(edition, [], opened)).toEqual([opened]);
  });

  it("reads the selected date and source projection without reintroducing a hidden lead", () => {
    const day = renderDigest("2026-11-24", lead, edition.topGaps);
    const projected = projectDigest(day, ["devto"]);
    const opened = digestDetailTopic(projected, tutorial, "tutorial");
    const order = digestReadingSequence(projected, ["tutorial"], opened);
    expect(order.map(topic => topic.id)).toEqual(["other", "tutorial"]);
    for (const topic of order) {
      expect(topic).toMatchObject({ date: day.date, sourceIds: ["devto"], gapType: "tutorial" });
    }
    expect(digestReadingSequence(projectDigest(day, []), gapTypes, opened)).toEqual([]);
  });
});

describe("digest group controls", () => {
  it("collapses every open group and offers to expand them all on the next click", () => {
    const collapse = digestGroupAction(gapTypes, []);
    expect(collapse).toEqual({ label: "全部收起", nextCollapsed: gapTypes });
    expect(digestGroupAction(gapTypes, collapse!.nextCollapsed)).toEqual({ label: "全部展开", nextCollapsed: [] });
  });

  it("finishes collapsing a mixed selection and preserves groups outside the visible set", () => {
    const visible = ["tutorial", "alternative"] as const;
    const collapse = digestGroupAction(visible, ["tutorial", "deep_dive"]);
    expect(collapse).toEqual({ label: "全部收起", nextCollapsed: ["deep_dive", ...visible] });
    expect(digestGroupAction(visible, collapse!.nextCollapsed)).toEqual({ label: "全部展开", nextCollapsed: ["deep_dive"] });
  });

  it("omits bulk actions for zero or one visible group", () => {
    expect(digestGroupAction([], [])).toBeNull();
    expect(digestGroupAction(["pain_point"], ["pain_point"])).toBeNull();
  });
});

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

  it("places an available editor intro in both Markdown and the plain-text brief", () => {
    const intro = "今天关注索引跨区差异。\n优先实测 SQLite 的三个写入场景。";
    const line = "今天关注索引跨区差异。 优先实测 SQLite 的三个写入场景。";
    const { markdown } = digestExport(report, "tutorial", intro);
    expect(markdown).toContain("## 主编导语\n\n" + line + "\n\n## 今日头号趋势");
    expect(markdown).not.toContain("## 痛点吐槽");
    expect(digestSocialBrief(report, "tutorial", intro)).toContain("\n主编导语\n" + line + "\n\n头号趋势");
    expect(digestExport(report, null, " ").markdown).toEqual(report.markdown);
    expect(digestSocialBrief(report, null, null)).not.toContain("主编导语");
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

describe("plain-text daily social brief", () => {
  const noGaps = { tutorial: [], alternative: [], pain_point: [], deep_dive: [] };

  it("uses the archive date, keeps the headliner and gives each pick a single editorial angle", () => {
    expect(digestSocialBrief(report, "pain_point")).toBe([
      "选题速报 · 2026-11-25",
      "头号趋势 · 归档头号",
      "",
      "精选缺口 · 痛点吐槽",
      "1）痛点吐槽 · 归档头号",
      "切入点 · 核对价格变化",
      "",
      "来源 · 2 个平台（Hacker News、V2EX）",
    ].join("\n"));
  });

  it("selects the three strongest gaps across groups and counts only the sources of included stories", () => {
    const edition = renderDigest(date, lead, {
      ...report.topGaps,
      alternative: [{ ...tutorial, id: "switch", title: "比较方案", gapScore: 80, sourceIds: ["sspai"] }],
      deep_dive: [{ ...tutorial, id: "skip", title: "未入选", gapScore: 62, sourceIds: ["reddit"] }],
    });
    const brief = digestSocialBrief(edition);
    expect(brief.split("\n").filter(line => /^\d）/u.test(line))).toEqual([
      "1）求教程 · 部署教程", "2）求平替对比 · 比较方案", "3）痛点吐槽 · 归档头号",
    ]);
    expect(brief).not.toContain("未入选");
    expect(brief.split("\n").at(-1)).toBe("来源 · 4 个平台（Hacker News、V2EX、Dev.to、少数派）");
  });

  it("keeps the higher-scoring copy of an archived ID classified in two groups", () => {
    const duplicate = { ...tutorial, title: "迁移方案", gapScore: 95, gapReason: "对照迁移耗时" };
    const brief = digestSocialBrief(renderDigest(date, null, { ...noGaps, tutorial: [tutorial], alternative: [duplicate] }));
    expect(brief).toContain("1）求平替对比 · 迁移方案\n切入点 · 对照迁移耗时");
    expect(brief).not.toContain("部署教程");
    expect(brief).not.toContain("2）");
  });

  it("uses velocity to break a gap-score tie even when archive order differs", () => {
    const tied = { ...tutorial, id: "fast", title: "升温教程", velocityScore: 90 };
    const brief = digestSocialBrief(renderDigest(date, null, { ...noGaps, tutorial: [tutorial, tied] }));
    expect(brief).toContain("1）求教程 · 升温教程");
    expect(brief).toContain("2）求教程 · 部署教程");
  });

  it("uses only the already projected source selection", () => {
    const brief = digestSocialBrief(projectDigest(report, ["devto"]));
    expect(brief).toContain("头号趋势 · 暂无");
    expect(brief).toContain("部署教程");
    expect(brief).not.toContain("归档头号");
    expect(brief.split("\n").at(-1)).toBe("来源 · 1 个平台（Dev.to）");
  });

  it("keeps the headliner when the selected gap is empty", () => {
    const brief = digestSocialBrief(report, "deep_dive");
    expect(brief).toContain("精选缺口 · 深度科普\n当前范围暂无入选缺口。");
    expect(brief).not.toContain("切入点");
    expect(brief.split("\n").at(-1)).toBe("来源 · 2 个平台（Hacker News、V2EX）");
  });

  it("describes an empty archive without inventing a lead or platform", () => {
    const brief = digestSocialBrief(renderDigest(date, null, noGaps));
    expect(brief).toContain("头号趋势 · 暂无");
    expect(brief).toContain("当前范围暂无入选缺口。");
    expect(brief.endsWith("来源 · 0 个平台")).toBe(true);
  });

  it("collapses line breaks and preserves multilingual spelling and technical punctuation", () => {
    const item = { ...tutorial, title: "　Ｃ＋＋\r\nक्षेत्र　👩🏽‍💻\tCafé  ", gapReason: "\n检验\tGC & ABI\u2028边界\n" };
    const brief = digestSocialBrief(renderDigest(date, item, { ...noGaps, tutorial: [item] }));
    expect(brief).toContain("头号趋势 · Ｃ＋＋ क्षेत्र 👩🏽‍💻 Café");
    expect(brief).toContain("1）求教程 · Ｃ＋＋ क्षेत्र 👩🏽‍💻 Café\n切入点 · 检验 GC & ABI 边界");
  });

  it("keeps the reporting step when a classifier pitch first repeats a long title", () => {
    const title = "Your Second Brain Is Full of Notes You'll Never Read Again";
    const action = "准备一份最小样例，把每一步的操作和预期结果并排列出，让读者能自己验证。";
    const item = { ...tutorial, title, gapReason: `把「${title}」整理成上手教程。${action} 2 个平台有相近的讨论。` };
    const brief = digestSocialBrief(renderDigest(date, null, { ...noGaps, tutorial: [item] }));
    expect(brief).toContain(`切入点 · ${action}\n`);
    expect(brief).not.toContain("整理成上手教程");
  });

  it("abbreviates long lines without splitting emoji sequences or combining accents", () => {
    const item = { ...tutorial, title: "👩🏽‍💻".repeat(61), gapReason: "e\u0301".repeat(61) };
    const brief = digestSocialBrief(renderDigest(date, item, { ...noGaps, tutorial: [item] }));
    expect(brief).toContain(`头号趋势 · ${"👩🏽‍💻".repeat(59)}…\n`);
    expect(brief).toContain(`1）求教程 · ${"👩🏽‍💻".repeat(47)}…\n`);
    expect(brief).toContain(`切入点 · ${"e\u0301".repeat(59)}…\n`);
  });

  it("keeps a headline exactly at its grapheme limit and offers a concrete angle for legacy empty reasons", () => {
    const item = { ...gap, title: "🚀".repeat(48), gapReason: " \n " };
    const brief = digestSocialBrief(renderDigest(date, null, { ...noGaps, pain_point: [item] }));
    expect(brief).toContain(`痛点吐槽 · ${item.title}\n切入点 · 复现用户遇到的问题，再实测一种规避办法。`);
  });
});
