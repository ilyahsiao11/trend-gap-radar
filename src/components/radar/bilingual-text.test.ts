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
import { Feed, Ranking, RightRail } from "./feed";
import { Library } from "./library";

const { translations, lookupTranslation } = vi.hoisted(() => ({ translations: vi.fn(), lookupTranslation: vi.fn() }));
vi.mock("@/lib/client/translations", () => ({
  useBilingualTranslations: translations,
  useCachedTranslationLookup: () => lookupTranslation,
  useCachedTranslationReader: () => lookupTranslation,
}));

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
function render(view: typeof views[number], item = english, query = "") {
  const topic = summarizeTopic("story", [item], 0);
  const onOpen = vi.fn();
  const onSave = vi.fn();
  const common = {
    topics: [topic], cursor: null, deltas: new Map(), savedStatuses: new Map(),
    highlights: highlightTerms(query, "", null, []), onOpen,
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
  lookupTranslation.mockReset();
  const text = { titleZh, summaryZh };
  translations.mockReturnValue({ [english.id]: text, "digest:lead:story": text, "digest:tutorial:story": text });
  lookupTranslation.mockReturnValue(text);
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

  it.each(["feed", "ranking"] as const)("highlights a Chinese query in the translation in %s", view => {
    const html = render(view, english, "延迟 通话质量");
    expect(html.match(/<mark class="radar-highlight">延迟<\/mark>/gu)).toHaveLength(2);
    expect(html).toContain('<mark class="radar-highlight">通话质量</mark>');
    expect(html).toContain(title);
    expect(html).toContain(summary);

    translations.mockReturnValue({});
    expect(render(view, english, "延迟 通话质量")).not.toContain("<mark");
  });

  it.each(views)("keeps a Chinese story on its original lines in %s", view => {
    const html = render(view, chinese);
    expect(html).toContain(chinese.title);
    expect(html).not.toContain('class="bilingual-translation"');
    expect(html).not.toContain('class="bilingual-original"');
  });

  it.each([["feed", "feed-summary"], ["detail", "idea-description"]] as const)(
    "keeps the generated highlight in Chinese when %s has no source excerpt", (view, className) => {
      const html = render(view, { ...english, description: "" });
      expect(html).toContain(`<p class="${className}" data-excerpt-kind="highlight">`);
      expect(html).toContain("看点：</span>Dev.to收录");
      expect(html).toContain(titleZh);
      expect(html).not.toContain(summaryZh);
      expect(html).not.toContain("来自 example.org");
    },
  );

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

function renderRail(item = english, query = "") {
  return renderToStaticMarkup(createElement(RightRail, {
    topTopics: [summarizeTopic("story", [item], 0)], savedStatuses: new Map(), keywords: [], keyword: "",
    highlights: highlightTerms(query, "", null, []), onOpen: vi.fn(), onKeyword: vi.fn(), onRank: vi.fn(), children: null,
  }));
}

function renderLibrary(item = english, query = "") {
  const entry = { topic: summarizeTopic("story", [item], 0), status: "planned" as const, note: "", savedAt: "2026-11-27T00:00:00Z" };
  return renderToStaticMarkup(createElement(Library, {
    entries: [entry], allEntries: [entry], watchwords: [], query, gap: null, searchRef: { current: null },
    onQuery: vi.fn(), onGap: vi.fn(), onOpen: vi.fn(), onSave: vi.fn(), onNote: vi.fn(), onStatus: vi.fn(),
    onBrowseGolden: vi.fn(), onReset: vi.fn(), onClearPublished: vi.fn(), onRestore: vi.fn(),
  }));
}

describe.each([["Top 5", renderRail], ["library", renderLibrary]] as const)("bilingual headlines in %s", (_section, renderView) => {
  it("shows the Chinese headline with the English original", () => {
    const html = renderView();
    expect(html).toContain(`class="bilingual-translation" lang="zh-CN">${titleZh}`);
    expect(html).toContain(`class="bilingual-original" lang="en">${title}`);
    expect(html).not.toContain(summaryZh);
  });

  it("returns to the original when bilingual display is off", () => {
    translations.mockReturnValue({});
    lookupTranslation.mockReturnValue(undefined);
    const html = renderView();
    expect(html).toContain(title);
    expect(html).not.toContain('class="bilingual-translation"');
    expect(html).not.toContain('class="bilingual-original"');
  });

  it("keeps Chinese titles on a single headline", () => {
    const html = renderView(chinese);
    expect(html).toContain(chinese.title);
    expect(html).not.toContain('class="bilingual-translation"');
    expect(html).not.toContain('class="bilingual-original"');
  });
});

it("requests only headlines for the Top 5 and highlights its translated headline", () => {
  const html = renderRail(english, "延迟");
  expect(translations.mock.lastCall?.[0]).toEqual([{ id: english.id, title }]);
  expect(html).toContain('lang="zh-CN">如何降低 WebRTC <mark class="radar-highlight">延迟</mark>');
});

it("matches and highlights a saved idea by a term found only in its translated summary", () => {
  const html = renderLibrary(english, "通话质量");
  expect(html).toContain('class="bilingual-summary idea-search-summary"');
  expect(html).toContain('lang="zh-CN">了解怎样测量 WebRTC 延迟并改善<mark class="radar-highlight">通话质量</mark>');
  expect(html).toContain(`lang="en">${summary}`);
  expect(html).toContain('title="复制当前列表中的 1 条收藏"');
});

it("matches NFKC search terms across a saved idea's translated headline and summary", () => {
  const html = renderLibrary(english, "ＷｅｂＲＴＣ　通话质量");
  expect(html).toContain('lang="zh-CN">如何降低 <mark class="radar-highlight">WebRTC</mark> 延迟');
  expect(html).toContain('<mark class="radar-highlight">通话质量</mark>');
});

it("does not retain a saved idea matched only by translated text with bilingual display off", () => {
  lookupTranslation.mockReturnValue(undefined);
  const html = renderLibrary(english, "通话质量");
  expect(html).toContain("没有符合筛选的收藏");
  expect(html).not.toContain('<article class="idea-record"');
  expect(html).not.toContain("<mark");
});
