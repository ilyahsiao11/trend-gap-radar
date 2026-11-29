import { describe, expect, it } from "vitest";
import type { LowSignalReason, SourceItem } from "../types";
import { classifyLowSignalItem, getLowSignalReason, isLowSignalItem, isLowSignalTopic, lowSignalReasonLabels, restoreTopicQuality } from "./quality";
import { summarizeTopic } from "./summary";

const now = Date.parse("2026-11-30T00:00:00Z");

function post(title: string, description = "", tags: string[] = []): SourceItem {
  return { id: "post", source: "v2ex", region: "cn", title, description, tags,
    url: "https://example.org/post", publishedAt: null, points: 0, comments: 0 };
}

describe("low-signal content", () => {
  it.each([
    ["狗仔蹲守拍到新恋情，热搜爆", "gossip"],
    ["Celebrity gossip: a new dating rumor", "gossip"],
    ["震惊！粉丝互撕后，某偶像官宣分手", "gossip"],
    ["震惊！转发抽奖，抽一台 iPhone 17", "giveaway"],
    ["限时福利，三连＋关注领取抽奖资格", "giveaway"],
    ["Retweet to enter our holiday giveaway", "giveaway"],
    ["震惊！这是今年最离谱的一件事", "clickbait"],
    ["不转不是自己人，速转！", "clickbait"],
    ["９９％的人都不知道这个秘密", "clickbait"],
    ["结局看哭了，看到最后一定会转给别人", "clickbait"],
    ["一夜暴富的秘诀终于有人说出来了", "clickbait"],
    ["震惊！用 AI 一夜暴富", "clickbait"],
    ["One weird trick to get rich overnight with AI", "clickbait"],
    ["You won't believe what happened next", "clickbait"],
    ["You won’t believe what happened next", "clickbait"],
    ["Doctors hate this one weird trick", "clickbait"],
    ["One weird trick to change your life overnight", "clickbait"],
    ["领券立减 50 元，今天下单更划算", "promo"],
    ["震惊！扫码进群领资料，名额有限", "promo"],
    ["扫码加群，立即领取独家资料包", "promo"],
    ["薅羊毛攻略！闭眼入", "promo"],
    ["限时免费领最新版资料包", "promo"],
    ["Use this promo code for 70% off", "promo"],
    ["Exclusive affiliate deal for this weekend", "promo"],
    ["今天又摸鱼了，水一贴", "fluff"],
    ["求安慰，随便说两句", "fluff"],
    ["Just chatting: what's everybody up to?", "fluff"],
    ["Daily check-in #25", "fluff"],
  ] satisfies [string, LowSignalReason][])("explains %s as %s", (title, reason) => {
    expect(classifyLowSignalItem(post(title))).toBe(reason);
  });

  it("uses the compact reason labels consistently", () => {
    expect(lowSignalReasonLabels).toEqual({ gossip: "娱乐八卦", giveaway: "抽奖营销", clickbait: "标题党", promo: "广告引流", fluff: "灌水闲聊" });
  });

  it.each([
    "狗仔蹲守拍到新恋情，迅速热搜爆",
    "网红互撕又来了，粉丝掐架",
    "官宣结婚！今天红毯生图全放出",
    "如何评价这对明星的恋情？",
    "综艺今晚剧透：粉丝都在吵该选谁",
    "转发抽奖，抽一台 iPhone 17",
    "三连＋关注，抽一台显卡送给你",
    "今天又摸鱼了，水一贴",
    "每日打卡，第 27 天",
    "求安慰，随便说两句",
    "【广告】内部优惠，扫码下单",
    "Retweet to enter our holiday giveaway",
    "Celebrity gossip: a new dating rumor",
  ])("identifies clear gossip, filler, giveaways and advertising in %s", title => {
    expect(isLowSignalItem(post(title))).toBe(true);
  });

  it("uses summary and tag evidence without treating any entertainment tag as sufficient on its own", () => {
    expect(classifyLowSignalItem(post("进来看看！", "转发抽奖，送出新品两份"))).toBe("giveaway");
    expect(classifyLowSignalItem(post("震惊！", "进群领资料，内部优惠"))).toBe("promo");
    expect(classifyLowSignalItem(post("无滤镜生图来了", "", ["娱乐八卦"]))).toBe("gossip");
    expect(isLowSignalItem(post("一角灯光照亮舞台", "", ["综艺"]))).toBe(false);
    expect(isLowSignalItem(post("淡水粉丝怎么做才入味？"))).toBe(false);
  });

  it("discriminates between a prize description and a separate technical contribution", () => {
    expect(isLowSignalItem(post("转发抽奖！抽一台 iPhone 17", "本次抽奖奖品是刚发布的 iPhone 17。"))).toBe(true);
    expect(isLowSignalItem(post("转发抽奖！抽一台显卡"))).toBe(true);
    expect(isLowSignalItem(post("Rust 异步运行时发布，转发抽奖",
      "这个开源项目实现无锁任务队列、支持 tokio 调度。"))).toBe(false);
    expect(isLowSignalItem(post("来看一眼！", "Python 3.15 已发布；转发抽奖见置顶。"))).toBe(false);
  });

  it.each([
    ["AI 生图实测：同一个提示词为什么生成两种结果？", ""],
    ["每日打卡：Rust 编译器生命周期与借用检查", ""],
    ["纯灌水？开源项目如何设计第一条有效贡献路线", ""],
    ["红毯用的激光测距传感器，为什么需要双通道？", ""],
    ["红毯赞助商财报：营收与利率变化如何影响预算", ""],
    ["粉丝互撕背后的行业研究：广告主如何估算投放回报", ""],
    ["综艺剧透能影响收视？一项可复现的统计分析", ""],
    ["某综艺嘉宾采访", "这段采访研究了微塑料样本的测量过程。转发抽奖见置顶。"],
    ["红毯现场踩踏，消防疏散通道被占用", ""],
    ["开源维护那些事", "求点赞！链接在简介。"],
    ["转发抽奖诈骗如何识别？", "附警方反诈警报及常见话术。"],
    ["数据分析：转发抽奖为何会拉高流量？", ""],
    ["求点赞也能上推荐？拆解平台排序算法", ""],
    ["转发抽奖的 Rust 实现和可审核的选人流程", ""],
    ["红毯期间讨论核聚变技术的突破", ""],
    ["来看看这场热搜爆了", "论文研究对综艺播放数据做了对照实验。"],
    ["Use my promo code? A security analysis of referral scams", ""],
    ["震惊！Rust 异步内存泄漏排查实录", ""],
    ["看哭了，几次尝试后终于排查清楚 TypeScript 内存分配问题", ""],
    ["AI 提示词工程免费教程", ""],
    ["AI 提示词工程免费教程，扫码进群领资料", ""],
    ["【推广】扫码进群领资料", "GitHub 仓库已开源，附 Rust 调度器的回归测试与源码。"],
    ["下一代 GPU 如何降低推理延迟", "限时免费领会员，详情见页尾。"],
    ["进来看看！", "Rust 异步内存泄漏排查教程。扫码进群领资料。"],
    ["你不会相信？99%的人都不知道这个开源协议的许可证陷阱", ""],
    ["You won't believe this memory benchmark on Linux", ""],
    ["AMD 新显卡的散热设计为什么改变了？", "底部有 affiliate deals。"],
    ["一夜暴富只是假象： A 股期权的尾部风险", ""],
    ["Promo code 返现套利的财报影响与合规成本", ""],
    ["看哭了！南方洪涝后的应急响应与避险建议", ""],
    ["震惊！某地校园安全通报，原有疏散路线被封锁", ""],
    ["99%的人都不知道，新一轮药品召回覆盖哪些批号", ""],
    ["震惊！如何解读刚公布的校车安全条例", ""],
    ["看哭了！住房公积金政策调整后的实际受益人群", ""],
    ["不转不是好公民？独立调查核实这份灾情通报", ""],
    ["Doctors hate this headline: what the controlled trial actually shows", ""],
    ["One weird trick? Why consumer protection law changed", ""],
    ["研究团队称这项结果让自己震惊", ""],
    ["这张免费公开课可以旁听吗？", ""],
  ])("keeps specialist and substantive discussions even with a noise cue: %s", (title, description) => {
    expect(classifyLowSignalItem(post(title, description))).toBeUndefined();
  });

  it.each([
    ["限时免费领 Python 学习资料！扫码进群", "promo"],
    ["限时免费领 Rust 基准测试资料，扫码进群", "promo"],
    ["领券立减，扫码进群领取 Rust 资料", "promo"],
    ["扫码进群领资料！AI 提示词工程教程包", "promo"],
    ["Affiliate deal for a new Android phone", "promo"],
    ["转发抽奖！抽一台显卡，欢迎到直播间", "giveaway"],
  ] satisfies [string, LowSignalReason][])("does not exempt a prize or lead with product keywords: %s", (title, reason) => {
    expect(classifyLowSignalItem(post(title))).toBe(reason);
  });

  it.each([
    ["🐾 DEV Pet Corner #8: Show Us Your Pets!", "TL;DR DEV Pet Corner is back for another Sunday!", ["watercooler", "pets"], "fluff"],
    ["王子异现身蔡徐坤香港演唱会", "", [], "gossip"],
    ["半个娱乐圈歌手在看蔡徐坤演唱会", "", [], "gossip"],
    ["网传游泳运动员徐嘉余已经和王冰冰结婚两年，中国游泳协会称运动员个人生活应当得到尊重，对此你怎么看？", "", [], "gossip"],
    ["deepseek翻唱《One Last Kiss》感谢大肥鱼来到我的世界【AI MV大赛】", "翻唱辅助软件：谱乐ai", ["MAD·AMV"], "fluff"],
    ["「第一人称」真实的《狮驼岭》有多恐怖？【AI全民制作人】", "", ["影视剪辑"], "fluff"],
    ["“每天一遍，防止抑郁率达99.999%！！！”", "", ["影视剪辑"], "clickbait"],
    ["做了一个 ChatGPT Plus 代充长期追踪对比表，对比 6 家公开价格、凭证要求和售后", "我们自己是做代充的，完整对比表在官网。", ["推广"], "promo"],
  ] satisfies [string, string, string[], LowSignalReason][])("classifies a noise sample from the sixteen-source crawl: %s", (title, description, tags, reason) => {
    expect(classifyLowSignalItem(post(title, description, tags))).toBe(reason);
  });

  it.each([
    ["🍲 Welcome to the OSS Potluck Party! 🎉", "Hoi hoi! It's event week at Necoz, so we're taking a little break from our usual weekly news.", ["opensource", "watercooler"]],
    ["Back to Programming: One Year, Three Continents, and a Little Rust", "", ["rust", "programming", "watercooler"]],
    ["没有AI，我根本不知道同事有多苦", "", []],
    ["大众汽车与工会薪资谈判仅持续2小时就宣告失败的根本原因是什么？", "", []],
    ["国常会明确稳市“子弹不限量”", "", []],
    ["投资千万元饮水工程没通水", "", []],
    ["国内影视行业持续面临「影视寒冬」，主要原因是什么？", "", []],
    ["曝光无良 ChatGPT 代充平台，付费两天掉了会员，随后账号被封。", "平台客服拒绝退款。", ["问与答"]],
    ["演唱会艺人现身香港演唱会，现场发现消防疏散通道被占用", "", []],
    ["DeepSeek翻唱《One Last Kiss》【AI MV大赛】：可复现的声学基准测试", "", ["MAD·AMV"]],
    ["【AI全民制作人】声学模型的准确度：通过对照实验验证不同采样率", "", ["影视剪辑"]],
    ["ChatGPT Plus 代充收费比较", "独立整理公开价格，本文没有推广链接。", ["问与答"]],
  ] satisfies [string, string, string[]][])("keeps substantive crawl samples and protects their lookalikes: %s", (title, description, tags) => {
    expect(classifyLowSignalItem(post(title, description, tags))).toBeUndefined();
  });

  it("keeps a cluster with a substantive source when another source only relays gossip", () => {
    const primary = post("某明星离婚迅速登上热搜");
    const evidence = { ...post("离婚案法律分析：夫妻共同财产怎样举证？"), source: "hackernews" as const };
    const noise = { primaryItem: primary, relatedItems: [post("限时免费领同款资料")] };
    expect(isLowSignalTopic(noise)).toBe(true);
    expect(getLowSignalReason(noise)).toBe("gossip");
    expect(isLowSignalTopic({ primaryItem: primary, relatedItems: [evidence] })).toBe(false);
    expect(summarizeTopic("post", [primary, evidence], now).lowSignal).toBeUndefined();
  });

  it("marks new low-signal clusters and restores the marker on older snapshots", () => {
    const topic = summarizeTopic("post", [post("福利抽奖，三连+关注")], now);
    expect(topic.lowSignal).toBe(true);
    expect(topic.lowSignalReason).toBe("giveaway");
    const { lowSignalReason: _, ...legacy } = topic;
    const { lowSignal: __, ...unclassified } = legacy;
    expect(restoreTopicQuality(legacy)).toEqual(topic);
    expect(restoreTopicQuality(unclassified)).toEqual(topic);
    expect(getLowSignalReason(legacy)).toBe("giveaway");
    expect(restoreTopicQuality(topic)).toBe(topic);
    const repaired = restoreTopicQuality({ ...topic, primaryItem: post("每日打卡：学习 Python 性能实测") });
    expect(repaired.lowSignal).toBeUndefined();
    expect(repaired.lowSignalReason).toBeUndefined();
  });
});
