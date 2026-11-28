import "server-only";

const bodyLimit = 20 * 1024;

export function aiResponse(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function parseAiRequest<T>(request: Request, parse: (body: unknown) => T | null) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return aiResponse({ error: "此接口仅接受本站请求。" }, 403);
  }
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return aiResponse({ error: "请求格式须为 application/json。" }, 415);
  const tooLarge = () => aiResponse({ error: "请求正文过长。" }, 413);
  if (Number(request.headers.get("content-length")) > bodyLimit) return tooLarge();

  const invalid = () => aiResponse({ error: "请求字段或格式无效。" }, 400);
  const reader = request.body?.getReader();
  if (!reader) return invalid();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > bodyLimit) {
        void reader.cancel().catch(() => {});
        return tooLarge();
      }
      text += decoder.decode(value, { stream: true });
    }
    const parsed = parse(JSON.parse(text + decoder.decode()));
    return parsed ?? invalid();
  } catch {
    return invalid();
  } finally {
    reader.releaseLock();
  }
}
