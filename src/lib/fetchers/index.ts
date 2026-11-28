import { isBoardSource, sources, subreddits } from "../../config/sources";
import type { SourceHealth, SourceId, SourceItem } from "../types";
import { item, row, rows, type Row } from "./json-item";
import { parseRanking } from "./rankings";
import { webUrl } from "./normalize";
import { parseOverseasListing } from "./overseas";
import { getRedditAccessToken, getRedditCredentials, invalidateRedditAccessToken, redditOAuthUserAgent } from "./reddit-oauth";
import { parseFeed } from "./rss";

type Fetch = typeof fetch;
type Batch = { items: SourceItem[]; warnings: string[] };
type RequestContext = { fetcher: Fetch; signal: AbortSignal };
type RedditCredentials = NonNullable<ReturnType<typeof getRedditCredentials>>;
type OAuthRequest = { token: string; userAgent: string };
const maxResponseBytes = 8 * 1024 * 1024;
const redditAnonymousMs = 2_200;
const redditOAuthMs = 4_500;
const sourceTimeoutMs = 6_500;

function message(error: unknown): string {
  if (!(error instanceof Error)) return "Request failed";
  if (error.name === "TimeoutError" || error.name === "AbortError") return "Request timed out";
  const code = row(error.cause).code;
  return typeof code === "string" && /^[A-Z][A-Z0-9_]{1,48}$/.test(code)
    ? `${error.message} (${code})` : error.message;
}

async function request(url: string, context: RequestContext, format: "json" | "xml", oauth?: OAuthRequest) {
  const response = await context.fetcher(url, {
    cache: "no-store",
    signal: context.signal,
    ...(oauth ? { redirect: "error" as const } : {}),
    headers: {
      Accept: format === "json" ? "application/json" : "application/atom+xml, application/rss+xml, application/xml, text/xml",
      "User-Agent": oauth?.userAgent ?? "TrendGapRadar/1.0 (public feed reader)",
      ...(oauth ? { Authorization: "Bearer " + oauth.token } : {}),
    },
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw new Error(`HTTP ${response.status}`);
  }
  return response;
}

// Fetch exposes decoded bytes, including for compressed and chunked responses.
async function readBody(response: Response): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxResponseBytes) {
        void reader.cancel().catch(() => {});
        throw new Error("Response exceeds 8 MiB");
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join("");
  } finally {
    reader.releaseLock();
  }
}

async function json(url: string, context: RequestContext, oauth?: OAuthRequest): Promise<unknown> {
  return JSON.parse(await readBody(await request(url, context, "json", oauth)));
}

async function feed(source: SourceId, url: string, context: RequestContext): Promise<SourceItem[]> {
  const response = await request(url, context, "xml");
  const config = sources[source];
  const entries = parseFeed(await readBody(response), response.url || url, Date.now(), "itemLimit" in config ? config.itemLimit : 40);
  return entries.map(({ feedRank, ...entry }) => ({
    ...entry, id: `${source}:${entry.id}`, source, region: sources[source].region, points: 0, comments: 0,
    ...(sources[source].type === "rss" ? { feedRank } : { interactionsUnavailable: true as const }),
  }));
}

async function collect(channels: { label: string; run: Promise<Batch> }[]): Promise<Batch> {
  const settled = await Promise.allSettled(channels.map(({ run }) => run));
  const batch: Batch = { items: [], warnings: [] };
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") {
      batch.items.push(...result.value.items);
      batch.warnings.push(...result.value.warnings);
    } else batch.warnings.push(`${channels[index].label}: ${message(result.reason)}`);
  });
  return batch;
}

async function hackernews(context: RequestContext): Promise<Batch> {
  return collect(sources.hackernews.endpoints.map((url, index) => {
    const label = index === 0 ? "Top Stories" : "Ask HN";
    const run = async () => {
      const data = row(await json(url, context));
      const items = rows(data.hits).slice(0, index === 0 ? 40 : 25).flatMap((hit) => item("hackernews", {
        id: hit.objectID, title: hit.title,
        url: hit.url || (hit.objectID && `https://news.ycombinator.com/item?id=${hit.objectID}`),
        description: hit.story_text, points: hit.points, comments: hit.num_comments,
        publishedAt: hit.created_at ?? hit.created_at_i, tags: index === 1 ? ["Ask HN"] : [],
      }));
      return { items, warnings: [] };
    };
    return { label, run: run() };
  }));
}

async function v2ex(context: RequestContext): Promise<Batch> {
  const batch = await collect(sources.v2ex.endpoints.map((url, index) => {
    const hot = index === 0;
    const run = async () => {
      const items = rows(await json(url, context)).flatMap(topic => item("v2ex", {
        id: topic.id, title: topic.title, url: topic.url, description: topic.content,
        publishedAt: topic.created, comments: topic.replies, tags: [row(topic.node).title],
      }));
      if (!items.length) throw new Error("Empty listing");
      // For equal reply counts the latest endpoint's newest-first order breaks ties.
      if (!hot) items.sort((a, b) => b.comments - a.comments);
      return { items, warnings: [] };
    };
    return { label: hot ? "hot.json" : "latest.json", run: run() };
  }));

  // collect keeps the endpoint order even when latest finishes first.
  const selected = new Map<string, SourceItem>();
  for (const topic of batch.items) {
    if (!selected.has(topic.id)) selected.set(topic.id, topic);
    if (selected.size === 30) break;
  }
  return { items: [...selected.values()], warnings: batch.warnings };
}

async function lobsters(context: RequestContext): Promise<Batch> {
  const pages = await Promise.allSettled(sources.lobsters.endpoints.map(async url => {
    const payload = rows(await json(url, context));
    if (!payload.length) throw new Error("Empty listing");
    return payload;
  }));
  const listings: Row[] = [];
  const warnings: string[] = [];
  pages.forEach((page, index) => {
    if (page.status === "fulfilled") listings.push(...page.value);
    else warnings.push(`Page ${index + 1}: ${message(page.reason)}`);
  });
  return { items: parseOverseasListing("lobsters", listings), warnings };
}

function redditPost(post: Row, name: string, id: unknown, url: unknown) {
  // Reddit JSON and Atom use t3_ fullnames; the archive usually sends the bare ID.
  const fullname = typeof id === "string" && id && !id.startsWith("t3_") ? `t3_${id}` : id;
  return item("reddit", {
    id: fullname, title: post.title, url, description: post.selftext, publishedAt: post.created_utc,
    points: post.score, comments: post.num_comments, tags: [name, post.link_flair_text],
  });
}

function redditListing(payload: unknown, name: string, limit: number) {
  const items = rows(row(row(payload).data).children).slice(0, limit).flatMap(child => {
    const post = row(child.data);
    return redditPost(post, name, post.name ?? post.id, post.permalink ?? post.url);
  });
  if (!items.length) throw new Error("Empty listing");
  return items;
}

async function pullPush(name: string, context: RequestContext): Promise<SourceItem[]> {
  const url = "https://api.pullpush.io/reddit/search/submission/"
    + `?subreddit=${encodeURIComponent(name)}&size=10&sort=desc&sort_type=created_utc`;
  const { data } = row(await json(url, context));
  if (!Array.isArray(data)) throw new Error("Unexpected API response");
  const items = data.slice(0, 10).flatMap(value => {
    const post = row(value);
    const id = typeof post.id === "string" ? post.id.trim() : "";
    if (!id) return [];
    const link = [post.permalink, post.full_link, post.url].find(value =>
      typeof value === "string" && /^(?:https?:\/\/|\/(?!\/))/i.test(value.trim())
      && webUrl(value, "https://www.reddit.com"));
    return redditPost(post, name, id, link);
  });
  if (!items.length) throw new Error("Empty listing");
  return items;
}

async function subreddit(url: string, name: string, context: RequestContext): Promise<Batch> {
  const attempts: string[] = [];
  // Leave the mirror 500ms even if all three first-party stages stall.
  // Fast failures pass the unused time to the next stage.
  const within = (ms: number) => ({
    ...context, signal: AbortSignal.any([context.signal, AbortSignal.timeout(ms)]),
  });
  try {
    const listing = await json(`${url}.json?limit=20&raw_json=1`, within(800));
    const items = redditListing(listing, name, 20);
    return { items, warnings: [] };
  } catch (error) {
    attempts.push(`JSON: ${message(error)}`);
  }
  const readFeed = async (feedUrl: string) => {
    const posts = await feed("reddit", feedUrl, within(450));
    if (!posts.length) throw new Error("Empty feed");
    return posts.map(post => ({ ...post, tags: [...new Set([name, ...post.tags])] }));
  };
  const fallbacks = [
    { label: "RSS", read: () => readFeed(`${url}.rss?limit=20`) },
    { label: "old.reddit.com RSS", read: () => readFeed(`https://old.reddit.com/r/${name}/hot.rss?limit=20`) },
    { label: "PullPush", read: () => pullPush(name, context) },
  ];
  for (const path of fallbacks) {
    if (context.signal.aborted) break;
    try {
      return {
        items: await path.read(),
        warnings: [`r/${name} ${attempts.join(", ")} (${path.label} fallback)`],
      };
    } catch (error) {
      attempts.push(`${path.label}: ${message(error)}`);
    }
  }
  throw new Error(attempts.join(", "));
}

async function reddit(context: RequestContext, credentials?: RedditCredentials): Promise<Batch> {
  if (!credentials) {
    const batch = await collect(sources.reddit.endpoints.map((url, index) => ({
      label: subreddits[index], run: subreddit(url, subreddits[index], context),
    })));
    if (batch.warnings.length) {
      batch.warnings.push("可配置 REDDIT_CLIENT_ID 和 REDDIT_CLIENT_SECRET 使用 Reddit 官方 OAuth");
    }
    return batch;
  }

  let token: string | undefined;
  let tokenWarning: string | undefined;
  try {
    token = await getRedditAccessToken(context.fetcher, credentials, context.signal);
  } catch (error) {
    const status = message(error).match(/HTTP \d{3}\b/u)?.[0];
    tokenWarning = "OAuth token: " + (status ?? (context.signal.aborted ? "Request timed out" : "Request failed"));
  }
  const userAgent = redditOAuthUserAgent();
  async function readCommunity(url: string, name: string) {
    let warning = tokenWarning;
    if (token) {
      try {
        context.signal.throwIfAborted();
        const listing = await json(`https://oauth.reddit.com/r/${encodeURIComponent(name)}/hot?limit=25&raw_json=1`,
          context, { token, userAgent });
        return { items: redditListing(listing, name, 25), warnings: [] };
      } catch (error) {
        const reason = message(error);
        const status = /^HTTP \d{3}$/u.test(reason) ? reason : undefined;
        if (status === "HTTP 401") invalidateRedditAccessToken(context.fetcher, token);
        warning = "OAuth: " + (status ?? (context.signal.aborted ? "Request timed out" : "Unexpected API response"));
      }
    }
    try {
      context.signal.throwIfAborted();
      const signal = AbortSignal.any([context.signal, AbortSignal.timeout(redditAnonymousMs)]);
      const batch = await subreddit(url, name, { ...context, signal });
      return { ...batch, warnings: [...(warning ? [warning] : []), ...batch.warnings] };
    } catch (error) {
      throw new Error([warning, message(error)].filter(Boolean).join("; "));
    }
  }
  return collect(sources.reddit.endpoints.map((url, index) => ({
    label: subreddits[index], run: readCommunity(url, subreddits[index]),
  })));
}

async function readSource(source: SourceId, context: RequestContext, credentials?: RedditCredentials): Promise<Batch> {
  const url = sources[source].endpoints[0];
  if (isBoardSource(source)) {
    const body = await readBody(await request(url, context, "json"));
    return { items: parseRanking(source, body), warnings: [] };
  }
  switch (source) {
    case "hackernews": return hackernews(context);
    case "reddit": return reddit(context, credentials);
    case "arstechnica":
    case "techcrunch":
    case "producthunt":
    case "ithome":
    case "sspai": return { items: await feed(source, url, context), warnings: [] };
    case "lobsters": return lobsters(context);
    case "huggingface": return { items: parseOverseasListing(source, await json(url, context)), warnings: [] };
    case "devto": {
      const items = rows(await json(url, context)).flatMap((article) => item(source, {
        id: article.id, title: article.title, url: article.url, description: article.description,
        points: article.positive_reactions_count ?? article.public_reactions_count, comments: article.comments_count,
        publishedAt: article.published_at, tags: Array.isArray(article.tag_list) ? article.tag_list : [],
      }));
      return { items, warnings: [] };
    }
    case "v2ex": return v2ex(context);
  }
}

async function fetchSource(source: SourceId, fetcher: Fetch) {
  const start = performance.now();
  const credentials = source === "reddit" ? getRedditCredentials() : undefined;
  const timeout = source === "reddit" ? (credentials ? redditOAuthMs : redditAnonymousMs) : sourceTimeoutMs;
  const signal = AbortSignal.timeout(timeout);
  let batch: Batch;
  try {
    batch = await readSource(source, { fetcher, signal }, credentials);
  } catch (error) {
    batch = { items: [], warnings: [message(error)] };
  }
  const items = [...new Map(batch.items.map((item) => [item.id, item])).values()];
  const noItems = items.length === 0;
  const health: SourceHealth = {
    source, itemCount: items.length, latencyMs: Math.round(performance.now() - start),
    status: batch.warnings.length ? (noItems ? "error" : "degraded") : (noItems ? "degraded" : "ok"),
    ...(batch.warnings.length ? { error: batch.warnings.join("; ") } : noItems ? { error: "Empty feed" } : {}),
  };
  return { items, health };
}

export async function fetchAllSources(fetcher: Fetch = fetch) {
  const enabled = Object.values(sources).filter((source) => source.defaultEnabled);
  const results = await Promise.all(enabled.map(({ id }) => fetchSource(id, fetcher)));
  return { items: results.flatMap((r) => r.items), sourceHealth: results.map((r) => r.health) };
}
