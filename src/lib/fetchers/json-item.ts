import { sources } from "../../config/sources";
import type { SourceId, SourceItem } from "../types";
import { parseTime, plainText, summaryText, webUrl } from "./normalize";

export type Row = Record<string, unknown>;

export function row(value: unknown): Row {
  return value && typeof value === "object" ? value as Row : {};
}

export function rows(value: unknown): Row[] {
  if (!Array.isArray(value)) throw new Error("Unexpected API response");
  return value.map(row);
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function item(source: SourceId, fields: {
  id: unknown; title: unknown; url: unknown; publishedAt: unknown;
  description?: unknown; points?: unknown; comments?: unknown; tags?: unknown[];
  heatValue?: number; feedRank?: number;
}): SourceItem[] {
  const title = plainText(fields.title);
  const url = webUrl(fields.url, sources[source].endpoints[0]);
  if (!title || !url) return [];
  return [{
    id: `${source}:${fields.id || url}`, source, region: sources[source].region, title, url,
    description: summaryText(fields.description, "json"),
    publishedAt: parseTime(fields.publishedAt), points: count(fields.points), comments: count(fields.comments),
    ...(fields.heatValue !== undefined ? { heatValue: fields.heatValue } : {}),
    ...(fields.feedRank !== undefined ? { feedRank: fields.feedRank } : {}),
    tags: (fields.tags ?? []).map(plainText).filter(Boolean),
  }];
}
