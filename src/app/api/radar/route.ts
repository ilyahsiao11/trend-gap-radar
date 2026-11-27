import { getRadar } from "@/lib/radar";
import { radarCacheHeaders } from "../cache-headers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  const refresh = new URL(request.url).searchParams.get("refresh") === "1";
  const result = await getRadar(refresh);
  return Response.json(result.value, { headers: radarCacheHeaders(result, refresh) });
}
