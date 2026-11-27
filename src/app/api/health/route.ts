import { sources } from "@/config/sources";
import { radarRuntime } from "@/lib/radar-runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const entry = radarRuntime.trendGapPeekRadarCache?.();
  return Response.json({
    status: "ok",
    configuredSources: Object.keys(sources).length,
    cache: { warm: !!entry && Date.now() < entry.expiresAt, fetchedAt: entry?.value.fetchedAt ?? null },
  }, { headers: { "Cache-Control": "no-store" } });
}
