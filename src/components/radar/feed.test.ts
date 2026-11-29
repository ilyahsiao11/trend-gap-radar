import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { defaultRankingSort, projectTopics } from "@/lib/client/filters";
import { highlightTerms } from "@/lib/client/highlight";
import type { SavedStatuses } from "@/lib/client/library";
import { summarizeTopic } from "@/lib/engine/summary";
import { topicTranslationItem } from "@/lib/translation-shared";
import type { SourceItem, TopicCluster } from "@/lib/types";
import { Feed, Ranking, RightRail, TopicExcerptText } from "./feed";

describe("headline-only source summaries", () => {
  const baidu: SourceItem = {
    id: "baidu:1", title: "最强厄尔尼诺来了", source: "baidu", region: "cn", publishedAt: null,
    url: "https://m.baidu.com/s?wd=topic", feedRank: 1, points: 0, comments: 0, description: "", tags: [],
  };
  const douyin: SourceItem = { ...baidu, source: "douyin", id: "douyin:7",
    url: "https://www.douyin.com/search/topic", feedRank: 7 };

  function summary(items: SourceItem[], enabled = items.map(item => item.source)) {
    const topics = projectTopics([summarizeTopic("cluster", items, 0)], enabled, 0);
    const html = renderToStaticMarkup(createElement(Feed, {
      topics, cursor: null, deltas: new Map(), savedStatuses: new Map(),
      highlights: highlightTerms("", "", null, []), onOpen: vi.fn(), onSave: vi.fn(),
    }));
    return html.match(/<p class="feed-summary"[^>]*>.*?<\/p>/su)?.[0];
  }

  it("labels generated copy and recomputes it using only the projected platforms", () => {
    const crossSource = summary([baidu, douyin]);
    const projected = summary([baidu, douyin], ["douyin"]);
    expect(crossSource).toContain('data-excerpt-kind="highlight"');
    expect(crossSource).toContain('class="topic-excerpt-label">看点：</span>');
    expect(crossSource).toMatch(/2 个(?:中文)?平台/u);
    expect(projected).toContain('data-excerpt-kind="highlight"');
    expect(projected).not.toMatch(/2 个(?:中文)?平台|百度|点击查看/u);
  });

  it.each([undefined, 0, -1, 1.5])("keeps template calls to action out of a board with unavailable rank %s", feedRank => {
    const html = summary([{ ...baidu, feedRank, description: "收录于百度热搜实时榜，点击查看相关讨论与资讯。" }]);
    expect(html).toContain('data-excerpt-kind="highlight"');
    expect(html).not.toMatch(/点击查看|第 (?:0|-1|1\.5) 位/u);
  });

  it("keeps a native summary and treats a repeated headline as missing copy", () => {
    expect(summary([{ ...baidu, description: "  大洋温度继续上升，\n沿岸降雨影响预计持续数周。 " }]))
      .toContain('data-excerpt-kind="source" data-excerpt-source="baidu">大洋温度继续上升， 沿岸降雨影响预计持续数周。');
    expect(summary([{ ...douyin, description: douyin.title }])).toContain('data-excerpt-kind="highlight"');
  });

  it("shows a Zhihu image-only teaser as a highlight and never clips a visible symbol in half", () => {
    const zhihu: SourceItem = { ...baidu, source: "zhihu", id: "zhihu:3", description: "[4 张图片]" };
    expect(summary([zhihu])).toContain('data-excerpt-kind="highlight"');
    expect(summary([zhihu])).not.toContain("张图片");
    const lead = "量".repeat(208);
    expect(summary([{ ...zhihu, description: `${lead}👩‍💻代码` }])).toContain(`${lead}…</p>`);
  });

  it("attributes the selected source excerpt and removes it when that source is excluded", () => {
    const secondary: SourceItem = { ...baidu, source: "ithome", id: "ithome:2", url: "https://ithome.com/tech",
      description: "监测显示海温连续三个月偏高，东太平洋沿岸降雨可能继续偏多。" };
    expect(summary([baidu, secondary])).toContain('data-excerpt-kind="source" data-excerpt-source="ithome">'
      + '<span class="topic-excerpt-label">IT之家摘要：</span>' + secondary.description);
    expect(summary([baidu, secondary], ["baidu"])).not.toContain(secondary.description);
  });

  it("translates the selected English excerpt and protects generated copy from stale translations", () => {
    const secondary: SourceItem = { ...baidu, region: "overseas", source: "arstechnica", id: "ars:2", url: "https://arstechnica.com/weather/",
      description: "Researchers recorded warmer Pacific waters for three consecutive months." };
    const picked = summarizeTopic("en-linked", [baidu, secondary], 0);
    const input = topicTranslationItem(picked);
    expect(input.summary).toBe(secondary.description);
    const html = renderToStaticMarkup(createElement(TopicExcerptText, { topic: picked, compact: true,
      translationInput: input.summary, translation: "研究人员连续三个月记录到太平洋海水升温。" }));
    expect(html).toContain('class="bilingual-translation"');
    expect(html).toContain('class="topic-excerpt-label">Ars Technica摘要：</span>');
    expect(html).toContain('class="bilingual-original" lang="en">' + secondary.description);

    const thin = summarizeTopic("zh-thin", [baidu], 0);
    expect(topicTranslationItem(thin).summary).toBeUndefined();
    const highlight = renderToStaticMarkup(createElement(TopicExcerptText, { topic: thin,
      translationInput: secondary.description, translation: "已过期的英文摘要译文。" }));
    expect(highlight).toContain('data-excerpt-kind="highlight"');
    expect(highlight).not.toMatch(/bilingual-original|已过期/u);
  });
});

describe("native chart heat in the featured footer", () => {
  const chart: SourceItem = {
    id: "question", title: "行业讨论", source: "zhihu", region: "cn", publishedAt: null,
    url: "https://www.zhihu.com/question/123", points: 0, comments: 134, heatValue: 11_630_000,
    description: "", tags: [],
  };
  const douyin: SourceItem = { ...chart, id: "douyin", source: "douyin", heatValue: 11_200_000, comments: 0 };
  function footer(...items: SourceItem[]) {
    const html = renderToStaticMarkup(createElement(Feed, {
      topics: [summarizeTopic("chart", items, 0)], cursor: null, deltas: new Map(), savedStatuses: new Map(),
      highlights: highlightTerms("", "", null, []), onOpen: vi.fn(), onSave: vi.fn(),
    }));
    return html.match(/<footer class="feed-card-foot">([\s\S]+?)<\/footer>/)![1];
  }

  it("shows Zhihu's reported heat plus answers and omits the zero vote count", () => {
    const html = footer(chart);
    expect(html).toContain('title="知乎热榜 · 平台热度 11,630,000">1,163 万热度');
    expect(html).toContain('aria-label="回答或评论 134"');
    expect(html).not.toContain("获赞");
  });

  it("retains only native heat for a Douyin item without votes or replies", () => {
    const html = footer(douyin);
    expect(html).toContain("1,120 万热度");
    expect(html).not.toContain("获赞");
    expect(html).not.toContain("评论");
  });

  it("does not turn a Baidu chart position into votes or zero replies", () => {
    const html = footer({ ...douyin, source: "baidu", feedRank: 1, heatValue: undefined });
    expect(html).not.toContain('class="feed-interaction"');
    expect(html).toContain('1 个平台');
  });

  it.each([[0], [undefined]])("omits unavailable chart metrics at heat %s", (heatValue) => {
    expect(footer({ ...douyin, heatValue })).not.toContain('class="feed-interaction"');
    expect(footer({ ...chart, heatValue })).toContain('aria-label="回答或评论 134"');
  });

  it.each([[8_000, "8,000 热度"], [25_000, "2.5 万热度"], [150_000_000, "1.5 亿热度"]])(
    "formats heat %i in Chinese units", (heatValue, label) => {
      expect(footer({ ...chart, heatValue })).toContain(label);
    },
  );

  it("uses a single attributable heat reading for a cross-platform topic", () => {
    const both = footer(chart, douyin);
    expect(both).toContain("1,163 万热度");
    expect(both).not.toContain("2,283 万热度");
    const byRelatedSource = footer({ ...chart, heatValue: undefined }, douyin);
    expect(byRelatedSource).toContain(">抖音热榜 1,120 万热度");
  });

  it("preserves actual votes and combines replies when another platform reports engagement", () => {
    const html = footer(chart, { ...douyin, source: "bilibili", points: 80, comments: 5, heatValue: undefined });
    expect(html).toContain('aria-label="获赞 80"');
    expect(html).toContain('aria-label="回答或评论 139"');
    expect(html).not.toContain("平台热度");
  });

  it.each(["ithome", "sspai", "producthunt"] as const)("hides unavailable votes and replies for the %s feed", source => {
    const html = footer({ ...douyin, source, heatValue: undefined });
    expect(html).not.toContain('class="feed-interaction"');
    expect(html).toContain("1 个平台");
  });

  it("keeps both platforms visible on the Baidu and IT Home story without artificial zeros", () => {
    const first: SourceItem = { ...douyin, source: "baidu", heatValue: undefined };
    const second: SourceItem = { ...first, id: "ithome:2", source: "ithome" };
    for (const items of [[first, second], [second, first]]) {
      const html = footer(...items);
      expect(html).toContain("2 个平台");
      expect(html).not.toContain('class="feed-interaction"');
    }
  });

  it.each(["hackernews", "reddit", "devto", "bilibili", "juejin"] as const)(
    "keeps reported zeros from %s even when it is a related discussion", source => {
      const html = footer({ ...douyin, source: "sspai", heatValue: undefined }, { ...douyin, source, heatValue: undefined });
      expect(html).toContain('aria-label="获赞 0"');
      expect(html).toContain('aria-label="评论 0"');
    },
  );

  it.each([["v2ex", "评论"], ["zhihu", "回答或评论"]] as const)(
    "shows only the reply count for %s", (source, label) => {
      const html = footer({ ...douyin, source, heatValue: undefined });
      expect(html).not.toContain("获赞");
      expect(html).toContain(`aria-label="${label} 0"`);
    },
  );

  it("hides unavailable counts on Reddit's RSS fallback while retaining another source's metrics", () => {
    const fallback: SourceItem = { ...douyin, source: "reddit", interactionsUnavailable: true, heatValue: undefined };
    expect(footer(fallback)).not.toContain('class="feed-interaction"');
    const html = footer(fallback, { ...fallback, source: "hackernews", interactionsUnavailable: undefined });
    expect(html).toContain('aria-label="获赞 0"');
    expect(html).toContain('aria-label="评论 0"');
  });

  it("shows positive snapshot counts even when the source currently provides no interaction metrics", () => {
    const html = footer({ ...douyin, source: "producthunt", points: 7, comments: 3, heatValue: undefined });
    expect(html).toContain('aria-label="获赞 7"');
    expect(html).toContain('aria-label="评论 3"');
  });
});

it("shows the saved topic's status in both lists and leaves a matching unsaved title unmarked", () => {
  const savedStatuses: SavedStatuses = new Map([["saved", "drafting"]]);
  const topic = summarizeTopic("saved", [{
    id: "post", title: "SQLite indexes", source: "devto", region: "overseas", publishedAt: null,
    url: "https://example.org/post", points: 0, comments: 0, description: "", tags: [],
  }], 0);

  for (const id of ["saved", "unsaved"]) {
    const common = { topics: [{ ...topic, id }], deltas: new Map(), savedStatuses, cursor: null,
      highlights: highlightTerms("", "", null, []), onOpen: vi.fn() };
    const feed = renderToStaticMarkup(createElement(Feed, {
      ...common, onSave: vi.fn(),
    }));
    const ranking = renderToStaticMarkup(createElement(Ranking, {
      ...common, sort: defaultRankingSort, onSort: vi.fn(),
    }));
    const saved = id === "saved";
    expect(feed).toContain(`aria-pressed="${saved}"`);
    expect(feed).toContain(saved ? "起稿中</button>" : "收藏</button>");
    expect(ranking.includes('class="writing-status-badge"')).toBe(saved);
    expect(ranking.includes(">起稿中</span>")).toBe(saved);
  }
});

it("marks only matching non-low-signal cards as focused without removing any articles", () => {
  const topic = summarizeTopic("focused", [{
    id: "post", title: "SQLite indexes", source: "devto", region: "overseas", publishedAt: null,
    url: "https://example.org/post", points: 0, comments: 0, description: "", tags: [],
  }], 0);
  const topics: TopicCluster[] = [topic, { ...topic, id: "elsewhere" }, { ...topic, id: "low-signal", lowSignal: true }];
  const props = { topics, deltas: new Map(), savedStatuses: new Map(), cursor: null,
    highlights: highlightTerms("", "", null, []), onOpen: vi.fn(), onSave: vi.fn() };
  const render = (focusTopicIds?: ReadonlySet<string>) => renderToStaticMarkup(createElement(Feed, { ...props, focusTopicIds }));
  expect(render()).not.toContain('class="feed-focus"');
  const focusedMarkup = render(new Set(["focused", "low-signal"]));
  const articles = focusedMarkup.match(/<article[^>]*>[\s\S]+?<\/article>/gu) ?? [];
  expect(articles).toHaveLength(3);
  expect(articles[0]).toContain('<span class="feed-focus" title="符合主攻赛道">主攻</span>');
  expect(articles[1]).not.toContain('class="feed-focus"');
  expect(articles[2]).not.toContain('class="feed-focus"');
});

it.each(["claude agent", "Ｃｌａｕｄｅ　ａｇｅｎｔ"])("marks title and summary terms under the list query %s", query => {
  const topic = summarizeTopic("found", [{
    id: "post", source: "devto", region: "overseas", publishedAt: null, url: "https://example.org/post",
    title: "Claude & agent", description: "让 ＡＧＥＮＴ 调用 Ｃｌａｕｄｅ。", tags: [], points: 0, comments: 0,
  }], 0);
  const common = { topics: [topic], deltas: new Map(), savedStatuses: new Map(), cursor: null,
    highlights: highlightTerms(query, "", null, []), onOpen: vi.fn() };
  const marks = (html: string) => Array.from(html.matchAll(/<mark class="radar-highlight">([^<]*)<\/mark>/g), match => match[1]);
  const feed = renderToStaticMarkup(createElement(Feed, { ...common, onSave: vi.fn() }));
  const ranking = renderToStaticMarkup(createElement(Ranking, { ...common, sort: defaultRankingSort, onSort: vi.fn() }));

  expect(marks(feed)).toEqual(["Claude", "agent", "ＡＧＥＮＴ", "Ｃｌａｕｄｅ"]);
  expect(marks(ranking)).toEqual(["Claude", "agent"]);
});

it("shows the editorial value only when a score is supplied for the card, including zero", () => {
  const first = summarizeTopic("rated", [{
    id: "post", title: "SQLite indexes", source: "devto", region: "overseas", publishedAt: null,
    url: "https://example.org/post", points: 22, comments: 5, description: "", tags: [],
  }], 0);
  const topics = [first, { ...first, id: "zero" }, { ...first, id: "unrated" }];
  const common = { topics, deltas: new Map(), savedStatuses: new Map(), cursor: null,
    highlights: highlightTerms("", "", null, []), onOpen: vi.fn(), onSave: vi.fn() };
  const values = new Map([["rated", 84], ["zero", 0]]);
  expect(renderToStaticMarkup(createElement(Feed, common))).not.toContain('class="feed-value"');
  const html = renderToStaticMarkup(createElement(Feed, { ...common, editorialValues: values }));
  expect(Array.from(html.matchAll(/<span class="feed-value"[^>]*>(.*?)<\/span>/gu), match => match[1]))
    .toEqual(["价值 84", "价值 0"]);
});

describe("low-signal reasons in featured cards", () => {
  function newTopic(title: string) {
    return summarizeTopic("topic", [{
      id: "post", title, source: "devto", region: "overseas", publishedAt: null,
      url: "https://example.org/post", points: 0, comments: 0, description: "", tags: [],
    }], 0);
  }

  function render(topic: TopicCluster, onHideLowSignal?: () => void) {
    return renderToStaticMarkup(createElement(Feed, {
      topics: [topic], deltas: new Map(), savedStatuses: new Map(), cursor: null,
      highlights: highlightTerms("", "", null, []), onOpen: vi.fn(), onSave: vi.fn(), onHideLowSignal,
    }));
  }

  it.each([
    ["gossip", "娱乐八卦"], ["giveaway", "抽奖营销"], ["clickbait", "标题党"],
    ["promo", "广告引流"], ["fluff", "灌水闲聊"],
  ] as const)("shows %s with an accessible filtering action", (reason, label) => {
    const topic: TopicCluster = { ...newTopic("本周帖子"), lowSignal: true, lowSignalReason: reason };
    const html = render(topic, vi.fn());
    expect(html).toContain(`class="feed-low-signal" type="button" data-reason="${reason}"`);
    expect(html).toContain(`aria-label="低质 · ${label}，开启「过滤低质」"`);
    expect(html).toContain('title="开启「过滤低质」，隐藏所有低质话题"');
    expect(html).toContain(`>低质 · ${label}</button>`);
  });

  it("does not show the action for protected content or when the workspace has enabled filtering", () => {
    expect(render(newTopic("震惊！Rust 异步内存泄漏排查实录"), vi.fn())).not.toContain('class="feed-low-signal"');
    const flagged: TopicCluster = { ...newTopic("本周帖子"), lowSignal: true, lowSignalReason: "fluff" };
    expect(render(flagged)).not.toContain('class="feed-low-signal"');
  });

  it("recovers a reason when a legacy flagged card still has evidence and labels unclassified flags generically", () => {
    const flagged: TopicCluster = { ...newTopic("转发抽奖，抽一台新手机"), lowSignal: true, lowSignalReason: undefined };
    const unknown: TopicCluster = { ...newTopic("本周帖子"), lowSignal: true, lowSignalReason: undefined };
    expect(render(flagged, vi.fn())).toContain(">低质 · 抽奖营销</button>");
    expect(render(unknown, vi.fn())).toContain(">低质</button>");
  });
});

it("labels entity resonance on ranking rows independently of gap type or platform count", () => {
  const post: SourceItem = {
    id: "codex", title: "Codex", source: "devto", region: "overseas", publishedAt: null,
    url: "https://example.org/codex", description: "", tags: [], points: 0, comments: 0,
  };
  const crossPost = summarizeTopic("cross-post", [post, { ...post, id: "mirror", source: "v2ex", region: "cn" }], 0);
  const shared: TopicCluster = { ...crossPost, id: "shared", gapType: null,
    resonance: { entity: "Codex & MCP", sourceGroups: [["devto"], ["v2ex"]] } };
  function render(topic: TopicCluster) {
    return renderToStaticMarkup(createElement(Ranking, {
      topics: [topic], cursor: null, sort: defaultRankingSort, onSort: vi.fn(), onOpen: vi.fn(),
      highlights: highlightTerms("", "", null, []), deltas: new Map(), savedStatuses: new Map(),
    }));
  }
  const badge = 'title="跨平台共振 · Codex &amp; MCP">共振</span>';
  expect(render(shared)).toContain(badge);
  const tutorial = render({ ...shared, gapType: "tutorial" });
  expect(tutorial).toContain(badge);
  expect(tutorial).toContain("求教程");
  expect(crossPost.sourceIds).toHaveLength(2);
  expect(render(crossPost)).not.toContain("共振");
});

it("places the semantic reason inside the feed disclosure and on the ranking badge", () => {
  const post: SourceItem = {
    id: "claude-hn", title: "Claude Code memory leak in long sessions", source: "hackernews", region: "overseas",
    url: "https://example.org/claude-memory", description: "", publishedAt: null, tags: [], points: 60, comments: 30,
  };
  const crossPost = summarizeTopic("claude-memory", [post, {
    ...post, id: "claude-v2ex", title: "用 Claude 写代码上下文一长内存暴涨", source: "v2ex", region: "cn",
    url: "https://example.org/claude-long-session",
  }], 0);
  const reason = "两边都讨论 Claude Code 长会话的内存增长与 <退出后释放>。";
  const topic: TopicCluster = { ...crossPost, resonance: {
    kind: "semantic", entity: "Claude Code 长会话内存", sourceGroups: [["hackernews"], ["v2ex"]], semanticReason: reason,
  } };
  const common = { topics: [topic], cursor: null, deltas: new Map(), savedStatuses: new Map(),
    highlights: highlightTerms("", "", null, []), onOpen: vi.fn() };
  const feed = renderToStaticMarkup(createElement(Feed, { ...common, onSave: vi.fn() }));
  const disclosure = feed.match(/<details class="feed-related">([\s\S]*?)<\/details>/u)?.[1];
  expect(disclosure).toContain('data-kind="semantic"');
  expect(disclosure).toContain('</summary><p class="semantic-resonance-note"><strong>语义共振</strong> · 两边都讨论');
  expect(disclosure).toContain("&lt;退出后释放&gt;");
  expect(disclosure).toContain("用 Claude 写代码上下文一长内存暴涨");

  const ranking = renderToStaticMarkup(createElement(Ranking, { ...common, sort: defaultRankingSort, onSort: vi.fn() }));
  expect(ranking).toContain('data-kind="semantic" title="语义共振 · Claude Code 长会话内存 · 两边都讨论 Claude Code 长会话的内存增长与 &lt;退出后释放&gt;。">语义共振</span>');
});

it.each(["feed", "ranking"])("makes the next page's %s title available for focus when the drawer closes", view => {
  const topic = summarizeTopic("example", [{
    id: "post", source: "devto", region: "overseas", publishedAt: null, title: "SQLite indexes",
    url: "https://example.org/post", description: "", points: 0, comments: 0, tags: [],
  }], 0);
  const topics = Array.from({ length: 25 }, (_, index) => ({ ...topic, id: String(index + 1), title: `Topic ${index + 1}` }));
  const common = { topics, cursor: { id: "25" }, suspendCursorFocus: true,
    deltas: new Map(), savedStatuses: new Map(), highlights: highlightTerms("", "", null, []), onOpen: vi.fn() };
  const html = renderToStaticMarkup(view === "feed"
    ? createElement(Feed, { ...common, onSave: vi.fn() })
    : createElement(Ranking, { ...common, sort: defaultRankingSort, onSort: vi.fn() }));
  expect(html).toContain('data-topic-id="25" data-cursor="true"');
  expect(html.match(/<button[^>]*aria-current="true"[^>]*>Topic 25<\/button>/g)).toHaveLength(1);
});

it("renders Top 5 in the supplied drawer order, showing only applicable platform and writing labels", () => {
  const post: SourceItem = {
    id: "dev", source: "devto", region: "overseas", publishedAt: null, title: "SQLite indexes",
    url: "https://example.org/dev", description: "", points: 0, comments: 0, tags: [],
  };
  const topic = summarizeTopic("solo", [post], 0);
  const shared: TopicCluster = { ...topic, id: "shared", sourceIds: ["devto", "v2ex"] };
  const topTopics = [shared, { ...topic, id: "draft" }, { ...topic, id: "published" }, topic];
  const savedStatuses: SavedStatuses = new Map([["shared", "planned"], ["draft", "drafting"], ["published", "published"]]);
  const markup = renderToStaticMarkup(createElement(RightRail, {
    topTopics, savedStatuses, keywords: [], keyword: "", onOpen: vi.fn(), onRank: vi.fn(), onKeyword: vi.fn(), children: null,
  }));
  const buttons = [...markup.matchAll(/<button[^>]*data-rail-topic-id="([^"]+)"[^>]*>[\s\S]*?<\/button>/g)];
  expect(buttons.map(button => button[1])).toEqual(topTopics.map(item => item.id));
  expect(buttons.every(button => button[0].includes('aria-haspopup="dialog"'))).toBe(true);
  expect(buttons[0][0]).toContain('title="Dev.to、V2EX">2 平台');
  expect(buttons[0][0]).toContain('已收入选题库 · 待写');
  expect(buttons[1][0]).toContain('已收入选题库 · 起稿中');
  expect(buttons[2][0]).toContain('已收入选题库 · 已发布');
  expect(buttons.slice(1).every(button => !button[0].includes(" 平台"))).toBe(true);
  expect(buttons[3][0]).not.toContain('feed-top-meta');
});
