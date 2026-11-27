import { getRadar } from "@/lib/radar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  const refresh = new URL(request.url).searchParams.get("refresh") === "1";
  const { value, status, expiresAt } = await getRadar(refresh);
  const seconds = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  const cacheControl = refresh || value.dataMode === "offline" || value.dataMode === "stale"
    ? "no-store"
    : `public, max-age=0, s-maxage=${seconds}, must-revalidate`;

  return Response.json(value, { headers: {
    "Cache-Control": cacheControl,
    "X-Radar-Cache": status,
  } });
}
