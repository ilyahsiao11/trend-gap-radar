import { decode } from "he";

export function plainText(value: unknown): string {
  if (typeof value !== "string") return "";
  return decode(decode(value)
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/?(?:a|article|aside|b|blockquote|br|code|dd|div|dl|dt|em|figure|h[1-6]|hr|i|img|li|ol|p|pre|section|small|span|strong|table|td|th|tr|u|ul)\b[^>]*>/gi, " "))
    .replace(/\s+/g, " ").trim();
}

export function webUrl(value: unknown, base: string): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(decode(value.trim()), base);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

const relativeUnits = [
  [/^(s|sec(?:ond)?s?|秒(?:钟)?)$/, 1],
  [/^(m|min(?:ute)?s?|分(?:钟)?)$/, 60],
  [/^(h|hr?s?|hours?|小时)$/, 3600],
  [/^(d|days?|天)$/, 86400],
  [/^(w|wks?|weeks?|周|星期)$/, 604800],
] as const;

export function parseTime(value: unknown, now = Date.now()): string | null {
  let time: number;
  if (typeof value === "number" || (typeof value === "string" && /^\d{10,13}$/.test(value))) {
    const number = Number(value);
    time = number < 1e11 ? number * 1000 : number;
  } else if (typeof value === "string" && value.trim()) {
    const input = value.trim().toLowerCase();
    const relative = input.match(/^(\d+(?:\.\d+)?)\s*([a-z\u4e00-\u9fff]+?)\s*(?:ago|前)?$/);
    if (/^(just now|now|刚刚|刚才)$/.test(input)) time = now;
    else if (/^(yesterday|昨天)$/.test(input)) time = now - 86400000;
    else if (relative) {
      const unit = relativeUnits.find(([pattern]) => pattern.test(relative[2]));
      if (!unit) return null;
      time = now - Number(relative[1]) * unit[1] * 1000;
    } else time = Date.parse(value);
  } else return null;
  const date = new Date(time);
  return Number.isFinite(date.valueOf()) ? date.toISOString() : null;
}
