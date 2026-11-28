import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultRankingSort } from "@/lib/client/filters";
import { highlightTerms } from "@/lib/client/highlight";
import { digestTopic, renderDigest } from "@/lib/engine/reports";
import { summarizeTopic } from "@/lib/engine/summary";
import type { SourceItem } from "@/lib/types";
import { BilingualText } from "./bilingual-text";
import { DetailDrawer } from "./detail";
import { Digest } from "./digest";
import { Feed, Ranking } from "./feed";

const translations = vi.hoisted(() => vi.fn());
vi.mock("@/lib/client/translations", () => ({ useBilingualTranslations: translations }));

const title = "How to reduce WebRTC latency";
const summary = "A practical guide to measuring WebRTC latency and improving call quality.";
const titleZh = "如何降低 WebRTC 延迟";
const summaryZh = "了解怎样测量 WebRTC 延迟并改善通话质量。";
const english: SourceItem = {
  id: "devto:1", region: "overseas", source: "devto", title, description: summary,
  url: "https://example.org/webrtc", publishedAt: null, points: 0, comments: 0, tags: [],
};
const chinese: SourceItem = { ...english, title: "如何降低视频通话延迟", description: "比较几种测试和改善音视频质量的方法。" };

const views = ["feed", "ranking", "digest", "detail"] as const;
function render(view: typeof views[number], item = english) {
  const topic = summarizeTopic("story", [item], 0);
  const onOpen = vi.fn();
  const onSave = vi.fn();
  const common = {
    topics: [topic], cursor: null, deltas: new Map(), savedStatuses: new Map(),
    highlights: highlightTerms("", "", null, []), onOpen,
  };
  if (view === "feed") return renderToStaticMarkup(createElement(Feed, { ...common, onSave }));
  if (view === "ranking") {
    return renderToStaticMarkup(createElement(Ranking, { ...common, sort: defaultRankingSort, onSort: vi.fn() }));
  }
  if (view === "detail") {
    return renderToStaticMarkup(createElement(DetailDrawer, {
      topic, note: "", onClose: vi.fn(), onNote: vi.fn(), onStatus: vi.fn(), onSave,
    }));
  }
  const entry = digestTopic(topic, 0);
  const report = renderDigest("2026-11-27", entry, { tutorial: [entry], alternative: [], pain_point: [], deep_dive: [] });
  return renderToStaticMarkup(createElement(Digest, {
    digests: [report], enabled: ["devto"], savedEntries: [], selectedGap: null,
    onOpen, onSave, onReset: vi.fn(), onGapChange: vi.fn(),
  }));
}

beforeEach(() => {
  translations.mockReset();
  const text = { titleZh, summaryZh };
  translations.mockReturnValue({ [english.id]: text, "digest:lead:story": text, "digest:tutorial:story": text });
});

describe("bilingual radar text", () => {
  it.each(views)("renders the translated headline and summary beside their original in %s", view => {
    const html = render(view);
    expect(html).toContain(`class="bilingual-translation" lang="zh-CN">${titleZh}`);
    expect(html).toContain(`class="bilingual-original" lang="en">${title}`);
    expect(html).toContain(`class="bilingual-translation" lang="zh-CN">${summaryZh}`);
    expect(html).toContain(`class="bilingual-original" lang="en">${summary}`);
  });

  it.each(views)("retains the original story when translation is unavailable or disabled in %s", view => {
    translations.mockReturnValue({});
    const html = render(view);
    expect(html).toContain(title);
    expect(html).toContain(summary);
    expect(html).not.toContain('class="bilingual-translation"');
    expect(html).not.toContain('class="bilingual-original"');
  });

  it.each(views)("keeps a Chinese story on its original lines in %s", view => {
    const html = render(view, chinese);
    expect(html).toContain(chinese.title);
    expect(html).not.toContain('class="bilingual-translation"');
    expect(html).not.toContain('class="bilingual-original"');
  });

  it("preserves the generated Chinese caption for an English headline without a source summary", () => {
    const html = render("feed", { ...english, description: "" });
    expect(html).toContain('<p class="feed-summary">来自 example.org，收录于 Dev.to。</p>');
    expect(html).not.toContain(summaryZh);
  });

  it("keeps markup in a translation visible as text", () => {
    const html = renderToStaticMarkup(createElement(BilingualText, {
      original: title, translation: "延迟 <blink>更低</blink>",
    }));
    expect(html).toContain("延迟 &lt;blink&gt;更低&lt;/blink&gt;");
    expect(html).not.toContain("<blink>");
  });

  it("gives separate requests to the lead and category rendering of a digest entry", () => {
    render("digest");
    expect(translations.mock.lastCall?.[0]).toEqual([
      { id: "digest:lead:story", title, summary },
      { id: "digest:tutorial:story", title, summary },
    ]);
  });
});
