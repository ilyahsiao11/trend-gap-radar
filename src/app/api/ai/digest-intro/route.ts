import { validAiDigestDate } from "@/lib/ai-content";
import { aiDigest } from "@/lib/ai-digest";
import { aiResponse, parseAiRequest } from "@/lib/ai-route";
import { record } from "@/lib/client/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 40;

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date");
  return validAiDigestDate(date) ? aiResponse(await aiDigest.read(date)) : aiResponse({ error: "日报日期无效。" }, 400);
}

export async function POST(request: Request) {
  const date = await parseAiRequest(request, input =>
    record(input) && Object.keys(input).length === 1 && validAiDigestDate(input.date) ? input.date : null);
  return date instanceof Response ? date : aiResponse(await aiDigest.generate(date));
}
