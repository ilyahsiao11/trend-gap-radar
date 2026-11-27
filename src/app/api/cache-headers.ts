import type { getRadar } from "@/lib/radar";

export function radarCacheHeaders(result: Awaited<ReturnType<typeof getRadar>>, refresh = false) {
  const { value, status, expiresAt } = result;
  const seconds = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  const cacheControl = refresh || value.dataMode === "offline" || value.dataMode === "stale"
    ? "no-store"
    : `public, max-age=0, s-maxage=${seconds}, must-revalidate`;
  return { "Cache-Control": cacheControl, "X-Radar-Cache": status };
}
