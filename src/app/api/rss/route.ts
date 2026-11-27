import { renderRssFeed } from "@/lib/engine/rss-feed";
import { getRadar } from "@/lib/radar";
import { httpUrl } from "@/lib/http-url";
import { parseRssFilters } from "@/lib/rss-subscription";
import { radarCacheHeaders } from "../cache-headers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  const url = new URL(request.url);
  // Source and topic filters are applied to the shared radar snapshot.
  const result = await getRadar();
  const feed = renderRssFeed(result.value, httpUrl(process.env.SITE_URL) ?? url.origin, parseRssFilters(url.searchParams));
  return new Response(feed, { headers: {
    ...radarCacheHeaders(result),
    "Content-Type": "application/rss+xml; charset=utf-8",
  } });
}
