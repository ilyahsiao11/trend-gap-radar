import { describe, expect, it } from "vitest";
import type { SourceItem } from "../types";
import { isLowSignalItem, isLowSignalTopic, restoreTopicQuality } from "./quality";
import { summarizeTopic } from "./summary";

const now = Date.parse("2026-11-30T00:00:00Z");

function post(title: string, description = "", tags: string[] = []): SourceItem {
  return { id: "post", source: "v2ex", region: "cn", title, description, tags,
    url: "https://example.org/post", publishedAt: null, points: 0, comments: 0 };
}

describe("low-signal content", () => {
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
    expect(isLowSignalItem(post("进来看看！", "转发抽奖，送出新品两份"))).toBe(true);
    expect(isLowSignalItem(post("无滤镜生图来了", "", ["娱乐八卦"]))).toBe(true);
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
  ])("keeps specialist and substantive discussions even with a noise cue: %s", (title, description) => {
    expect(isLowSignalItem(post(title, description))).toBe(false);
  });

  it("keeps a cluster with a substantive source when another source only relays gossip", () => {
    const primary = post("某明星离婚迅速登上热搜");
    const evidence = { ...post("离婚案法律分析：夫妻共同财产怎样举证？"), source: "hackernews" as const };
    expect(isLowSignalTopic({ primaryItem: primary, relatedItems: [post("粉丝掐架上热搜")] })).toBe(true);
    expect(isLowSignalTopic({ primaryItem: primary, relatedItems: [evidence] })).toBe(false);
    expect(summarizeTopic("post", [primary, evidence], now).lowSignal).toBeUndefined();
  });

  it("marks new low-signal clusters and restores the marker on older snapshots", () => {
    const topic = summarizeTopic("post", [post("福利抽奖，三连+关注")], now);
    expect(topic.lowSignal).toBe(true);
    const { lowSignal: _, ...legacy } = topic;
    expect(restoreTopicQuality(legacy)).toEqual(topic);
    expect(restoreTopicQuality(topic)).toBe(topic);
    const repaired = restoreTopicQuality({ ...topic, primaryItem: post("每日打卡：学习 Python 性能实测") });
    expect(repaired.lowSignal).toBeUndefined();
  });
});
