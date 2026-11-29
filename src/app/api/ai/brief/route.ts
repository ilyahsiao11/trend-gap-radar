import { aiBrief } from "@/lib/ai-brief";
import { parseAiBriefStyle } from "@/lib/ai-brief-style";
import { parseAiBriefRequest, validAiTopicId } from "@/lib/ai-content";
import { aiResponse, parseAiRequest } from "@/lib/ai-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 40;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  return validAiTopicId(id) ? aiResponse(await aiBrief.read(id, parseAiBriefStyle(params.get("style"))))
    : aiResponse({ error: "选题标识无效。" }, 400);
}

export async function POST(request: Request) {
  const parsed = await parseAiRequest(request, parseAiBriefRequest);
  return parsed instanceof Response ? parsed : aiResponse(await aiBrief.generate(parsed.input, parsed.style));
}
