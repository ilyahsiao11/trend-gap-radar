import { afterEach, describe, expect, it, vi } from "vitest";
import { createLlmClient, llmHealth, type ChatMessage } from "./llm";

const messages: ChatMessage[] = [{ role: "system", content: "Return JSON." }, { role: "user", content: "Hello" }];
const env = { OPENAI_API_KEY: "test-openai", DEEPSEEK_API_KEY: "test-deepseek" };
const openaiUrl = "https://api.openai.com/v1/chat/completions";
const deepseekUrl = "https://api.deepseek.com/v1/chat/completions";
const completion = (content: unknown = '{"titleZh":"你好"}') => Response.json({ choices: [{ message: { content } }] });
const decode = (value: unknown) => value && typeof value === "object" && "titleZh" in value
  && typeof value.titleZh === "string" ? value.titleZh : null;
const bodyFor = (entry: [unknown, RequestInit]) => JSON.parse(String(entry[1].body));

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("model transport", () => {
  it("calls OpenAI first and requests JSON without calling DeepSeek after success", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
    const request = createLlmClient({ fetcher, env });
    await expect(request(messages, decode)).resolves.toEqual({ value: "你好", provider: "openai" });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(openaiUrl, expect.objectContaining({
      method: "POST", redirect: "error", cache: "no-store", signal: expect.any(AbortSignal),
      headers: expect.objectContaining({ Authorization: "Bearer test-openai", Accept: "application/json" }),
    }));
    expect(bodyFor(fetcher.mock.calls[0] as [unknown, RequestInit])).toMatchObject({
      model: "gpt-4o-mini", messages, response_format: { type: "json_object" }, stream: false,
      max_completion_tokens: 6000,
    });
  });

  it.each([
    [429, "rate_limit_exceeded"], [429, "insufficient_quota"], [401, "invalid_api_key"],
    [402, "payment_required"], [500, "server_error"], [503, "overloaded"],
  ])("fails over from OpenAI HTTP %i with %s", async (status, code) => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ error: { code } }, { status }))
      .mockResolvedValueOnce(completion());
    await expect(createLlmClient({ fetcher, env })(messages, decode)).resolves.toEqual({ value: "你好", provider: "deepseek" });
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([openaiUrl, deepseekUrl]);
    expect(fetcher.mock.calls[1][1]?.headers).toMatchObject({ Authorization: "Bearer test-deepseek" });
    expect(bodyFor(fetcher.mock.calls[1] as [unknown, RequestInit])).toMatchObject({
      model: "deepseek-chat", messages, response_format: { type: "json_object" }, max_tokens: 6000,
    });
  });

  it.each([401, 402, 429])("skips a persistent OpenAI %i failure for ten minutes before probing it again", async status => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ error: { code: "insufficient_quota" } }, { status }))
      .mockImplementation(async () => completion());
    let time = 1000;
    const request = createLlmClient({ fetcher, env, now: () => time });
    expect((await request(messages, decode))?.provider).toBe("deepseek");
    time += 10 * 60 * 1000 - 1;
    expect((await request(messages, decode))?.provider).toBe("deepseek");
    time++;
    expect((await request(messages, decode))?.provider).toBe("openai");
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([openaiUrl, deepseekUrl, deepseekUrl, openaiUrl]);
  });

  it("retries OpenAI on the next request after ordinary throttling", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ error: { code: "rate_limit_exceeded" } }, { status: 429 }))
      .mockImplementation(async () => completion());
    const request = createLlmClient({ fetcher, env });
    expect((await request(messages, decode))?.provider).toBe("deepseek");
    expect((await request(messages, decode))?.provider).toBe("openai");
  });

  it("aborts the first provider on its deadline and gives DeepSeek a fresh timeout", async () => {
    vi.useFakeTimers();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(ms => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("Timeout", "TimeoutError")), ms);
      return controller.signal;
    });
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce(async (_url, init) => new Promise<Response>((_, reject) => {
        const signal = init!.signal!;
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      }))
      .mockResolvedValueOnce(completion());
    const pending = createLlmClient({ fetcher, env })(messages, decode);
    await vi.advanceTimersByTimeAsync(11_999);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ value: "你好", provider: "deepseek" });
    expect(timeout.mock.calls).toEqual([[12_000], [12_000]]);
    expect(fetcher.mock.calls.map(([, init]) => init?.signal?.aborted)).toEqual([true, false]);
  });

  it.each(["", "{", '{"noTranslation":"无效"}', null])("fails over after malformed model content %j", async bad => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(completion(bad)).mockResolvedValueOnce(completion());
    await expect(createLlmClient({ fetcher, env })(messages, decode)).resolves.toMatchObject({ provider: "deepseek" });
  });

  it("treats a quota error reported in a 200 envelope as a persistent provider failure", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ error: { type: "insufficient_quota" } }))
      .mockImplementation(async () => completion());
    const request = createLlmClient({ fetcher, env });
    expect((await request(messages, decode))?.provider).toBe("deepseek");
    expect((await request(messages, decode))?.provider).toBe("deepseek");
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([openaiUrl, deepseekUrl, deepseekUrl]);
  });

  it("does not call any provider without credentials and returns a safe null when both fail", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("private provider data"))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(createLlmClient({ fetcher, env: {} })(messages, decode)).resolves.toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    await expect(createLlmClient({ fetcher, env })(messages, decode)).resolves.toBeNull();
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([openaiUrl, deepseekUrl]);
  });

  it("honors custom configuration and isolates credential status from other details", async () => {
    const customEnv = { DEEPSEEK_API_KEY: " private-test ", DEEPSEEK_BASE_URL: "http://localhost:3047/custom/v1/",
      DEEPSEEK_MODEL: "compat-translation", OPENAI_API_KEY: " " };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
    await expect(createLlmClient({ fetcher, env: customEnv })(messages, decode)).resolves.toMatchObject({ provider: "deepseek" });
    expect(fetcher.mock.calls[0][0]).toBe("http://localhost:3047/custom/v1/chat/completions");
    expect(bodyFor(fetcher.mock.calls[0] as [unknown, RequestInit]).model).toBe("compat-translation");
    expect(llmHealth(customEnv)).toEqual({ openaiConfigured: false, deepseekConfigured: true });
  });

  it.each(["javascript:alert(1)", "https://user:secret@example.com/v1", "http://public.example/v1"])(
    "keeps credentials off unsafe custom endpoints (%s)", async base => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
      const request = createLlmClient({ fetcher, env: { ...env, OPENAI_BASE_URL: base } });
      await expect(request(messages, decode)).resolves.toMatchObject({ provider: "deepseek" });
      expect(fetcher.mock.calls.map(([url]) => url)).toEqual([deepseekUrl]);
    },
  );
});
