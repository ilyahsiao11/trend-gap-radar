import { aiBrief } from "@/lib/ai-brief";
import { parseAiBriefInput, validAiTopicId } from "@/lib/ai-content";
import { aiResponse, parseAiRequest } from "@/lib/ai-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 40;

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  return validAiTopicId(id) ? aiResponse(await aiBrief.read(id)) : aiResponse({ error: "选题标识无效。" }, 400);
}

export async function POST(request: Request) {
  const input = await parseAiRequest(request, parseAiBriefInput);
  return input instanceof Response ? input : aiResponse(await aiBrief.generate(input));
}
