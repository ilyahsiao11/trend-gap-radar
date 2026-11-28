import { sources, type BoardSource } from "../../config/sources";
import { httpUrl } from "../http-url";
import type { SourceItem } from "../types";
import { item, row, rows, type Row } from "./json-item";

// JSON.parse rounds unquoted 19-digit question IDs before a reviver sees the
// number. Node 22+ supplies the original numeric token in the reviver context.
function preserveId(key: string, value: unknown, context?: { source?: string }) {
  if ((key === "id" || key === "content_id") && typeof value === "number" && !Number.isSafeInteger(value)) {
    return context?.source;
  }
  return value;
}

function numericId(value: unknown): string | null {
  if (typeof value === "number" && !Number.isSafeInteger(value)) return null;
  const id = typeof value === "string" || typeof value === "number" ? String(value) : "";
  return /^[1-9]\d*$/.test(id) ? id : null;
}

function timestamp(value: unknown) {
  if ((typeof value !== "number" && typeof value !== "string") || !(Number(value) > 0)) return null;
  return Number(value);
}

function rankingTime(value: unknown) {
  if (typeof value === "string") {
    // The billboard publishes a Shanghai wall clock without an offset.
    const local = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)$/.exec(value.trim());
    if (local) return `${local[1]}T${local[2]}+08:00`;
    if (/T.*(?:Z|[+-]\d\d:\d\d)$/i.test(value)) return value;
  }
  return timestamp(value);
}

function popularity(value: unknown): number | undefined {
  const result = typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value)) ? Number(value) : NaN;
  return Number.isSafeInteger(result) && result >= 0 ? result : undefined;
}

function zhihuHeat(value: unknown) {
  if (typeof value !== "string") return undefined;
  const match = /^(\d+(?:\.\d+)?)\s*(万|亿)?\s*热度$/.exec(value.trim());
  if (!match) return undefined;
  const scale = match[2] === "亿" ? 100_000_000 : match[2] === "万" ? 10_000 : 1;
  return popularity(Math.round(Number(match[1]) * scale));
}

function parseEntry(source: BoardSource, entry: Row, feedRank: number, activeTime: unknown): SourceItem[] {
  switch (source) {
    case "baidu": {
      const word = typeof entry.word === "string" ? entry.word.trim() : "";
      if (!word || /\p{Surrogate}/u.test(word)) return [];
      const url = httpUrl(entry.url) ?? `https://www.baidu.com/s?wd=${encodeURIComponent(word)}`;
      return item(source, { id: word, title: word, url, publishedAt: null,
        feedRank: popularity(entry.index) || feedRank });
    }
    case "douyin": {
      const word = typeof entry.word === "string" ? entry.word.trim() : "";
      if (!word || /\p{Surrogate}/u.test(word)) return [];
      return item(source, {
        id: word, title: word, url: `https://www.douyin.com/search/${encodeURIComponent(word)}`,
        heatValue: popularity(entry.hot_value), feedRank, publishedAt: rankingTime(activeTime),
      });
    }
    case "zhihu": {
      const question = row(entry.target);
      const id = numericId(question.id);
      if (!id) return [];
      return item(source, {
        id, title: question.title, url: `https://www.zhihu.com/question/${id}`,
        description: question.excerpt, comments: question.answer_count ?? question.comment_count,
        heatValue: zhihuHeat(entry.detail_text), feedRank, publishedAt: timestamp(question.created),
      });
    }
    case "bilibili": {
      const id = entry.bvid;
      if (typeof id !== "string" || !/^BV[a-zA-Z0-9]{10}$/.test(id)) return [];
      const stat = row(entry.stat);
      const description = typeof entry.desc === "string" && !/^[-\s]*$/u.test(entry.desc) ? entry.desc : "";
      return item(source, {
        id, title: entry.title, url: `https://www.bilibili.com/video/${id}`,
        description, tags: [entry.tname], points: stat.like, comments: stat.reply,
        feedRank, publishedAt: timestamp(entry.pubdate),
      });
    }
    case "juejin": {
      const content = row(entry.content);
      const id = numericId(content.content_id);
      if (!id) return [];
      const counter = row(entry.content_counter);
      return item(source, {
        id, title: content.title, url: `https://juejin.cn/post/${id}`, description: content.brief,
        points: counter.like, comments: counter.comment_count, feedRank, publishedAt: timestamp(content.ctime),
      });
    }
  }
}

export function parseRanking(source: BoardSource, body: string): SourceItem[] {
  const response = row(JSON.parse(body, source === "zhihu" || source === "juejin" ? preserveId : undefined));
  const code = response.status_code ?? response.code ?? response.err_no;
  if (code !== undefined && code !== 0 && code !== "0") throw new Error(`Platform error (${code})`);
  const { itemLimit } = sources[source];
  let entries = response.data;
  if (source === "baidu") {
    if (response.success === false) throw new Error("Baidu board unavailable");
    const [card] = rows(row(response.data).cards);
    if (!card) return [];
    const [section] = rows(card.content);
    if (!section) return [];
    const items = new Map<string, SourceItem>();
    let position = 0;
    for (const entry of rows(section.content)) {
      if (entry.isTop === true || entry.isTop === "true") continue;
      const [topic] = parseEntry(source, entry, ++position, undefined);
      if (topic && !items.has(topic.id)) items.set(topic.id, topic);
      if (items.size === itemLimit) break;
    }
    return [...items.values()];
  }
  if (source === "douyin") entries = response.word_list;
  if (source === "bilibili") entries = row(response.data).list;
  return rows(entries).slice(0, itemLimit).flatMap((entry, index) => parseEntry(source, entry, index + 1, response.active_time));
}
