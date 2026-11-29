import { decode } from "he";
import { Lexer, type Token, type Tokens } from "marked";
import { clipExcerptText } from "../excerpt-text";
import { httpUrl } from "../http-url";
import { stripRssFooter } from "../rss-summary";

function tokenText(token: Token): string {
  if (token.type === "list") return (token as Tokens.List).items.map(tokenText).join(" ");
  if (token.type === "table") {
    const { header, rows } = token as Tokens.Table;
    return [header, ...rows].flatMap(row => row.map(cell => cell.tokens.map(tokenText).join(""))).join(" ");
  }
  if (token.type === "def" || token.type === "checkbox") return "";
  if ("tokens" in token && token.tokens) {
    const separator = token.type === "blockquote" || token.type === "list_item" ? " " : "";
    return token.tokens.map(tokenText).join(separator);
  }
  return "text" in token ? token.text : " ";
}

const htmlTag = /<\/?([a-z][\w:-]*)(?:\s+(?:"[^"]*"|'[^']*'|[^<>'"])*)?\s*\/?>/gi;
const blockTag = /^(?:address|article|aside|blockquote|br|dd|details|div|dl|dt|figcaption|figure|footer|h[1-6]|header|hr|li|main|ol|p|pre|section|summary|table|td|th|tr|ul)$/i;

function textBlocks(value: unknown): string {
  if (typeof value !== "string") return "";
  const source = decode(decode(value))
    .replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(htmlTag, (tag, name: string, offset: number, input: string) => {
      // Keep type parameters in technical titles such as Vec<T> and Result<Item>.
      if (/^<[A-Z]\w*>$/.test(tag) && /\w/.test(input.charAt(offset - 1))
        && !blockTag.test(name) && !/^(?:a|b|code|em|i|q|s|span|strong|u)$/i.test(name)) return tag;
      return blockTag.test(name) ? "\n" : "";
    })
    // Some feeds flatten the newline between an emphasized label and its list.
    .replace(/(\*\*|__)[ \t]*[-+•][ \t]+/g, "$1\n- ")
    .replace(/^[ \t]*[•●][ \t]+/gm, "- ");
  return Lexer.lex(source).map(tokenText).join("\n");
}

function compact(text: string) {
  return text.replace(/\s+/gu, " ").trim();
}

export function plainText(value: unknown): string {
  return compact(textBlocks(value));
}

export function summaryText(value: unknown, format: "rss" | "json"): string {
  const text = textBlocks(value);
  return clipExcerptText(compact(format === "rss" ? stripRssFooter(text) : text), 1200);
}

export function webUrl(value: unknown, base: string): string | null {
  return typeof value === "string" ? httpUrl(decode(value.trim()), base) ?? null : null;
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
