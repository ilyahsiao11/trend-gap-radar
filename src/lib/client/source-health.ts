import type { SourceHealth } from "../types";

// One source may report the same failure for several endpoints or subreddits.
const diagnostics: readonly [RegExp, string][] = [
  [/HTTP 429\b/i, "请求被限流（429）"],
  [/HTTP (?:401|403)\b/i, "信源拒绝访问"],
  [/timed? ?out|timeout|ETIMEDOUT|HTTP (?:408|504)\b/i, "请求超时"],
  [/HTTP 5\d\d\b/i, "信源服务异常"],
  [/ENOTFOUND|EAI_AGAIN/i, "域名解析失败"],
  [/ECONN(?:RESET|REFUSED)|ENETUNREACH|EHOSTUNREACH/i, "无法连通信源"],
  [/Unexpected (?:API response|token|end of JSON)|JSON at position|not valid JSON|Invalid RSS|XML pars/i, "返回内容无法解析"],
  [/Empty (?:listing|feed)/i, "信源未返回条目"],
  [/exceeds 8 MiB/i, "响应内容过大"],
];

export function describeHealth(health?: SourceHealth) {
  if (!health) return "待检测，尚无抓取记录";
  const stats = `${health.latencyMs} ms · ${health.itemCount} 条`;
  if (health.status === "ok") return `正常 · ${stats}`;
  const error = health.error ?? "";
  const reasons = diagnostics.filter(([pattern]) => pattern.test(error)).slice(0, 2).map(([, reason]) => reason);
  if (!reasons.length) {
    const http = error.match(/HTTP (\d{3})\b/i);
    if (http) reasons.push(`信源返回 HTTP ${http[1]}`);
    else if (/fetch failed|request failed/i.test(error)) reasons.push("请求信源失败");
  }
  if (/RSS fallback/i.test(error)) reasons.push("已使用备用 RSS");
  if (/PullPush fallback/i.test(error)) reasons.push("已使用 PullPush 镜像");
  if (health.cachedAt || error.includes("已保留上次缓存")) reasons.push("已保留上次缓存");
  if (health.source === "reddit" && error.includes("REDDIT_CLIENT_ID") && error.includes("REDDIT_CLIENT_SECRET")) {
    reasons.push("可配置 REDDIT_CLIENT_ID 和 REDDIT_CLIENT_SECRET 使用 Reddit 官方 OAuth");
  }
  if (!reasons.length) reasons.push("信源未提供具体原因");
  const status = health.status === "degraded" ? "部分可用" : "抓取失败";
  return [status, ...reasons, stats].join(" · ");
}
