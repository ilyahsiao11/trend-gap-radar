import { describe, expect, it } from "vitest";
import type { GapType, SourceItem, TopicCluster } from "../types";
import { buildDigest, buildKeywords, buildReports, digestTopic, mergeDailyDigests, renderDigest, restoreDigest } from "./reports";
import { categorizeKeywords, extractKeywords, isKeywordNoise } from "./keywords";
import { summarizeTopic } from "./summary";

const now = Date.parse("2026-11-27T16:30:00Z");

function item(id: string, source: SourceItem["source"], title: string): SourceItem {
  return {
    id, source, title, url: `https://example.org/${id}`, description: "", publishedAt: null,
    region: source === "sspai" || source === "v2ex" ? "cn" : "overseas", points: 10, comments: 2, tags: [],
  };
}

function cluster(id: string, primaryItem: SourceItem, fields: Partial<TopicCluster> = {}): TopicCluster {
  return {
    id, primaryItem, title: primaryItem.title, relatedItems: [], sourceIds: [primaryItem.source],
    category: "development", keywords: [], velocityScore: 72, heatIndex: 80,
    trendStatus: "rising", sparkline: Array(9).fill(10),
    gapType: null, gapScore: 0, gapReason: "", ...fields,
  };
}

const first = item("postgres", "hackernews", "PostgreSQL PostgreSQL performance");
const second = item("query-plan", "v2ex", "PostgreSQL tuning");
const shared = cluster("databases", first, { relatedItems: [second], sourceIds: ["hackernews", "v2ex"] });
const other = cluster("robots", item("robots", "devto", "Robotics industry"), { category: "business", velocityScore: 80 });

describe("digest editorial selection", () => {
  const noise = cluster("gossip", item("gossip", "v2ex", "明星官宣结婚，恋情冲上热搜"), {
    lowSignal: true, velocityScore: 100, gapType: "tutorial", gapScore: 100,
  });
  const giveaway = cluster("giveaway", item("giveaway", "v2ex", "转发抽奖，抽一台新手机"), {
    lowSignal: true, velocityScore: 92, gapType: "tutorial", gapScore: 95,
  });
  const overseas = { ...other, gapType: "tutorial" as const, gapScore: 69 };
  const domestic = cluster("local", item("local", "v2ex", "数据库的本地备份策略"), { velocityScore: 75, gapType: "tutorial", gapScore: 72 });
  const semantic = { ...shared, resonance: { kind: "semantic" as const, entity: "PostgreSQL 调优",
    semanticReason: "海内外讨论相同的查询性能问题。", sourceGroups: [["hackernews"], ["v2ex"]] } } satisfies TopicCluster;

  it("excludes high-scoring noise from the lead, category and cross-region editorial context", () => {
    const day = buildDigest([noise, giveaway, overseas, domestic, semantic], now);
    expect(day.topTrend?.id).toBe(overseas.id);
    expect(day.topGaps.tutorial.map(({ id }) => id)).toEqual([domestic.id, overseas.id]);
    expect(day.markdown).not.toMatch(/明星官宣|转发抽奖/u);
    expect(day.editorial).toEqual({
      infoGapCounts: { "overseas-to-cn": 1, "cn-to-overseas": 1 },
      infoGapHighlights: [{ direction: "overseas-to-cn", topic: expect.objectContaining({ id: overseas.id }) },
        { direction: "cn-to-overseas", topic: expect.objectContaining({ id: domestic.id }) }],
      semanticResonance: { count: 1, topics: [expect.objectContaining({ id: semantic.id,
        snapshot: expect.objectContaining({ topic: semantic }) })] },
    });
  });

  it("excludes live DEV pet photos and Bilibili AI karaoke while retaining open-source projects and science picks", () => {
    const sourceTitles = [
      { ...item("pet", "devto", "🐾 DEV Pet Corner #8: Show Us Your Pets!"), tags: ["watercooler"] },
      { ...item("cover", "bilibili", "deepseek翻唱《One Last Kiss》感谢大肥鱼来到我的世界【AI MV大赛】"), tags: ["MAD·AMV"] },
      item("oss", "devto", "🍲 Welcome to the OSS Potluck Party! 🎉"),
      item("math", "bilibili", "【漫士】所以，到底啥是黎曼猜想？怎么解决的？"),
    ];
    const topics = sourceTitles.map((post, i) => ({
      ...summarizeTopic(post.id, [post], now), velocityScore: 94 - i * 6,
      gapType: "deep_dive" as const, gapScore: 75,
    }));
    const daily = buildDigest(topics, now);
    expect(daily.topTrend?.id).toBe("oss");
    expect(daily.topGaps.deep_dive.map(pick => pick.id)).toEqual(["oss", "math"]);
    expect(daily.editorial?.infoGapHighlights.map(({ topic }) => topic.id)).toEqual(["oss", "math"]);
  });

  it("keeps a lead as a fallback when everything is low signal, leaving recommendations empty", () => {
    const day = buildDigest([giveaway, noise], now);
    expect(day.topTrend?.id).toBe(noise.id);
    expect(Object.values(day.topGaps).flat()).toEqual([]);
    expect(day.editorial).toEqual({ infoGapCounts: { "overseas-to-cn": 0, "cn-to-overseas": 0 },
      infoGapHighlights: [], semanticResonance: { count: 0, topics: [] } });
  });

  it("removes old archive peaks marked low signal and promotes a clean saved pick when necessary", () => {
    const original = buildDigest([overseas], now);
    const old = renderDigest(original.date, digestTopic(noise, now), { ...original.topGaps,
      tutorial: [digestTopic(giveaway, now), ...original.topGaps.tutorial] });
    expect(restoreDigest(old).topTrend?.id).toBe(overseas.id);
    expect(restoreDigest(old).topGaps.tutorial.map(({ id }) => id)).toEqual([overseas.id]);
    const next = buildDigest([domestic, semantic], now);
    const merged = mergeDailyDigests(old, next, [domestic, semantic]);
    expect(merged.topTrend?.id).toBe(domestic.id);
    expect(merged.topGaps.tutorial.map(({ id }) => id)).toEqual([domestic.id, overseas.id]);
    expect(merged.editorial).toEqual(next.editorial);
  });
});

describe("heatmap and surging keywords", () => {
  it.each([
    ["从传统编码到 AI Coding", "development"],
    ["怎么为电子书阅读器添加批注", "productivity"],
    ["产品用户反馈很少，冷启动该怎么做", "business"],
    ["如何优化服务器的冷启动", "development"],
    ["冬天汽车冷启动", "technology"],
    ["周末读完一本电子书", "general"],
    ["A股迎史诗级暴涨", "business"],
    ["10万起存的大额存单要来了", "business"],
    ["恒大汽车上市地位被取消", "business"],
    ["尊界 V800 刹车踏板支架断裂", "technology"],
    ["内存涨价预期大幅下调", "technology"],
    ["魏牌高山右舵版车型在香港市场上市", "technology"],
    ["上汽大通 2027 款大家 7 MPV 上市：CLTC 续航至高 570km", "technology"],
    ["Origin Code 预告 Vortex Evo DDR5 内存模组", "technology"],
    ["Flutter Perfetto 与 Android 原生内存分析", "development"],
    ["最强厄尔尼诺来了", "science"],
    ["某地发生地震", "science"],
    ["国产人形机器人语音模型实现多模态互动", "ai"],
    ["脑机接口取得新进展", "science"],
    ["新能源材料有了新发现", "science"],
    ["用快捷键整理知识库和工作流", "productivity"],
    ["黄金周假期出游", "general"],
  ])("classifies the Chinese discussion %s for the heatmap", (title, category) => {
    const post = item("cn-topic", "v2ex", title);
    const topic = summarizeTopic(post.id, [post], now);
    const { heatmapData } = buildReports([topic], now);
    expect(heatmapData[0]).toMatchObject({ category, cnItemCount: 1, cnHeat: 100 });
  });

  it.each([
    ["ai", "具身智能 人形机器人 机器人 算力 多模态 语音模型 文生视频 ＡＩ搜索 智能助手"],
    ["development", "程序员 开源 框架 算法 接口 客户端 插件 云原生 大模型部署 终端"],
    ["business", "Ａ股 股市 沪深 创业板 大额存单 存单 银行 利率 黄金 基金 消费 楼市 房价 关税 外贸 财报 营收 上市 市值 降价 涨价 二手 电商 零售"],
    ["technology", "汽车 新能源 电动车 车展 刹车 电池 固态电池 内存 硬盘 电脑 笔记本 平板 手表 耳机 相机 无人机 光刻机 卫星 通信 ５Ｇ ６Ｇ 鸿蒙 系统更新 游戏 主机 显卡"],
    ["science", "地震 厄尔尼诺 气象 极端天气 台风 气候 天文 月球 火星 火箭 空间站 基因 医学 疫苗 病毒 脑机接口 核聚变 新能源材料"],
    ["productivity", "知识库 工作流 快捷键 效率工具 剪贴板 书签 同步 文档 表格 思维导图"],
  ])("recognizes each Chinese board subject in %s without extra context", (category, terms) => {
    for (const term of terms.split(" ")) {
      expect(categorizeKeywords(extractKeywords(term)), term).toBe(category);
    }
  });

  it("keeps mixed-script names whole without matching substrings of Latin identifiers", () => {
    expect(extractKeywords("看Ａ 股、ＡＩ 搜索和５Ｇ的变化")).toEqual(["a股", "ai搜索", "5g"]);
    expect(categorizeKeywords(extractKeywords("传输了5GB的数据"))).toBe("general");
    expect(extractKeywords("NASA股东大会")).not.toContain("a股");
  });

  it("preserves bilingual model aliases and existing English classification", () => {
    expect(extractKeywords("大模型部署")).toEqual(expect.arrayContaining(["大模型部署", "llm", "deploy"]));
    expect(categorizeKeywords(extractKeywords("LLM deploy"))).toBe("ai");
    expect(categorizeKeywords(extractKeywords("Open source science"))).toBe("science");
    expect(extractKeywords("免费工作流与 workflow")).toEqual(["工作流"]);
  });

  it.each([
    "PHP 8.5",
    "Java 21",
    "Swift 6",
    "Kotlin multiplatform",
    "Ruby 4",
    "C++23",
    "C#12",
    "SQL queries on MySQL",
    "MongoDB indexing",
    "Redis Streams",
    "SQLite FTS5",
    "GraphQL resolvers",
    "WebAssembly on Chrome",
    "Flutter widgets",
    "Vue.js 3",
    "SvelteKit",
    "AngularJS",
    "Tailwind CSS",
    "NGINX buffering",
    "Vite plugins",
    "Deno 2",
    "Bun 1.3",
    "A CLI for log files",
    "Cross-language SDKs",
    "Visual Studio Code",
    "Cursor IDE",
    "GitHub Copilot",
    "Terraform providers",
    "Xcode schemes",
  ])("classifies the developer stack headline %s", title => {
    expect(categorizeKeywords(extractKeywords(title))).toBe("development");
  });

  it.each([
    ["An AI Copilot for LLM evaluations", "ai"],
    ["Claude Code with a CLI", "ai"],
    ["Copilot integrated into Windows", "technology"],
    ["The mouse cursor disappears on macOS", "technology"],
    ["A blinking mouse cursor", "general"],
    ["Java island volcano reopens", "general"],
    ["Taylor Swift in concert", "general"],
    ["SWIFT payments", "general"],
    ["A cinnamon bun", "general"],
    ["A copilot in the aircraft cockpit", "general"],
  ])("respects the surrounding topic in %s", (title, category) => {
    expect(categorizeKeywords(extractKeywords(title))).toBe(category);
  });

  it("uses the Product Hunt tagline to identify ServNook's stack and count it as developer technology", () => {
    const post = {
      ...item("servnook", "producthunt", "ServNook"),
      description: "XAMPP stopped at PHP 8.2. ServNook runs PHP 8.5 on Windows",
    };
    const topic = summarizeTopic(post.id, [post], now);
    expect(topic).toMatchObject({ category: "development", keywords: ["servnook", "xampp", "php", "windows"] });
    expect(buildReports([topic], now).heatmapData[0]?.category).toBe("development");
  });

  it("keeps clear headline evidence ahead of tagline terms and ignores incidental prose on other platforms", () => {
    const hardware = {
      ...item("hardware", "producthunt", "Raspberry Pi camera"),
      description: "PHP SDK, Nginx, and Redis supported",
    };
    expect(summarizeTopic(hardware.id, [hardware], now).category).toBe("technology");
    const article = { ...hardware, source: "hackernews" as const, title: "An unrelated headline" };
    expect(summarizeTopic(article.id, [article], now).category).toBe("general");
  });

  it.each(["Available on Windows", "Powered by AI"])("avoids inferring an unrelated domain from the tagline %s", description => {
    const post = { ...item("reader", "producthunt", "QuietReader"), description };
    expect(summarizeTopic(post.id, [post], now).category).toBe("general");
  });

  it("prefers the headline's domain to a broad forum tag when category scores tie", () => {
    const post = { ...item("tf-card", "v2ex", "为何新出的手机完全不支持 tf 卡了？"), tags: ["程序员"] };
    const topic = summarizeTopic(post.id, [post], now);
    expect(topic.category).toBe("technology");
    expect(buildReports([topic], now).heatmapData[0]).toMatchObject({ category: topic.category, cnHeat: 100 });
  });

  it("compares category attention across regions without giving reposts a second share of heat", () => {
    const repost = item("repost", "v2ex", second.title);
    const clusters = [{ ...shared, relatedItems: [second, repost] }, other];
    const { heatmapData } = buildReports(clusters, now);
    expect(heatmapData).toContainEqual({
      category: "development", overseasHeat: 33.3, cnHeat: 100, tempDiff: -66.7, overseasItemCount: 1, cnItemCount: 2,
    });
    expect(heatmapData).toContainEqual({
      category: "business", overseasHeat: 66.7, cnHeat: 0, tempDiff: 66.7, overseasItemCount: 1, cnItemCount: 0,
    });
  });

  it("leaves an unobserved region and its temperature difference unknown", () => {
    const overseas = buildReports([other], now).heatmapData;
    expect(overseas).toEqual([{
      category: "business", overseasHeat: 100, cnHeat: null, tempDiff: null, overseasItemCount: 1, cnItemCount: 0,
    }]);
    const domestic = buildReports([cluster("domestic", second)], now).heatmapData;
    expect(domestic[0]).toMatchObject({ overseasHeat: null, cnHeat: 100, tempDiff: null });
  });

  it("counts distinct headlines per term and averages velocity over their occurrences", () => {
    const third = cluster("postgres-tools", item("postgres-tools", "reddit", "PostgreSQL monitoring"), { velocityScore: 42 });
    const { surgingKeywords } = buildReports([shared, third, other], now);
    expect(surgingKeywords).toEqual([expect.objectContaining({
      term: expect.stringMatching(/postgres/i), frequency: 3, averageVelocity: 62, category: "development",
      sourceIds: ["hackernews", "reddit", "v2ex"],
    })]);
  });

  it("excludes single-platform and exclusively cooling terms", () => {
    const { surgingKeywords } = buildReports([{ ...shared, trendStatus: "cooling" }, other], now);
    expect(surgingKeywords).toEqual([]);
  });

  it("excludes low-signal topics even if a useful entity would otherwise qualify", () => {
    const noisyFirst = item("noise-en", "hackernews", "Claude SQLite personal prize promotion");
    const noisySecond = item("noise-cn", "v2ex", "Claude SQLite 赠送神秘礼物");
    const noise = cluster("noise", noisyFirst, {
      lowSignal: true, velocityScore: 100, relatedItems: [noisySecond], sourceIds: ["hackernews", "v2ex"],
    });
    expect(buildKeywords([noise, shared])).toEqual(buildKeywords([shared]));
    expect(buildReports([noise], now).surgingKeywords).toEqual([]);
  });

  it("skips low-signal reposts in mixed clusters without inflating a real term's reach", () => {
    const noise = item("prize", "reddit", "转发抽奖，抽一台装有 PostgreSQL 和 Claude 的电脑");
    const clean = { ...shared, keywords: ["资料", "不知道", "adds", "claude"] };
    const mixed: TopicCluster = { ...clean, relatedItems: [second, noise], sourceIds: ["hackernews", "v2ex", "reddit"] };
    expect(buildKeywords([mixed])).toEqual(buildKeywords([shared]));
    expect(buildKeywords([{ ...mixed, sourceIds: ["hackernews", "reddit"], relatedItems: [noise] }])).toEqual([]);
  });

  it.each([
    "不知道 资料 抽奖 震惊 如何 为什么 怎么 什么 真的 大家 今天 最新 发布 宣布 回应 曝光",
    "adds using new best today makes first update updates report says announced reportS",
    "震惊：大家真的不知道抽奖资料包！",
  ])("omits low-information headline terms in %s", headline => {
    expect(extractKeywords(headline)).toEqual([]);
    expect(isKeywordNoise(headline)).toBe(true);
  });

  it("keeps topic entities beside common headline verbs and noise fragments", () => {
    const tech = "Claude adds new SQLite Rust PostgreSQL Kubernetes updates";
    expect(extractKeywords(tech)).toEqual(["claude", "sqlite", "rust", "postgres", "kubernetes"]);
    expect(extractKeywords("固态电池发布新资料包，大家不知道")).toContain("固态电池");
    expect(isKeywordNoise("固态电池")).toBe(false);
  });

  it("reports failover without boilerplate from the live HN and Lobsters reposts", () => {
    const hn = item("failover-hn", "hackernews", "If you want failover to work well, use it often");
    const lobsters = item("failover-lobsters", "lobsters", "If you want failover to work, use it often");
    expect(buildKeywords([cluster("failover", hn, { relatedItems: [lobsters] })]).map(word => word.term)).toEqual(["failover"]);
  });

  it("keeps generic categories for classification without recommending them as keywords", () => {
    const headline = "Claude AI code ML coding programming review";
    const hn = item("claude-hn", "hackernews", headline);
    const dev = item("claude-dev", "devto", `Built on DEV: ${headline} — a tiny preview`);
    expect(buildKeywords([cluster("claude", hn, { relatedItems: [dev] })]).map(word => word.term)).toEqual(["claude"]);
    expect(categorizeKeywords(extractKeywords("AI"))).toBe("ai");
    expect(categorizeKeywords(extractKeywords("programming"))).toBe("development");
  });

  it("does not turn unrelated small projects into a shared recommendation", () => {
    const airport = item("sfo", "hackernews", "Show HN: I made a tiny live replica of SFO");
    const bakery = item("bakery", "devto", "Baked by Data: How a Tiny Bakery Predicts Tomorrow with AWS");
    const words = buildKeywords([cluster("airport", airport), cluster("bakery", bakery)]);
    expect(words).toEqual([]);
  });

  it("keeps the hard-drive topic while removing generic difficulty descriptors", () => {
    const title = "Hard Drive pricing has gotten bad";
    expect(extractKeywords(title)).toContain("硬盘");
    expect(extractKeywords(title)).not.toContain("hard");
    expect(categorizeKeywords(extractKeywords(title))).toBe("technology");
    expect(isKeywordNoise("hard formally finally nearly 你的")).toBe(true);
  });

  it("filters English and Chinese filler and preserves Chinese compounds and bilingual aliases", () => {
    expect(extractKeywords("think down make need just good best real work time year using based thing people want")).toEqual([]);
    expect(extractKeywords("觉得 最近 真的 需要 这些 方法")).toEqual([]);
    expect(extractKeywords("小红书上的具身智能机器人和固态电池")).toEqual(["小红书", "具身智能", "机器人", "固态电池"]);
    expect(extractKeywords("Huawei HarmonyOS on WeChat, 华为鸿蒙微信")).toEqual(["华为", "鸿蒙", "微信"]);
  });

  it.each([
    "Ｆｕｎ app APPS web site sites world life cool nice fast smart modern instant quick live via",
    "try trying tried run runs running open opens play playing check create created write writing share shared",
    "save saved fix fixed add added demo beta pro mini plus super stuff thanks please etc",
    "全新 免费 最新 简单 快速 轻松 支持 提供 实现 提升 带来 打造 帮助 适合 功能 内容 应用 网站 软件 系统 实用 更多 好玩",
  ])("filters promotional headline boilerplate from %s", headline => {
    expect(extractKeywords(headline)).toEqual([]);
  });

  it("keeps product names, category terms and compounds alongside filtered headline words", () => {
    expect(extractKeywords("A fun app for Claude, Codex & MCP · smart APIs from Apple"))
      .toEqual(["claude", "codex", "mcp", "api", "apple"]);
    expect(extractKeywords("全新系统支持微信、鸿蒙和编程语言"))
      .toEqual(["微信", "鸿蒙", "编程语言"]);
    expect(extractKeywords("Open an Open-Source app via OpenRouter and OpenAI"))
      .toEqual(["opensource", "openrouter", "openai"]);
  });

  it.each(["用户", "运营", "获客", "用户增长"])("keeps %s as an audience signal for a cold start", term => {
    const keywords = extractKeywords(`冷启动 ${term}`);
    expect(keywords).toEqual(["冷启动", term]);
    expect(categorizeKeywords(keywords)).toBe("business");
    expect(categorizeKeywords(extractKeywords("服务器 冷启动"))).toBe("development");
  });

  it("fills the surging list from substantive cross-platform terms even when both headlines repeat a promotion", () => {
    const first = item("launch", "producthunt", "Fun apps: the cool new Codex beta");
    const second = item("review", "v2ex", "免费的 Codex app 全新上线 fun");
    expect(buildKeywords([cluster("launches", first, { relatedItems: [second] })]).map(word => word.term))
      .toEqual(["codex"]);
  });

  it.each([
    "做了 看不到 回应 事件 官方 网友 公司 宣布 正式 开始 成为 出现 发生 表示 曝光",
    "到底 究竟 背后 原因 真相 影响 变化 趋势 建议 总结 盘点 评测",
    "近日 刚刚 突然 终于 正在 未来 第一 第二",
  ])("drops newsroom and trending-list boilerplate from %s", headline => {
    expect(extractKeywords(headline)).toEqual([]);
  });

  it("preserves the subject adjacent to generic company names, actions and chart wording", () => {
    expect(extractKeywords("看不到华为芯片，苹果公司宣布正式开始评测固态电池"))
      .toEqual(["华为", "芯片", "apple", "固态电池"]);
    expect(extractKeywords("程序员做了一个微信小程序")).toEqual(["程序员", "微信", "小程序"]);
    const audience = extractKeywords("公司开始冷启动，网友建议关注用户增长");
    expect(audience).toContain("冷启动");
    expect(audience).toContain("用户增长");
    expect(categorizeKeywords(audience)).toBe("business");
  });

  it("ranks a shared topic without promoting the question framing from Chinese charts", () => {
    const first = item("reviews", "zhihu", "如何看待公司回应？网友做了鸿蒙评测，看不到影响");
    const second = item("chart", "douyin", "公司正式回应：网友做了鸿蒙评测，看不到原因");
    expect(buildKeywords([cluster("reviews", first), cluster("chart", second)]))
      .toEqual([expect.objectContaining({ term: "鸿蒙", frequency: 2, sourceIds: ["douyin", "zhihu"] })]);
  });

  it("separates explicit Go language mentions from the verb in an unrelated headline", () => {
    expect(extractKeywords("Age Gating Rules Go into Effect")).not.toContain("go");
    expect(extractKeywords("A Programming Language in Bhojpuri from Scratch Using Go")).toContain("golang");
    expect(extractKeywords("Go compiler")).toContain("golang");
  });

  it("counts a term once per article across title, trusted tags and lead, and makes every counted article filterable", () => {
    const first = { ...item("chat", "v2ex", "微信最近怎么样"), tags: ["微信", "问与答"] };
    const second = { ...item("sdk", "devto", "Transport bridges"), tags: ["wechat", "beginners"], description: "WeChat SDK for bots" };
    const third = { ...item("keyboard", "producthunt", "Keyboard Kit"), description: "A shortcut manager for WeChat" };
    const fourth = { ...item("travel", "hackernews", "A walking tour"), description: "An unrelated city guide" };
    const clusters = [first, second, third, fourth].map(article => ({
      ...summarizeTopic(article.id, [article], now), trendStatus: "rising" as const,
    }));
    expect(buildKeywords(clusters)).toEqual([expect.objectContaining({
      term: "微信", frequency: 3, sourceIds: ["devto", "producthunt", "v2ex"],
    })]);
    expect(clusters.filter(topic => topic.keywords.includes("微信")).map(topic => topic.id))
      .toEqual(["chat", "sdk", "keyboard"]);
  });

  it("caps a well-supported set at fourteen and never pads sparse feeds", () => {
    const title = "python rust docker nextjs nodejs postgres redis sqlite git github linux aws azure figma chatgpt claude";
    const a = item("languages", "devto", title);
    const b = item("packages", "hackernews", title);
    const words = buildKeywords([cluster("list", a, { relatedItems: [b] })]);
    expect(words).toHaveLength(14);
    expect(words.every(word => word.frequency === 2 && word.sourceIds.length === 2)).toBe(true);
    expect(buildKeywords([cluster("list", a)])).toEqual([]);
    const unmuted = buildKeywords([cluster("list", a, { relatedItems: [b] })], term => term !== words[0].term);
    expect(unmuted).toHaveLength(14);
    expect(unmuted.some(word => word.term === words[0].term)).toBe(false);
  });
});

describe("daily digest", () => {
  const categories: GapType[] = ["tutorial", "alternative", "pain_point", "deep_dive"];
  const gaps = categories.map((gapType, index) => cluster(gapType, item(gapType, "devto", `[topic] ${gapType}`), {
    gapType, gapScore: 90 - index, velocityScore: 70 + index, gapReason: `分析 ${gapType} 的用户需求`,
  }));

  it("dates in Shanghai, ranks velocity and exports one linked Markdown section per gap class", () => {
    const { dailyDigest } = buildReports([...gaps, { ...shared, gapType: "tutorial", gapScore: 20 }], now);
    expect(dailyDigest.date).toBe("2026-11-28");
    expect(dailyDigest.topTrend?.id).toBe("deep_dive");
    expect(dailyDigest.markdown.split("\n")[2]).toBe("日报概览 · 收录缺口 4 条 · 黄金选题 4 个 · 涉及平台 1 个");
    for (const gapType of categories) {
      expect(dailyDigest.topGaps[gapType].map(topic => topic.id)).toEqual([gapType]);
      expect(dailyDigest.markdown).toContain(`<https://example.org/${gapType}>`);
    }
    for (const section of ["今日头号趋势", "求教程", "求平替对比", "痛点吐槽", "深度科普"]) {
      expect(dailyDigest.markdown).toContain(`## ${section}`);
    }
    expect(dailyDigest.markdown).toContain("\\[topic\\]");
    expect(dailyDigest.markdown).toContain("分析 tutorial 的用户需求");
  });

  it("exports empty days and renders unsafe source URLs as plain titles", () => {
    const { dailyDigest, heatmapData, surgingKeywords } = buildReports([], now);
    expect(dailyDigest.topTrend).toBeNull();
    expect(dailyDigest.markdown.split("\n")[2]).toBe("日报概览 · 收录缺口 0 条 · 黄金选题 0 个 · 涉及平台 0 个");
    expect(dailyDigest.markdown).toContain("当日尚未观测到可用话题");
    expect(heatmapData).toEqual([]);
    expect(surgingKeywords).toEqual([]);
    const invalid = { ...shared, primaryItem: { ...first, url: "javascript:alert(1)" } };
    expect(buildReports([invalid], now).dailyDigest.markdown).not.toContain("javascript:");
  });

  it("archives same-day peaks and distinct top gaps, with Markdown matching the merged result", () => {
    const earlier = buildReports(gaps, now).dailyDigest;
    const observations: TopicCluster[] = [
      { ...gaps[0], gapScore: 80 },
      { ...shared, gapType: "tutorial", gapScore: 91, velocityScore: 98, gapReason: "数据库查询教程" },
    ];
    const later = buildReports(observations, now + 900_000).dailyDigest;
    const merged = mergeDailyDigests(earlier, later, observations);
    expect(merged.topTrend?.id).toBe("databases");
    expect(merged.topGaps.tutorial.map(topic => [topic.id, topic.gapScore])).toEqual([["databases", 91], ["tutorial", 90]]);
    expect(merged.topGaps.deep_dive).toEqual(earlier.topGaps.deep_dive);
    expect(merged.markdown).toContain("数据库查询教程");
    expect(mergeDailyDigests(merged, later, observations)).toEqual(merged);
    expect(mergeDailyDigests(merged, { ...later, date: "2026-11-29" }, observations).topGaps.deep_dive).toEqual([]);
  });

  it("updates category and eligibility when reobserved in the same scoring version", () => {
    const previous = buildReports(gaps, now).dailyDigest;
    const observations: TopicCluster[] = [
      { ...gaps[0], gapType: "pain_point", gapReason: "更新价格痛点" },
      { ...gaps[1], gapScore: 10 },
    ];
    const current = buildReports(observations, now + 900_000).dailyDigest;
    const merged = mergeDailyDigests(previous, current, observations);
    expect(merged.topGaps.tutorial).toEqual([]);
    expect(merged.topGaps.alternative).toEqual([]);
    expect(merged.topGaps.pain_point[0].gapReason).toBe("更新价格痛点");
    expect(merged.topGaps.deep_dive).toEqual(previous.topGaps.deep_dive);
  });

  it("replaces an observed peak from the scoring model prior to RSS calibration", () => {
    const old = buildReports([gaps[0]], now).dailyDigest;
    old.topTrend!.snapshot!.scoringVersion = 3;
    old.topGaps.tutorial[0].snapshot!.scoringVersion = 3;
    const revised = { ...gaps[0], gapScore: 66, velocityScore: 46 };
    const current = buildReports([revised], now + 900_000).dailyDigest;
    const merged = mergeDailyDigests(old, current, [revised]);
    expect(merged.topTrend).toEqual(current.topTrend);
    expect(merged.topGaps.tutorial).toEqual(current.topGaps.tutorial);
  });

  it("moves an archived matchup with an independent tutorial signal to its proper group", () => {
    const game = item("port", "v2ex", "《死神 vs 火影》移植教程");
    const old = buildReports([cluster("port", game, { gapType: "alternative", gapScore: 72, gapReason: "旧的选型理由" }),
      gaps[1]], now).dailyDigest;
    const port = old.topGaps.alternative.find(pick => pick.id === "port")!;
    port.snapshot!.scoringVersion = 5;
    const corrected = restoreDigest(old);
    expect(corrected.topGaps.alternative.map(pick => pick.id)).toEqual([gaps[1].id]);
    expect(corrected.topGaps.tutorial[0]).toMatchObject({ id: "port", velocityScore: port.velocityScore,
      snapshot: { topic: { gapType: "tutorial" } } });
    expect(corrected.markdown).not.toContain("旧的选型理由");
    expect(restoreDigest(corrected)).toEqual(corrected);
  });

  it("retains an unaffected round-39 peak when the same topic cools after the versus correction", () => {
    const peak = gaps[0];
    const earlier = buildReports([peak], now).dailyDigest;
    earlier.topTrend!.snapshot!.scoringVersion = 5;
    earlier.topGaps.tutorial[0].snapshot!.scoringVersion = 5;
    const later = { ...peak, velocityScore: peak.velocityScore - 10, gapScore: peak.gapScore - 5 };
    const report = mergeDailyDigests(restoreDigest(earlier), buildReports([later], now + 900_000).dailyDigest, [later]);
    expect(report.topTrend?.velocityScore).toBe(peak.velocityScore);
    expect(report.topGaps.tutorial[0].gapScore).toBe(peak.gapScore);
  });

  it("refreshes an observed editorial pitch from the previous Chinese discussion rules even if its category stays the same", () => {
    const old = buildReports([{ ...gaps[0], gapType: "deep_dive", gapScore: 92, gapReason: "旧版原理拆解" }], now).dailyDigest;
    old.topGaps.deep_dive[0].snapshot!.scoringVersion = 4;
    const revised = { ...gaps[0], gapType: "deep_dive" as const, gapScore: 80, gapReason: "回查原始材料，解释判断依据。" };
    const current = buildReports([revised], now + 900_000).dailyDigest;
    const merged = mergeDailyDigests(old, current, [revised]);
    expect(merged.topGaps.deep_dive).toEqual(current.topGaps.deep_dive);
    expect(merged.markdown).not.toContain("旧版原理拆解");
  });
});
