import { after } from "next/server";
import { aiGenerationLimit } from "@/lib/ai-route";
import { getRadar } from "@/lib/radar";
import { radarCacheHeaders } from "../cache-headers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const semantic = params.get("semantic");
  if (semantic !== null) {
    // Check only this instance's current snapshot. A follow-up never re-fetches sources.
    const entry = getRadar.peek();
    const headers = { "Cache-Control": "no-store" };
    if (!entry || entry.value.fetchedAt !== semantic) return new Response(null, { status: 204, headers });
    if (entry.value.semanticPending) return new Response(null, { status: 202, headers });
    return Response.json(entry.value, { headers: { ...headers, "X-Radar-Cache": "hit" } });
  }
  const refresh = params.get("refresh") === "1";
  const result = await getRadar(refresh, task => after(task), aiGenerationLimit("semantic-cluster", request));
  return Response.json(result.value, { headers: radarCacheHeaders(result, refresh || result.value.semanticPending) });
}
