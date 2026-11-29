import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { topicBriefMarkdown, writingStatuses, type WritingStatus } from "@/lib/client/library";
import type { ArchivedTopic, IdeaTopic } from "@/lib/client/model";
import { summarizeTopic } from "@/lib/engine/summary";
import { DetailDrawer } from "./detail";
import { Feed } from "./feed";
import type { SourceId, SourceItem, TopicCluster } from "@/lib/types";
import { highlightTerms } from "@/lib/client/highlight";

const topic: ArchivedTopic = {
  id: "archive", archived: true, date: "2026-11-27", url: "https://example.org/topic",
  title: "SQLite indexes", sourceIds: ["devto"], velocityScore: 68, heatIndex: 72,
  gapType: null, gapScore: 0, gapReason: "",
};

type DrawerProps = ComponentProps<typeof DetailDrawer>;
type KeywordControls = Pick<DrawerProps, "onKeyword" | "keywordChoices" | "mutedKeywords" | "onToggleMuteKeyword" | "keywordMuteFeedback">;

function renderDrawer(status?: WritingStatus, entry: IdeaTopic = topic, navigation?: DrawerProps["navigation"], controls?: KeywordControls) {
  return renderToStaticMarkup(createElement(DetailDrawer, {
    topic: entry, status, note: "", navigation, onClose: vi.fn(), onSave: vi.fn(), onNote: vi.fn(), onStatus: vi.fn(), ...controls,
  }));
}

describe("topic keyword controls in the drawer", () => {
  const controls = { keywordChoices: ["sqlite", "rust"], onKeyword: vi.fn(), onToggleMuteKeyword: vi.fn() };

  it("keeps the keyword filter and mute controls independent in each group", () => {
    const html = renderDrawer(undefined, topic, undefined, controls);
    expect(html).toContain('aria-label="话题筛选与屏蔽"');
    expect(html).toMatch(/<span class="detail-topic-keyword" data-keyword="sqlite"><button [^>]*title="按 sqlite 筛选">#sqlite<\/button><button [^>]*aria-label="屏蔽主题词 sqlite" aria-pressed="false" title="屏蔽此词">屏蔽<\/button><\/span>/u);
    expect(html).toContain('aria-label="屏蔽主题词 rust" aria-pressed="false"');
  });

  it("shows which keyword is muted and keeps its unmute control available", () => {
    const html = renderDrawer(undefined, topic, undefined, { ...controls, mutedKeywords: new Set(["sqlite"]) });
    expect(html).toContain('aria-label="屏蔽主题词 sqlite" aria-pressed="true" title="取消屏蔽此词">已屏蔽</button>');
    expect(html).toContain('aria-label="屏蔽主题词 rust" aria-pressed="false"');
  });

  it("announces the limit message next to the relevant control", () => {
    const html = renderDrawer(undefined, topic, undefined, { ...controls,
      keywordMuteFeedback: { term: "sqlite", text: "最多可添加 12 个屏蔽词。", error: true },
    });
    expect(html).toContain('aria-label="屏蔽主题词 sqlite" aria-pressed="false" aria-describedby="detail-keyword-feedback"');
    expect(html).toContain('class="detail-keyword-feedback" role="status" data-error="true">最多可添加 12 个屏蔽词。</p>');
  });

  it("still exposes the keyword filter when muting is unavailable", () => {
    const html = renderDrawer(undefined, topic, undefined, { keywordChoices: ["sqlite"], onKeyword: vi.fn() });
    expect(html).toContain('title="按 sqlite 筛选">#sqlite</button>');
    expect(html).not.toContain('class="detail-keyword-mute"');
  });

  it("keeps the mute control available in saved topics that offer no feed filter", () => {
    const html = renderDrawer(undefined, topic, undefined, { keywordChoices: ["sqlite"],
      mutedKeywords: new Set(["sqlite"]), onToggleMuteKeyword: vi.fn(),
    });
    expect(html).toContain('<span class="detail-keyword-filter">#sqlite</span>');
    expect(html).toContain('aria-label="屏蔽主题词 sqlite" aria-pressed="true"');
  });
});

describe("editorial value in the drawer", () => {
  it("renders a total, rating, and four labelled, reasoned meters for archived entries", () => {
    const html = renderDrawer().match(/<section class="editorial-value"[^>]*>.*?<\/section>/su)?.[0] ?? "";
    expect(html).toContain("创作价值评估");
    expect(html).toMatch(/<strong>\d+<\/strong> \/ 100 <span>· (?:高优先|值得跟进|观察参考)<\/span>/u);
    for (const label of ["传播流速", "内容缺口", "跨平台与信息差", "信号质量"]) expect(html).toContain(`${label}</dt>`);
    expect(html.match(/<meter [^>]*aria-labelledby="idea-value-[^"]+"[^>]*>/gu)).toHaveLength(4);
    expect(html.match(/class="editorial-value-reason">[^<]+<\/dd>/gu)).toHaveLength(4);
    expect(html).not.toContain("低质内容扣");
  });

  it("shows the low-signal deduction alongside the watch rating", () => {
    const item: SourceItem = {
      id: "low", source: "bilibili", region: "cn", title: "抽奖送礼抽一台", description: "",
      url: "https://example.org/low", publishedAt: null, tags: [], points: 100_000, comments: 2000,
    };
    const entry: TopicCluster = { ...summarizeTopic("low", [item], 0), lowSignal: true, velocityScore: 100, gapScore: 100 };
    const html = renderDrawer(undefined, entry);
    expect(html).toContain('data-rating="watch"');
    expect(html).toContain("· 观察参考");
    expect(html).toMatch(/低质内容扣 \d+ 分/u);
    expect(html).toContain("命中「抽奖营销」低质规则，信号质量分归零，评级最高为「观察参考」。");
  });

  it.each([
    ["震惊！99%的人都不知道", "标题党"],
    ["扫码进群领资料", "广告引流"],
    ["明星恋情曝光，狗仔晒红毯生图", "娱乐八卦"],
    ["每日打卡，来留个脚印", "灌水闲聊"],
  ])("derives the quality reason from an archived headline %s", (title, reason) => {
    const html = renderDrawer(undefined, { ...topic, title });
    expect(html).toContain(`命中「${reason}」低质规则`);
    expect(html).toContain('data-rating="watch"');
  });

  it("keeps the quality dimension for a substantive technical headline with clickbait punctuation", () => {
    const html = renderDrawer(undefined, { ...topic, title: "震惊！Rust 异步内存泄漏排查实录" });
    expect(html).toContain("归档标题通过低质初筛");
    expect(html).not.toContain("低质内容扣");
  });
});

describe("interaction metrics in the drawer", () => {
  function item(source: SourceId, metrics: Partial<SourceItem> = {}): SourceItem {
    return { id: source, source, region: "cn", title: "今日话题", description: "", url: "https://example.org/story",
      publishedAt: null, tags: [], points: 0, comments: 0, ...metrics };
  }

  function metrics(...items: SourceItem[]) {
    const entry = items.length ? summarizeTopic("metrics", items, 0) : topic;
    return renderDrawer(undefined, entry).match(/<dl class="idea-metrics">(.*?)<\/dl>/su)![1];
  }

  it("shows the original Douyin heat with a visible attribution and no artificial votes or comments", () => {
    const html = metrics(item("douyin", { heatValue: 11_085_000 }));
    expect(html.match(/<dt>/gu)).toHaveLength(3);
    expect(html).toContain("<dt>平台热度</dt>");
    expect(html).toContain('title="11,085,000">1,108.5 万<small>抖音热榜</small>');
    expect(html).not.toMatch(/累计赞数|累计评论/u);
  });

  it("adds answers to the Zhihu heat index without a votes slot", () => {
    const html = metrics(item("zhihu", { comments: 134, heatValue: 4_460_000 }));
    expect(html.match(/<dt>/gu)).toHaveLength(4);
    expect(html).toContain("446 万<small>知乎热榜</small>");
    expect(html).toMatch(/回答\/评论<\/dt><dd[^>]*>134<\/dd>/u);
    expect(html).not.toContain("累计赞数");
  });

  it.each(["baidu", "ithome", "sspai", "producthunt"] as const)("only shows the scores on %s", source => {
    const html = metrics(item(source));
    expect(html.match(/<dt>[^<]*<\/dt>/gu)).toEqual(["<dt>流速分</dt>", "<dt>热度指数</dt>"]);
    expect(html.match(/<dt>/gu)).toHaveLength(2);
  });

  it.each(["hackernews", "bilibili"] as const)("keeps real interaction slots including reported zeros on %s", source => {
    const html = metrics(item(source, { points: 125 }));
    expect(html.match(/<dt>/gu)).toHaveLength(4);
    expect(html).toMatch(/累计赞数<\/dt><dd[^>]*>125<\/dd>/u);
    expect(html).toMatch(/累计评论<\/dt><dd[^>]*>0<\/dd>/u);
  });

  it("preserves the first reported platform heat alongside engagement from related platforms", () => {
    const html = metrics(item("hackernews", { points: 97, comments: 4 }), item("zhihu", { heatValue: 4_460_000, comments: 129 }),
      item("douyin", { heatValue: 11_085_000 }));
    expect(html.match(/<dt>/gu)).toHaveLength(5);
    expect(html).toContain("446 万<small>知乎热榜</small>");
    expect(html).toMatch(/累计赞数<\/dt><dd[^>]*>97<\/dd>/u);
    expect(html).toMatch(/累计评论<\/dt><dd[^>]*>133<\/dd>/u);
  });

  it("hides missing reports from fallback feeds, headline-only clusters and summary-only archives", () => {
    expect(metrics(item("reddit", { interactionsUnavailable: true })).match(/<dt>/gu)).toHaveLength(2);
    expect(metrics(item("baidu"), item("ithome")).match(/<dt>/gu)).toHaveLength(2);
    expect(metrics().match(/<dt>/gu)).toHaveLength(2);
  });
});

it("explains semantic resonance alongside the headline and keeps both source discussions", () => {
  const primary: SourceItem = {
    id: "claude-main", source: "hackernews", region: "overseas", title: "Claude Code memory leak in long sessions",
    description: "Memory climbs during long sessions.", url: "https://example.org/claude-main", publishedAt: null,
    points: 60, comments: 30, tags: [],
  };
  const related: SourceItem = { ...primary, id: "claude-cn", source: "v2ex", region: "cn",
    title: "用 Claude 写代码上下文一长内存暴涨", url: "https://example.org/claude-cn" };
  const cluster = summarizeTopic("memory", [primary, related], 0);
  const reason = "两边都报告 Claude Code 在长会话中持续占用更多内存。";
  const common = { entity: "Claude Code 长会话内存", sourceGroups: [[primary.source], [related.source]] };
  const html = renderDrawer(undefined, { ...cluster, resonance: { ...common, kind: "semantic", semanticReason: reason } });
  expect(html).toContain(`<p class="semantic-resonance-note"><strong>语义共振</strong> · ${reason}</p>`);
  expect(html.indexOf(reason)).toBeLessThan(html.indexOf('class="idea-breakdown"'));
  expect(html).toContain("关于 Claude Code 长会话内存 的讨论");
  expect(html).toContain('href="https://example.org/claude-main"');
  expect(html).toContain('href="https://example.org/claude-cn"');
  expect(renderDrawer(undefined, { ...cluster, resonance: common })).not.toContain("语义共振");
});

describe("publication times on cards and in the drawer", () => {
  function renderBylines(source: SourceId, publishedAt: string | null) {
    const story = summarizeTopic("byline", [{
      source, id: "story", region: "cn", title: "今日讨论", description: "",
      url: "https://example.org/story", publishedAt, points: 0, comments: 0, tags: [],
    }], 0);
    const feed = renderToStaticMarkup(createElement(Feed, {
      topics: [story], cursor: null, deltas: new Map(), savedStatuses: new Map(),
      highlights: highlightTerms("", "", null, []), onOpen: vi.fn(), onSave: vi.fn(),
    }));
    return [feed.match(/<div class="feed-meta">(.*?)<\/div>/su)![1],
      renderDrawer(undefined, story).match(/<div class="idea-byline">(.*?)<\/div>/su)![1]];
  }

  it.each(["baidu", "juejin", "douyin", "bilibili", "zhihu"] as const)("labels an undated %s entry as a live chart", source => {
    for (const html of renderBylines(source, null)) {
      expect(html).toContain("实时热榜");
      expect(html).not.toMatch(/时间未知|<time/u);
    }
  });

  it.each([null, "invalid"])("omits the date and its separator for a news item with timestamp %s", value => {
    for (const html of renderBylines("ithome", value)) {
      expect(html).not.toMatch(/时间未知|实时热榜|feed-meta-sep|<time/u);
    }
  });

  it.each(["ithome", "juejin"] as const)("keeps the real publication time for a dated %s article", source => {
    const date = "2025-01-01T05:00:00.000Z";
    for (const html of renderBylines(source, date)) {
      expect(html).toContain('dateTime="' + date + '"');
      expect(html).not.toContain("实时热榜");
    }
  });
});

it("cleans the stored Product Hunt summary in the drawer body and the original-post label", () => {
  const stored = summarizeTopic("cloud-sync", [{
    source: "producthunt", region: "overseas", id: "ph-sync", title: "Claude-Mem Cloud Sync",
    description: "Switch devices. Keep your AI agents' memory. Discussion | Link",
    url: "https://www.producthunt.com/products/claude-mem", publishedAt: null, tags: [], points: 0, comments: 0,
  }], 0);
  const html = renderDrawer(undefined, stored);
  expect(html).toContain('class="idea-description" data-excerpt-kind="source" data-excerpt-source="producthunt">Switch devices.');
  expect(html).toContain("memory.</p>");
  expect(html).toContain("Claude-Mem Cloud Sync · Switch devices.");
  expect(html).not.toContain("Discussion | Link");
});

it("shows the related source excerpt while retaining the main post link", () => {
  const primary: SourceItem = { source: "baidu", region: "cn", id: "baidu:1", title: "海温预警", description: "https://example.org/a",
    url: "https://www.baidu.com/s?wd=weather", publishedAt: null, tags: [], points: 0, comments: 0 };
  const secondary: SourceItem = { ...primary, source: "ithome", id: "ithome:2", url: "https://ithome.com/weather/",
    description: "研究团队比较了多个海域的同期记录，发现表层水温持续偏离长期平均值。" };
  const html = renderDrawer(undefined, summarizeTopic("weather", [primary, secondary], 0));
  expect(html).toContain('class="idea-original-post" href="' + primary.url + '"');
  expect(html).toContain('data-excerpt-source="ithome"><span class="topic-excerpt-label">IT之家摘要：</span>' + secondary.description);
  expect(html).not.toContain(primary.description);
});

describe("writing status in the topic drawer", () => {
  it("exposes both topic shortcuts even in a standalone archive drawer", () => {
    const html = renderDrawer("drafting");
    expect(html).toContain('aria-keyshortcuts="s"');
    expect(html).toContain('aria-keyshortcuts="c"');
    expect(html).toContain("复制选题简报、创作状态与备注");
  });

  it("puts the visible drawer topic and current personal notes in the copied brief", () => {
    const current = { ...topic, title: "今天的 SQLite 讨论", velocityScore: 89 };
    const saved = { topic, status: "drafting" as const, note: "补上查询计划对比。", savedAt: topic.date };
    const brief = topicBriefMarkdown(current, saved);
    expect(brief).toContain("# 今天的 SQLite 讨论");
    expect(brief).toContain("流速 89/100");
    expect(brief).toContain("创作状态 · 起稿中");
    expect(brief).toContain("> 补上查询计划对比。");
    expect(brief).not.toContain(topic.title);
  });

  it("shows notes but hides writing status until a topic is saved", () => {
    const html = renderDrawer();
    expect(html).toContain("<textarea");
    expect(html).not.toContain('type="radio"');
    expect(html).not.toContain('role="radiogroup"');
  });

  it.each(writingStatuses)("reflects the saved library status %s as the only checked option", status => {
    const inputs = renderDrawer(status).match(/<input\b[^>]*type="radio"[^>]*>/g) ?? [];
    expect(inputs).toHaveLength(3);
    const selected = inputs.filter(input => input.includes(" checked="));
    expect(selected).toHaveLength(1);
    expect(selected[0]).toContain(`value="${status}"`);
  });
});

describe("continuous reading in the topic drawer", () => {
  it("omits paging controls for an entry opened outside a list", () => {
    expect(renderDrawer()).not.toContain('aria-label="连续浏览话题"');
  });

  it.each([[0, 1], [-1, 3], [3, 3]])("omits paging for an unavailable position %i in %i topics", (index, total) => {
    expect(renderDrawer(undefined, topic, { index, total, onStep: vi.fn() })).not.toContain('class="idea-pager"');
  });

  it.each([
    [0, true, false], [1, false, false], [2, false, true],
  ] as const)("exposes valid directions and the one-based position at index %i", (index, previousDisabled, nextDisabled) => {
    const html = renderDrawer(undefined, topic, { index, total: 3, onStep: vi.fn() });
    const previous = html.match(/<button[^>]+aria-label="上一条"[^>]*>/)?.[0];
    const next = html.match(/<button[^>]+aria-label="下一条"[^>]*>/)?.[0];
    expect(previous).toContain('aria-keyshortcuts="["');
    expect(next).toContain('aria-keyshortcuts="]"');
    expect(previous?.includes(" disabled")).toBe(previousDisabled);
    expect(next?.includes(" disabled")).toBe(nextDisabled);
    expect(html).toContain(`>${index + 1} / 3</span>`);
  });
});

describe("archived source links", () => {
  it.each(["javascript:alert(1)", "data:text/html,example", "vbscript:example"])(
    "keeps the discussion label as plain text for %s", url => {
      const html = renderDrawer(undefined, { ...topic, url });
      expect(html).toContain(`<span>${topic.title}</span>`);
      expect(html).not.toContain("href=");
    },
  );

  it("keeps a valid source link navigable in a separate tab", () => {
    const html = renderDrawer();
    expect(html).toContain(`href="${topic.url}" target="_blank" rel="noopener noreferrer"`);
  });
});

describe("original post in the sticky drawer header", () => {
  const primary: SourceItem = {
    source: "v2ex", region: "cn", id: "123", title: "重构复盘", description: "",
    url: "https://www.v2ex.com/t/123", publishedAt: null, tags: [], points: 0, comments: 3,
  };
  const related: SourceItem = { ...primary, source: "hackernews", id: "42", url: "https://example.org/article" };

  function header(entry: IdeaTopic) {
    return renderDrawer(undefined, entry, { index: 154, total: 155, onStep: vi.fn() })
      .match(/<header\b[^>]*>(.*?)<\/header>/su)![1];
  }

  it.each(["http://example.org/old", "https://example.org/review"])("opens a valid archived URL in an isolated tab (%s)", url => {
    const html = header({ ...topic, url });
    expect(html).toContain(`href="${url}" target="_blank" rel="noopener noreferrer"`);
    expect(html).toContain('aria-keyshortcuts="o"');
    expect(html).toContain("原帖</a>");
    expect(html).toContain("155 / 155");
  });

  it("opens the primary discussion and follows the new primary when moving to another topic", () => {
    expect(header(summarizeTopic("v2ex-first", [primary, related], 0))).toContain(`href="${primary.url}"`);
    const hnHeader = header(summarizeTopic("hn-first", [related, primary], 0));
    expect(hnHeader).toContain('href="https://news.ycombinator.com/item?id=42"');
    expect(hnHeader).not.toContain(primary.url);
    expect(hnHeader).not.toContain(related.url);
  });

  it.each(["javascript:alert(1)", "data:text/html,unsafe", "vbscript:example", "/relative", ""])(
    "omits the header action for an unavailable primary URL (%s), even with valid related links", url => {
      for (const entry of [{ ...topic, url }, summarizeTopic("unsafe", [{ ...primary, url }, related], 0)]) {
        const html = header(entry);
        expect(html).not.toMatch(/<a\b|idea-original-post|aria-keyshortcuts="o"/u);
        expect(html).toContain('aria-keyshortcuts="c"');
      }
    },
  );
});
