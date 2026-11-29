import { describe, expect, it } from "vitest";
import { conflictingTitleActions, conflictingTitleModels, normalizeTitle, prepareTitle, titleSimilarity } from "./title-match";

function similarity(a: string, b: string, sameSource = false) {
  return titleSimilarity(prepareTitle(a), prepareTitle(b), sameSource);
}

describe("title comparison keys", () => {
  it.each(["Show HN:", "Ask HN：", "Launch HN:", "Tell HN：", "Ｓｈｏｗ　ＨＮ："])("removes the HN wrapper %s", wrapper => {
    const title = `${wrapper} ‘A brand-new tool for PostgreSQL!’`;
    expect(normalizeTitle(title)).toBe("a brand new tool for postgresql");
    expect(prepareTitle(title).removedPrefix).toBe(true);
  });

  it.each(["[快讯]", "【快讯】", "【独家】", "【实测】", "突发：", "重磅：", "最新：", "官方：", "如何评价", "如何看待：", "怎么看待"])(
    "removes the Chinese wrapper %s", wrapper => {
      expect(normalizeTitle(`${wrapper}「星河数据库发布新版备份工具」！？`)).toBe("星河数据库发布新版备份工具");
      expect(prepareTitle(`${wrapper} 星河数据库发布新版备份工具`).removedPrefix).toBe(true);
    },
  );

  it("collapses nested wrappers, punctuation and inconsistent CJK spacing without rewriting the source string", () => {
    const raw = "【实测】 快讯：如何评价『苹果　ｉＰｈｏｎｅ１７　备份 工具』？！";
    expect(normalizeTitle(raw)).toBe("苹果 iphone 17 备份工具");
    expect(normalizeTitle(raw)).toBe(normalizeTitle("苹果 iPhone 17 备份工具!"));
    expect(raw).toBe("【实测】 快讯：如何评价『苹果　ｉＰｈｏｎｅ１７　备份 工具』？！");
    expect(prepareTitle("官方发布最新进展").removedPrefix).toBe(false);
    expect(normalizeTitle("官方发布最新进展")).toBe("官方发布最新进展");
  });

  it("retains technical punctuation in languages and decimals that could change the meaning", () => {
    expect(normalizeTitle("C++ 与 C＃ 的 ３.５ 版本性能对比")).toBe("c++ 与 c# 的 3.5 版本性能对比");
    expect(normalizeTitle("GPT‑4.1 支持长上下文")).toBe(normalizeTitle("ＧＰＴ－４.１支持长上下文"));
  });
});

describe("headline similarity", () => {
  const cn = "星河数据库发布增量备份工具，支持跨区域自动校验";
  const en = "WaveForge releases incremental backups for large PostgreSQL clusters";

  it.each([
    ["【快讯】星河数据库增量备份工具发布，支持跨区域自动校验", cn],
    ["最新：星河数据库发布增量备份工具 适配跨区域自动校验！", cn],
    ["如何看待星河数据库发布增量备份工具，支持跨区域自动校验？", cn],
    ["Show HN: WaveForge releases incremental backups for large PostgreSQL clusters!", en],
    ["WaveForge releases incremental backups for large PostgreSQL clusters, with restore verification", en],
    ["WaveForge launches incremental backup for PostgreSQL clusters", en],
    ["If you want failover to work well, use it often", "If you want failover to work, use it often"],
    ["湘超半决赛湘潭绝杀娄底", "湘超半决赛湘潭2比1战胜娄底"],
  ])("matches a cross-source rewrite %s", (a, b) => {
    expect(similarity(a, b)).toBeGreaterThan(0);
    expect(similarity(a, b)).toBe(similarity(b, a));
  });

  it("uses a stricter bar for different posts from the same source", () => {
    const related = "WaveForge releases incremental backups for large PostgreSQL clusters, with scheduled restore verification";
    expect(similarity(en, related)).toBeGreaterThan(0);
    expect(similarity(en, related, true)).toBe(0);
    expect(similarity(en, "Show HN: WaveForge releases incremental backups for large PostgreSQL clusters!", true)).toBe(1);
  });

  it.each([
    [cn, "星河数据库发布集群诊断工具，支持跨区域自动索引"],
    [en, "WaveForge announces replication alerts for large PostgreSQL clusters"],
    ["【快讯】苹果发布", "如何评价苹果发布"],
    ["【官方】人工智能", "人工智能"],
    ["AI model", "Show HN: AI model"],
    ["如何看待", "快讯："],
  ])("keeps unrelated or short headlines independent: %s", (a, b) => {
    expect(similarity(a, b)).toBe(0);
  });

  it("keeps an exact three-token technical headline eligible", () => {
    expect(similarity("Show HN: MCP permission registry", "MCP permission registry", true)).toBe(1);
  });

  it.each([
    "湘超半决赛娄底2比1战胜湘潭",
    "湘超半决赛湘潭3比2击败娄底",
  ])("treats a conflicting knockout result as a different story: %s", title => {
    const actual = "湘超半决赛湘潭2比1战胜娄底";
    expect(conflictingTitleActions(prepareTitle(actual), prepareTitle(title))).toBe(true);
    expect(similarity(actual, title)).toBe(0);
  });
});

describe("headline conflicts", () => {
  it.each([
    ["OpenAI GPT-4 benchmark results released", "OpenAI GPT‑5 benchmark results released"],
    ["新版GPT4.1上线并支持长上下文检索", "新版ＧＰＴ－４.２上线并支持长上下文检索"],
    ["GPT-4o 推理速度测试结果出炉", "GPT-4 推理速度测试结果出炉"],
    ["苹果iPhone16上线并开放折扣渠道", "苹果 iPhone 17 上线并开放折扣渠道"],
    ["iPhone 17 Pro and iPhone 16 battery test", "iPhone 17 Air and iPhone 16 battery test"],
    ["iPhone 17 Pro and iPhone 17 battery test", "iPhone 17 Air and iPhone 17 battery test"],
    ["苹果M4芯片在视频转码中支持高性能模式", "苹果 M5 芯片在视频转码中支持高性能模式"],
    ["M4 performance tests on public benchmarks", "M5 performance tests on public benchmarks"],
    ["Claude 3.5 Sonnet 编码实测对比数据", "Claude 4 Sonnet 编码实测对比数据"],
    ["Claude Sonnet 4.5 公开基准测试对比", "Claude Opus 4.5 公开基准测试对比"],
    ["Same GPT-4 and GPT-5 drive these 2026 performance results", "Same GPT-4 and GPT-6 drive these 2026 performance results"],
    ["星河发布v1.5新版本更新说明", "星河发布 v1.6 新版本更新说明"],
  ])("detects a model or version mismatch despite shared words and numbers: %s", (a, b) => {
    expect(conflictingTitleModels(prepareTitle(a), prepareTitle(b))).toBe(true);
    expect(similarity(a, b)).toBe(0);
  });

  it.each([
    ["GPT-4.1-mini supports larger contexts", "GPT 4.1 mini supports larger contexts"],
    ["iPhone17 Pro Max battery guide", "iPhone 17 Battery guide"],
    ["Claude Sonnet 4.5 API performance", "Claude 4.5 Sonnet API performance"],
    ["M4 and M5 computer memory test", "M5 and M4 computer memory test"],
    ["苹果M5芯片在视频转码中支持高性能模式", "苹果芯片在视频转码中支持高性能模式"],
  ])("accepts alternate spellings and partial detail for a compatible model: %s", (a, b) => {
    expect(conflictingTitleModels(prepareTitle(a), prepareTitle(b))).toBe(false);
  });

  it.each([
    ["星河数据库上调跨区域自动备份服务定价，覆盖所有企业用户", "星河数据库下调跨区域自动备份服务定价，覆盖所有企业用户"],
    ["WaveForge raises its platform prices for existing subscribers", "WaveForge cuts its platform prices for existing subscribers"],
    ["上海地铁十一号线周末延长运营，持续至凌晨", "上海地铁十一号线周末缩短运营，持续至凌晨"],
  ])("keeps clear opposite actions independent: %s", (a, b) => {
    expect(conflictingTitleActions(prepareTitle(a), prepareTitle(b))).toBe(true);
    expect(similarity(a, b)).toBe(0);
  });

  it("does not treat a report mentioning both opposite actions as conclusive evidence of conflict", () => {
    const a = prepareTitle("星河数据库原计划上调价格，最终下调价格");
    const b = prepareTitle("星河数据库下调价格");
    expect(conflictingTitleActions(a, b)).toBe(false);
  });
});
