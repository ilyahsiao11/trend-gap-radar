import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { digestTopic, renderDigest, type DigestTopic } from "@/lib/engine/reports";
import { summarizeTopic } from "@/lib/engine/summary";
import { digestDetailTopic, digestReadingSequence } from "@/lib/client/digest";
import { topicBriefMarkdown, type LibraryEntry } from "@/lib/client/library";
import * as copyTopic from "./copy-topic";
import { sourcesForPreset } from "@/lib/client/source-presets";
import type { GapType, SourceId, SourceItem } from "@/lib/types";
import { Digest } from "./digest";

const guide: DigestTopic = {
  id: "guide", title: "SQLite indexes", url: "https://example.org/guide", sourceIds: ["devto"],
  velocityScore: 72, heatIndex: 60, gapScore: 81, gapReason: "用查询计划演示索引的作用。",
};
const report = renderDigest("2026-11-27", guide, {
  tutorial: [guide, { ...guide, id: "another", title: "SQLite transactions" }],
  alternative: [], pain_point: [], deep_dive: [],
});
const savedGuide: LibraryEntry = {
  topic: { ...guide, archived: true, title: "Stale saved title", url: "https://example.org/old", date: "2026-11-24", gapType: "tutorial" },
  status: "drafting", note: "实测多列索引", savedAt: "2026-11-24T10:00:00.000Z",
};

function renderEdition(savedEntries: readonly LibraryEntry[], selectedGap: GapType | null = null, enabled: SourceId[] = ["devto"], digests = [report]) {
  return renderToStaticMarkup(createElement(Digest, {
    digests, enabled, selectedGap, savedEntries,
    onOpen: vi.fn(), onSave: vi.fn(), onReset: vi.fn(), onGapChange: vi.fn(),
  }));
}

it("offers explicit editor-intro generation between the overview and distribution", () => {
  const html = renderEdition([]);
  const overview = html.indexOf('class="digest-overview"');
  const generation = html.indexOf('class="ai-writing-button ai-digest-generate"');
  const distribution = html.indexOf('data-visualization-slot="distribution"');
  expect(overview).toBeGreaterThanOrEqual(0);
  expect(generation).toBeGreaterThan(overview);
  expect(distribution).toBeGreaterThan(generation);
  expect(html).toContain("生成今日主编导语");
  expect(html).not.toContain('class="ai-writing-card ai-digest-card"');
});

describe("digest source names and entity resonance", () => {
  const now = Date.parse("2026-11-27T10:00:00Z");
  const primary: SourceItem = {
    source: "juejin", id: "post", region: "cn", title: "Codex 工作流教程", description: "", tags: [],
    url: "https://example.org/post", publishedAt: new Date(now).toISOString(), points: 120, comments: 35,
  };
  const related: SourceItem = { ...primary, source: "devto", region: "overseas", id: "related", title: "How to use Codex?", url: "https://example.org/related" };
  const cluster = summarizeTopic("codex", [primary, related], now);
  const resonance = { entity: "Codex", sourceGroups: [[primary.source], [related.source]] };
  const allSources = sourcesForPreset("all");
  function renderCards(entry: DigestTopic, enabled = allSources) {
    const edition = renderDigest(report.date, entry, { ...report.topGaps, tutorial: [entry] });
    const html = renderEdition([], null, enabled, [edition]);
    return [...html.matchAll(/<article class="digest-entry"[^>]*>([\s\S]*?)<\/article>/g)].map(match => match[1]);
  }

  it("keeps full historical discussions available when paging from a summary-only card", () => {
    const entry = digestTopic({ ...cluster, resonance }, now);
    const edition = renderDigest(report.date, entry, { ...report.topGaps, tutorial: [guide] });
    const opened = digestDetailTopic(edition, guide, "tutorial");
    const sequence = digestReadingSequence(edition, ["tutorial"], opened);
    expect(sequence[0]).toBe(entry.snapshot!.topic);
    expect(sequence[1]).toBe(opened);
    expect(sequence[1]).toMatchObject({ archived: true, date: report.date, url: guide.url });
  });

  it("shows the snapshot's primary source, platform count and entity tooltip on both cards", () => {
    const entry = digestTopic({ ...cluster, resonance }, now);
    const cards = renderCards({ ...entry, sourceIds: [...entry.sourceIds].reverse() });
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card).toContain('aria-label="覆盖社区 · 稀土掘金、Dev.to"');
      expect(card).toContain("<span>稀土掘金 等 2 个平台</span>");
      expect(card).toContain('title="跨平台共振 · Codex">共振</span>');
    }
  });

  it("shows the archived semantic reason on both cards and removes it when only one platform is selected", () => {
    const reason = "两边都演示 Codex 同一个工作流的步骤与结果。";
    const entry = digestTopic({ ...cluster, resonance: { ...resonance, kind: "semantic", semanticReason: reason } }, now);
    const cards = renderCards(entry);
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card).toContain(`class="semantic-resonance-note"><strong>语义共振</strong> · ${reason}`);
      expect(card).toContain('data-kind="semantic"');
    }
    const singlePlatformCards = renderCards(entry, ["devto"]);
    expect(singlePlatformCards.length).toBeGreaterThan(0);
    for (const card of singlePlatformCards) expect(card).not.toContain("语义共振");
  });

  it("labels a multi-source repost without an entity badge", () => {
    for (const card of renderCards(digestTopic(cluster, now))) {
      expect(card).toContain("<span>稀土掘金 等 2 个平台</span>");
      expect(card).not.toContain("跨平台共振");
    }
  });

  it("updates the primary source and removes resonance when only the related platform is enabled", () => {
    const cards = renderCards(digestTopic({ ...cluster, resonance }, now), ["devto"]);
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      expect(card).toContain("<span>Dev.to</span>");
      expect(card).not.toMatch(/跨平台共振|等 2 个平台|稀土掘金/);
    }
  });

  it("keeps saved writing in a filtered brief without restoring the hidden primary discussion", () => {
    const entry = digestTopic({ ...cluster, resonance }, now);
    const edition = renderDigest(report.date, entry, { ...report.topGaps, tutorial: [entry] });
    const copy = vi.spyOn(copyTopic, "CopyTopic");
    try {
      renderEdition([{ ...savedGuide, topic: cluster }], null, ["devto"], [edition]);
      expect(copy).toHaveBeenCalled();
      for (const [props] of copy.mock.calls) {
        if (!("topic" in props)) throw new Error("Expected the source-filtered digest topic");
        const brief = topicBriefMarkdown(props.topic, props.writing);
        expect(brief).toContain(related.url);
        expect(brief).not.toContain(primary.url);
        expect(brief).not.toContain("关联讨论");
        expect(brief).toContain(savedGuide.note);
      }
    } finally {
      copy.mockRestore();
    }
  });

  it.each([
    ["baidu", "百度热搜"], ["douyin", "抖音热榜"], ["ithome", "IT之家"], ["bilibili", "B站热门"], ["hackernews", "Hacker News"],
  ] as const)("labels a summary-only %s archive on the lead and category cards", (source, name) => {
    const cards = renderCards({ ...guide, sourceIds: [source] });
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card).toContain(`<span>${name}</span>`);
      expect(card).not.toMatch(/跨平台共振|等 1 个平台/);
    }
  });

  it("uses the first archived source for a legacy multi-platform entry with no entity evidence", () => {
    const cards = renderCards({ ...guide, sourceIds: ["ithome", "baidu"] });
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card).toContain("<span>IT之家 等 2 个平台</span>");
      expect(card).not.toContain("跨平台共振");
    }
  });
});

describe("digest reading and saving controls", () => {
  it("places copy and save together after the detail button on every lead and category card", () => {
    const html = renderEdition([savedGuide]);
    const cards = [...html.matchAll(/<article class="digest-entry"[^>]*>([\s\S]*?)<\/article>/g)];
    expect(cards).toHaveLength(3);
    for (const [, card] of cards) {
      expect(card).toMatch(/<button[^>]+class="digest-(?:lead|pick)"[^>]+data-reader-trigger/);
      expect(card).toMatch(/<\/button><footer class="digest-entry-footer">[\s\S]*?class="topic-copy"[\s\S]*?<\/button><button type="button" class="digest-save"/);
    }
  });

  it("copies the displayed edition with the latest saved note and status on either appearance of a topic", () => {
    const copy = vi.spyOn(copyTopic, "CopyTopic");
    try {
      renderEdition([savedGuide]);
      const briefs = copy.mock.calls.map(([props]) => {
        if (!("topic" in props)) throw new Error("Expected a brief for the displayed digest topic");
        return topicBriefMarkdown(props.topic, props.writing);
      });
      expect(briefs).toHaveLength(3);
      const saved = briefs.filter(brief => brief.startsWith("# SQLite indexes\n"));
      expect(saved).toHaveLength(2);
      for (const brief of saved) {
        expect(brief).toContain(guide.url);
        expect(brief).toContain("起稿中");
        expect(brief).toContain(savedGuide.note);
        expect(brief).not.toContain("Stale saved title");
        expect(brief).not.toContain("https://example.org/old");
      }
      const unsaved = briefs.find(brief => brief.startsWith("# SQLite transactions\n"));
      expect(unsaved).toBeDefined();
      expect(unsaved).not.toContain("创作状态");
      expect(unsaved).not.toContain(savedGuide.note);
    } finally {
      copy.mockRestore();
    }
  });

  it("offers a plain brief for an unsaved lead with no content gap", () => {
    const edition = renderDigest(report.date, { ...guide, gapReason: "", gapScore: 0 }, {
      tutorial: [], alternative: [], pain_point: [], deep_dive: [],
    });
    const html = renderEdition([], null, ["devto"], [edition]);
    expect(html.match(/class="topic-copy"/g)).toHaveLength(1);
    expect(html).toContain('title="复制 Markdown 选题简报"');
    expect(html).not.toContain("创作状态与备注");
  });

  it("offers the short brief alongside the full edition for a filtered date", () => {
    const html = renderEdition([], "tutorial");
    const toolbar = html.match(/<div class="digest-actions">([\s\S]*?)<\/div>/)?.[1] ?? "";
    expect(toolbar.match(/<button /g)).toHaveLength(4);
    expect(toolbar).toContain('aria-label="复制速报"');
    expect(toolbar).toContain('aria-label="复制 Markdown"');
    for (const label of ["复制速报", "复制 Markdown", "下载 .md", "RSS 订阅"]) {
      expect(toolbar).toContain(label);
    }
  });

  it("keeps all-source RSS addresses concise, including when a gap is selected", () => {
    const all = sourcesForPreset("all");
    expect(renderEdition([], null, all)).toContain('value="/api/rss"');
    expect(renderEdition([], "tutorial", all)).toContain('value="/api/rss?gap=tutorial"');
  });

  it("offers a single-source RSS subscription even when there are no matching picks", () => {
    expect(renderEdition([], null, ["douyin"])).toContain('value="/api/rss?source=douyin"');
  });

  it("combines the selected gap and sidebar subset in the RSS button", () => {
    expect(renderEdition([], "pain_point", ["zhihu", "douyin"]))
      .toContain('value="/api/rss?gap=pain_point&amp;source=douyin%2Czhihu"');
  });

  it("also reflects the subscription scope before a digest has been archived", () => {
    expect(renderEdition([], "tutorial", ["zhihu"], []))
      .toContain('value="/api/rss?gap=tutorial&amp;source=zhihu"');
  });

  it.each([true, false])("disables subscribing when no sources are enabled (archived: %s)", archived => {
    const html = renderEdition([], null, [], archived ? [report] : []);
    expect(html).toMatch(/<button[^>]*title="请先在侧栏选择信源"[^>]*disabled=""/u);
    expect(html).toContain("先选择信源");
    expect(html).not.toContain('value="/api/rss');
  });

  it("starts with four expanded sections and omits a zero saved count", () => {
    const html = renderEdition([]);
    expect(html.match(/class="digest-group-toggle" aria-expanded="true"/g)).toHaveLength(4);
    expect(html).not.toContain("条已收藏");
  });

  it("connects the bulk action to the rendered category panels and omits it when filtered to one", () => {
    const html = renderEdition([]);
    const ids = [...html.matchAll(/class="digest-group-toggle" aria-expanded="true" aria-controls="([^"]+)"/g)]
      .map(match => match[1]);
    expect(ids).toHaveLength(4);
    expect(html).toContain(`class="digest-toggle-all" aria-controls="${ids.join(" ")}">全部收起</button>`);
    const filtered = renderEdition([], "tutorial");
    expect(filtered).not.toContain('class="digest-toggle-all"');
    expect(filtered.match(/class="digest-group-toggle"/g)).toHaveLength(1);
  });

  it("shows the same status on the lead and group card with separate detail and save buttons", () => {
    const html = renderEdition([savedGuide]);
    expect(html.match(/<button type="button" class="digest-save" aria-pressed="true"/g)).toHaveLength(2);
    expect(html.match(/起稿中<\/button>/g)).toHaveLength(2);
    expect(html).toContain('class="digest-save" aria-pressed="false"');
    expect(html).toContain("2 条 · 1 条已收藏");
  });
});
