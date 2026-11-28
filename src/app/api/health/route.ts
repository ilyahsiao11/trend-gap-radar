import { sources } from "@/config/sources";
import { llmHealth } from "@/lib/llm";
import { radarRuntime } from "@/lib/radar-runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const entry = radarRuntime.trendGapRadar?.peek();
  return Response.json({
    status: "ok",
    configuredSources: Object.keys(sources).length,
    ai: llmHealth(),
    cache: { warm: !!entry && Date.now() < entry.expiresAt, fetchedAt: entry?.value.fetchedAt ?? null },
  }, { headers: { "Cache-Control": "no-store" } });
}
