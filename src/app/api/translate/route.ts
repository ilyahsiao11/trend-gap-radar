import { llmHealth } from "@/lib/llm";
import { radarRuntime } from "@/lib/radar-runtime";
import { assertRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import type { RadarSnapshot } from "@/lib/radar";
import { translateItems, type TranslationResponse } from "@/lib/translate";
import {
  limitTranslationText, needsZhTranslation, sourceTranslationItem, topicTranslationItem,
  translationBatchLimit, translationFields, type TranslationItem,
} from "@/lib/translation-shared";
import type { TopicCluster } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

const maxBodyBytes = 128 * 1024;
const bodyTooLarge = Symbol("translation body too large");
const corpusBySnapshot = new WeakMap<RadarSnapshot, ReadonlySet<string>>();

async function readBody(request: Request) {
  if (Number(request.headers.get("content-length")) > maxBodyBytes) throw bodyTooLarge;
  const reader = request.body?.getReader();
  if (!reader) return undefined;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const parts: string[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBodyBytes) {
        void reader.cancel().catch(() => {});
        throw bodyTooLarge;
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return JSON.parse(parts.join("")) as unknown;
  } finally {
    reader.releaseLock();
  }
}

function parseItems(value: unknown): TranslationItem[] | null {
  if (value === null || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 1) return null;
  const items = (value as Record<string, unknown>).items;
  if (!Array.isArray(items) || items.length === 0 || items.length > translationBatchLimit) return null;
  const parsed: TranslationItem[] = [];
  const seen = new Set<string>();
  for (const row of items) {
    if (!row || typeof row !== "object" || Array.isArray(row)
      || Object.keys(row).some(key => key !== "id" && key !== "title" && key !== "summary")) return null;
    if (typeof row.id !== "string" || !row.id.trim() || row.id.length > 320 || /[\p{Cc}\p{Cf}]/u.test(row.id)
      || seen.has(row.id)) return null;
    const item: TranslationItem = { id: row.id };
    seen.add(row.id);
    for (const [field] of translationFields) {
      if (!Object.hasOwn(row, field)) continue;
      if (typeof row[field] !== "string") return null;
      const text = limitTranslationText(row[field], field);
      if (text) item[field] = text;
    }
    if (!item.title && !item.summary) return null;
    parsed.push(item);
  }
  return parsed;
}

function translationCorpus(snapshot: RadarSnapshot) {
  const current = corpusBySnapshot.get(snapshot);
  if (current) return current;
  const corpus = new Set<string>();
  function add(item: TranslationItem) {
    if (item.title) corpus.add(item.title);
    if (item.summary) corpus.add(item.summary);
  }
  function addTopic(topic: TopicCluster) {
    add(topicTranslationItem(topic));
    for (const item of [topic.primaryItem, ...topic.relatedItems]) add(sourceTranslationItem(item));
  }
  for (const topic of snapshot.topics) addTopic(topic);
  for (const digest of [snapshot.dailyDigest, ...snapshot.dailyDigests]) {
    const stories = [digest.topTrend, ...Object.values(digest.topGaps).flat()];
    for (const story of stories) {
      if (!story) continue;
      if (story.snapshot) addTopic(story.snapshot.topic);
      else {
        const title = limitTranslationText(story.title, "title");
        if (needsZhTranslation(title)) corpus.add(title);
      }
    }
  }
  corpusBySnapshot.set(snapshot, corpus);
  return corpus;
}

async function modelPermission() {
  const health = llmHealth();
  if (!health.openaiConfigured && !health.deepseekConfigured) return () => false;
  let snapshot = radarRuntime.trendGapRadar?.peek()?.value;
  if (!snapshot) {
    // A serverless function for this route may have a separate process.
    try {
      const { getRadar } = await import("@/lib/radar");
      snapshot = (await getRadar()).value;
    } catch {
      return () => false;
    }
  }
  const corpus = translationCorpus(snapshot);
  return (text: string) => corpus.has(text);
}

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return Response.json({ error: "此接口仅接受本站请求。" }, { status: 403, headers });
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return Response.json({ error: "请求格式须为 application/json。" }, { status: 415, headers });
  }

  let items: TranslationItem[] | null;
  try {
    items = parseItems(await readBody(request));
  } catch (error) {
    if (error === bodyTooLarge) return Response.json({ error: "请求正文过长。" }, { status: 413, headers });
    items = null;
  }
  if (!items) {
    return Response.json({ error: "请提供 1 至 24 条含唯一标识和标题或摘要的条目。" }, { status: 400, headers });
  }

  let result: TranslationResponse = { translations: {}, provider: "none" };
  try {
    result = await translateItems(items, modelPermission, () => assertRateLimit("translate", request));
  } catch (error) {
    const throttled = rateLimitResponse(error);
    if (throttled) return throttled;
    // Keep the original page readable if translation fails.
  }
  return Response.json(result, { headers });
}
