import { XMLParser } from "fast-xml-parser";
import { decode } from "he";
import { radarFeedGenerator } from "../rss-format";
import { parseTime, plainText, summaryText, webUrl } from "./normalize";

const parser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseTagValue: false,
  processEntities: false,
  isArray: (name) => ["item", "entry", "category", "link"].includes(name),
});

type XmlNode = Record<string, unknown>;

function node(value: unknown): XmlNode {
  return value && typeof value === "object" ? value as XmlNode : {};
}

function elements(value: unknown): unknown[] {
  return Array.isArray(value) ? value : value == null ? [] : [value];
}

function text(value: unknown): string {
  if (typeof value === "string") return value;
  return Object.entries(node(value))
    .filter(([name]) => !name.startsWith("@_"))
    .map(([, child]) => text(child)).join(" ").trim();
}

export interface FeedEntry {
  feedRank: number;
  id: string;
  title: string;
  url: string;
  description: string;
  publishedAt: string | null;
  tags: string[];
}

export function parseFeed(xml: string, baseUrl: string, now = Date.now(), limit = Infinity): FeedEntry[] {
  const document: XmlNode = parser.parse(xml);
  const rss = node(document.rss).channel ?? document.RDF;
  if (document.feed === undefined && rss === undefined) throw new Error("Invalid RSS/Atom feed");
  const root = node(document.feed ?? rss);
  const feedBase = webUrl(root["@_base"], baseUrl) ?? baseUrl;
  // Our feed has XML text titles and an entity-encoded HTML description.
  // Decode each layer once so literal entities, technical titles and all
  // outline/discussion lines survive a round trip through the reader.
  const radarFeed = text(root.generator) === radarFeedGenerator;
  const readText = radarFeed ? decode : plainText;
  const entries: FeedEntry[] = [];
  for (const [index, value] of elements(root.entry ?? root.item).entries()) {
    if (entries.length >= limit) break;
    const entry = node(value);
    const links = elements(entry.link);
    const link = links.find((link) => node(link)["@_rel"] === "alternate")
      ?? links.find((link) => !node(link)["@_rel"]);
    const entryBase = webUrl(entry["@_base"], feedBase) ?? feedBase;
    const url = webUrl(node(link)["@_href"] ?? (link && text(link)), entryBase)
      ?? (/^https?:\/\//i.test(text(entry.guid)) ? webUrl(text(entry.guid), entryBase) : null);
    const title = readText(text(entry.title));
    if (!title || !url) continue;
    const rawDescription = text(entry.summary ?? entry.description ?? entry.content ?? entry.encoded);
    const description = radarFeed
      ? decode(decode(rawDescription).replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, ""))
      : summaryText(rawDescription, "rss");
    const rawId = text(entry.id ?? entry.guid);
    entries.push({
      feedRank: index + 1,
      id: (radarFeed ? decode(rawId) : rawId) || url,
      title, url, description,
      publishedAt: parseTime(text(entry.published ?? entry.pubDate ?? entry.date ?? entry.updated), now),
      tags: elements(entry.category).map((cat) => readText(String(node(cat)["@_term"] ?? text(cat)))).filter(Boolean),
    });
  }
  return entries;
}
