import { sources } from "../../config/sources";
import type { SourceItem } from "../types";
import { item, row, rows, type Row } from "./json-item";
import { webUrl } from "./normalize";

type OverseasListingSource = "lobsters" | "huggingface";

function lobstersEntry(post: Row, feedRank: number) {
  if (typeof post.short_id !== "string" || !/^[a-z\d]+$/iu.test(post.short_id)) return [];
  const base = "https://lobste.rs/";
  return item("lobsters", {
    id: post.short_id, title: post.title,
    url: webUrl(post.url, base) ?? webUrl(post.comments_url, base),
    description: post.description_plain, publishedAt: post.created_at,
    points: post.score, comments: post.comment_count,
    tags: Array.isArray(post.tags) ? post.tags : [], feedRank,
  });
}

function huggingFaceEntry(entry: Row, feedRank: number) {
  const paper = row(entry.paper);
  // arXiv accepts both numeric IDs and the pre-2007 subject/serial format.
  const id = paper.id;
  if (typeof id !== "string" || !/^(?:\d{4}\.\d{4,5}|[a-z][a-z\d.-]*\/\d{7})(?:v[1-9]\d*)?$/iu.test(id)) return [];
  return item("huggingface", {
    id, title: paper.title ?? entry.title,
    url: "https://huggingface.co/papers/" + id,
    description: paper.summary ?? entry.summary, publishedAt: entry.publishedAt ?? paper.publishedAt,
    points: paper.upvotes, comments: entry.numComments, feedRank,
  });
}

export function parseOverseasListing(source: OverseasListingSource, payload: unknown): SourceItem[] {
  const parseEntry = source === "lobsters" ? lobstersEntry : huggingFaceEntry;
  const items = new Map<string, SourceItem>();
  for (const [index, entry] of rows(payload).entries()) {
    const [post] = parseEntry(entry, index + 1);
    if (post && !items.has(post.id)) items.set(post.id, post);
    if (items.size === sources[source].itemLimit) break;
  }
  return [...items.values()];
}
