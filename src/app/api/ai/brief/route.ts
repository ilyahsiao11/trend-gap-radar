import { aiBrief } from "@/lib/ai-brief";
import { aiBriefStyles, parseAiBriefStyle } from "@/lib/ai-brief-style";
import { parseAiBriefRequest, validAiTopicId } from "@/lib/ai-content";
import { aiGenerationResponse, aiResponse, parseAiRequest } from "@/lib/ai-route";
import { record } from "@/lib/client/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 40;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  if (!validAiTopicId(id)) return aiResponse({ error: "选题标识无效。" }, 400);
  if (params.get("styles") === "all") {
    const entries = await Promise.all(aiBriefStyles.map(async style => [style, (await aiBrief.read(id, style)).brief] as const));
    return aiResponse({ briefs: Object.fromEntries(entries.filter(([, brief]) => brief !== null)) });
  }
  return aiResponse(await aiBrief.read(id, parseAiBriefStyle(params.get("style"))));
}

export async function POST(request: Request) {
  const parsed = await parseAiRequest(request, value => {
    if (!record(value) || (Object.hasOwn(value, "cacheOnly") && typeof value.cacheOnly !== "boolean")) return null;
    const { cacheOnly, ...payload } = value;
    if (cacheOnly && validAiTopicId(payload.id) && Object.keys(payload).every(key => key === "id" || key === "style")) {
      return { cacheOnly: true as const, id: payload.id, style: parseAiBriefStyle(payload.style) };
    }
    const brief = parseAiBriefRequest(payload);
    if (!brief) return null;
    return cacheOnly ? { cacheOnly: true as const, id: brief.input.id, style: brief.style }
      : { cacheOnly: false as const, ...brief };
  });
  if (parsed instanceof Response) return parsed;
  return aiGenerationResponse(() => parsed.cacheOnly ? aiBrief.read(parsed.id, parsed.style)
    : aiBrief.generate(parsed.input, parsed.style, request));
}
