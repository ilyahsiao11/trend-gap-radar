import { validAiDigestDate } from "@/lib/ai-content";
import { aiDigest } from "@/lib/ai-digest";
import { aiGenerationResponse, aiResponse, parseAiRequest } from "@/lib/ai-route";
import { record } from "@/lib/client/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 40;

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date");
  return validAiDigestDate(date) ? aiResponse(await aiDigest.read(date)) : aiResponse({ error: "日报日期无效。" }, 400);
}

export async function POST(request: Request) {
  const body = await parseAiRequest(request, input => {
    if (!record(input) || !validAiDigestDate(input.date)
      || Object.keys(input).some(key => key !== "date" && key !== "force")
      || ("force" in input && typeof input.force !== "boolean")) return null;
    return { date: input.date, force: input.force === true };
  });
  return body instanceof Response ? body : aiGenerationResponse(() => aiDigest.generate(body.date, body.force, request));
}
