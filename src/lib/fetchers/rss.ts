import { XMLParser } from "fast-xml-parser";
import { parseTime, plainText, webUrl } from "./normalize";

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
  id: string;
  title: string;
  url: string;
  description: string;
  publishedAt: string | null;
  tags: string[];
}

export function parseFeed(xml: string, baseUrl: string, now = Date.now()): FeedEntry[] {
  const document: XmlNode = parser.parse(xml);
  const rss = node(document.rss).channel ?? document.RDF;
  if (document.feed === undefined && rss === undefined) throw new Error("Invalid RSS/Atom feed");
  const root = node(document.feed ?? rss);
  const feedBase = webUrl(root["@_base"], baseUrl) ?? baseUrl;
  return elements(root.entry ?? root.item).flatMap((value) => {
    const entry = node(value);
    const links = elements(entry.link);
    const link = links.find((link) => node(link)["@_rel"] === "alternate")
      ?? links.find((link) => !node(link)["@_rel"]);
    const entryBase = webUrl(entry["@_base"], feedBase) ?? feedBase;
    const url = webUrl(node(link)["@_href"] ?? (link && text(link)), entryBase)
      ?? (/^https?:\/\//i.test(text(entry.guid)) ? webUrl(text(entry.guid), entryBase) : null);
    const title = plainText(text(entry.title));
    if (!title || !url) return [];
    return [{
      id: text(entry.id ?? entry.guid) || url,
      title, url,
      description: plainText(text(entry.summary ?? entry.description ?? entry.content ?? entry.encoded)).slice(0, 1200),
      publishedAt: parseTime(text(entry.published ?? entry.pubDate ?? entry.date ?? entry.updated), now),
      tags: elements(entry.category).map((cat) => plainText(node(cat)["@_term"] ?? text(cat))).filter(Boolean),
    }];
  });
}
