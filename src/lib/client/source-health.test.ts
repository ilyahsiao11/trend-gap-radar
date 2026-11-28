import { describe, expect, it } from "vitest";
import type { SourceHealth } from "../types";
import { describeHealth } from "./source-health";

const healthy: SourceHealth = { source: "v2ex", itemCount: 30, latencyMs: 818, status: "ok" };

describe("source diagnostics", () => {
  it("shows observed latency and item count and distinguishes an unchecked source", () => {
    expect(describeHealth(healthy)).toBe("正常 · 818 ms · 30 条");
    expect(describeHealth()).toContain("待检测");
  });

  it("condenses repeated channel failures and preserves successful fallback information", () => {
    const warning = "JSON: HTTP 429 (RSS fallback); JSON: HTTP 429; RSS: Request timed out";
    expect(describeHealth({ ...healthy, status: "degraded", error: warning }))
      .toBe("部分可用 · 请求被限流（429） · 请求超时 · 已使用备用 RSS · 818 ms · 30 条");
  });

  it("identifies a working PullPush mirror and distinguishes a failed mirror attempt", () => {
    const attempts = "r/SideProject JSON: HTTP 403, RSS: HTTP 429, old.reddit.com RSS: HTTP 404";
    const reddit = { ...healthy, source: "reddit" as const };
    expect(describeHealth({ ...reddit, status: "degraded", error: attempts + " (PullPush fallback)" }))
      .toBe("部分可用 · 请求被限流（429） · 信源拒绝访问 · 已使用 PullPush 镜像 · 818 ms · 30 条");
    expect(describeHealth({ ...reddit, status: "error", itemCount: 0, error: attempts + ", PullPush: HTTP 503" }))
      .not.toContain("已使用");
  });

  it("explains a timeout when the previous items were kept", () => {
    expect(describeHealth({ ...healthy, status: "degraded", error: "Request timed out；已保留上次缓存" }))
      .toBe("部分可用 · 请求超时 · 已保留上次缓存 · 818 ms · 30 条");
  });

  it("points Reddit users to the two optional OAuth settings when the anonymous request fails", () => {
    const reddit: SourceHealth = { ...healthy, source: "reddit", status: "error", itemCount: 0,
      error: "HTTP 403；可配置 REDDIT_CLIENT_ID 和 REDDIT_CLIENT_SECRET 使用 Reddit 官方 OAuth" };
    expect(describeHealth(reddit))
      .toBe("抓取失败 · 信源拒绝访问 · 可配置 REDDIT_CLIENT_ID 和 REDDIT_CLIENT_SECRET 使用 Reddit 官方 OAuth · 818 ms · 0 条");
  });

  it.each([
    ["hot.json: HTTP 403", "信源拒绝访问"], ["HTTP 500", "信源服务异常"],
    ["fetch failed (ENOTFOUND)", "域名解析失败"], ["Invalid RSS/Atom feed", "返回内容无法解析"],
    ["HTTP 410", "信源返回 HTTP 410"], ["fetch failed", "请求信源失败"],
  ])("explains %s without exposing raw channel messages", (error, reason) => {
    expect(describeHealth({ ...healthy, error, status: "error", itemCount: 0 }))
      .toBe(`抓取失败 · ${reason} · 818 ms · 0 条`);
  });
});
