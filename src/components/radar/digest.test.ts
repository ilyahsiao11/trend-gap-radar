import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { digestTopic, renderDigest, type DigestTopic } from "@/lib/engine/reports";
import { summarizeTopic } from "@/lib/engine/summary";
import type { SavedStatuses } from "@/lib/client/library";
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
function renderEdition(savedStatuses: SavedStatuses, selectedGap: GapType | null = null, enabled: SourceId[] = ["devto"], digests = [report]) {
  return renderToStaticMarkup(createElement(Digest, {
    digests, enabled, selectedGap, savedStatuses,
    onOpen: vi.fn(), onSave: vi.fn(), onReset: vi.fn(), onGapChange: vi.fn(),
  }));
}

describe("digest source names and entity resonance", () => {
  const now = Date.parse("2026-11-27T10:00:00Z");
  const primary: SourceItem = {
    source: "juejin", id: "post", region: "cn", title: "Codex 工作流教程", description: "", tags: [],
    url: "https://example.org/post", publishedAt: new Date(now).toISOString(), points: 120, comments: 35,
  };
  const related: SourceItem = { ...primary, source: "devto", region: "overseas", id: "related", title: "How to use Codex?" };
  const cluster = summarizeTopic("codex", [primary, related], now);
  const resonance = { entity: "Codex", sourceGroups: [[primary.source], [related.source]] };
  const allSources = sourcesForPreset("all");
  function renderCards(entry: DigestTopic, enabled = allSources) {
    const edition = renderDigest(report.date, entry, { ...report.topGaps, tutorial: [entry] });
    const html = renderEdition(new Map(), null, enabled, [edition]);
    return [...html.matchAll(/<button type="button" class="digest-(?:lead|pick)">([\s\S]*?)<\/button>/g)].map(match => match[1]);
  }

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
  it("offers the short brief alongside the full edition for a filtered date", () => {
    const html = renderEdition(new Map(), "tutorial");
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
    expect(renderEdition(new Map(), null, all)).toContain('value="/api/rss"');
    expect(renderEdition(new Map(), "tutorial", all)).toContain('value="/api/rss?gap=tutorial"');
  });

  it("offers a single-source RSS subscription even when there are no matching picks", () => {
    expect(renderEdition(new Map(), null, ["douyin"])).toContain('value="/api/rss?source=douyin"');
  });

  it("combines the selected gap and sidebar subset in the RSS button", () => {
    expect(renderEdition(new Map(), "pain_point", ["zhihu", "douyin"]))
      .toContain('value="/api/rss?gap=pain_point&amp;source=douyin%2Czhihu"');
  });

  it("also reflects the subscription scope before a digest has been archived", () => {
    expect(renderEdition(new Map(), "tutorial", ["zhihu"], []))
      .toContain('value="/api/rss?gap=tutorial&amp;source=zhihu"');
  });

  it.each([true, false])("disables subscribing when no sources are enabled (archived: %s)", archived => {
    const html = renderEdition(new Map(), null, [], archived ? [report] : []);
    expect(html).toMatch(/<button[^>]*title="请先在侧栏选择信源"[^>]*disabled=""/u);
    expect(html).toContain("先选择信源");
    expect(html).not.toContain('value="/api/rss');
  });

  it("starts with four expanded sections and omits a zero saved count", () => {
    const html = renderEdition(new Map());
    expect(html.match(/class="digest-group-toggle" aria-expanded="true"/g)).toHaveLength(4);
    expect(html).not.toContain("条已收藏");
  });

  it("connects the bulk action to the rendered category panels and omits it when filtered to one", () => {
    const html = renderEdition(new Map());
    const ids = [...html.matchAll(/class="digest-group-toggle" aria-expanded="true" aria-controls="([^"]+)"/g)]
      .map(match => match[1]);
    expect(ids).toHaveLength(4);
    expect(html).toContain(`class="digest-toggle-all" aria-controls="${ids.join(" ")}">全部收起</button>`);
    const filtered = renderEdition(new Map(), "tutorial");
    expect(filtered).not.toContain('class="digest-toggle-all"');
    expect(filtered.match(/class="digest-group-toggle"/g)).toHaveLength(1);
  });

  it("shows the same status on the lead and group card with separate detail and save buttons", () => {
    const html = renderEdition(new Map([[guide.id, "drafting"]]));
    expect(html.match(/<\/button><button type="button" class="digest-save" aria-pressed="true"/g)).toHaveLength(2);
    expect(html.match(/起稿中<\/button>/g)).toHaveLength(2);
    expect(html).toContain('class="digest-save" aria-pressed="false"');
    expect(html).toContain("2 条 · 1 条已收藏");
  });
});
