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
      model: "gpt-6.2-sol", messages, response_format: { type: "json_object" }, stream: false,
      reasoning_effort: "medium", max_completion_tokens: 8000,
    });
  });

  it.each(["gpt-5-mini", "gpt-6.2-sol", "o3-mini", "o4-mini"])(
    "reserves thinking tokens above the requested output budget for %s", async model => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
      const request = createLlmClient({ fetcher, env: { ...env, OPENAI_MODEL: model } });
      await request(messages, decode, { maxTokens: 420 });
      expect(bodyFor(fetcher.mock.calls[0] as [unknown, RequestInit])).toMatchObject({
        model, reasoning_effort: "medium", max_completion_tokens: 2820,
      });
    },
  );

  it.each([
    [" NoNe ", "none", 420], ["MINIMAL", "minimal", 2820], ["LoW", "low", 2820],
    ["mEDIUM", "medium", 2820], ["High", "high", 2820], ["XHIGH", "xhigh", 2820],
  ])("honors configured effort %j as %s with a budget of %i", async (configured, effort, maxTokens) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
    const request = createLlmClient({ fetcher, env: { ...env, OPENAI_REASONING_EFFORT: configured } });
    await request(messages, decode, { maxTokens: 420 });
    expect(bodyFor(fetcher.mock.calls[0] as [unknown, RequestInit])).toMatchObject({
      reasoning_effort: effort, max_completion_tokens: maxTokens,
    });
  });

  it("ignores invalid effort values and uses the reasoning model default", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
    const request = createLlmClient({ fetcher, env: { ...env, OPENAI_REASONING_EFFORT: "medium-high" } });
    await request(messages, decode, { maxTokens: 420 });
    expect(bodyFor(fetcher.mock.calls[0] as [unknown, RequestInit])).toMatchObject({
      reasoning_effort: "medium", max_completion_tokens: 2820,
    });
  });

  it.each([
    ["gpt-4o-mini", undefined], ["gpt-4.1-mini", "medium-high"],
  ])("keeps legacy model %s compatible without a valid explicit override", async (model, effort) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
    const request = createLlmClient({ fetcher, env: { ...env, OPENAI_MODEL: model, OPENAI_REASONING_EFFORT: effort } });
    await request(messages, decode, { maxTokens: 420 });
    const body = bodyFor(fetcher.mock.calls[0] as [unknown, RequestInit]);
    expect(body).toMatchObject({ model, max_completion_tokens: 420 });
    expect(body).not.toHaveProperty("reasoning_effort");
  });

  it("honors explicit effort for a custom model that is not recognized by name", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(completion());
    const request = createLlmClient({ fetcher, env: {
      ...env, OPENAI_MODEL: "custom-reasoning-model", OPENAI_REASONING_EFFORT: "HIGH",
    } });
    await request(messages, decode, { maxTokens: 420 });
    expect(bodyFor(fetcher.mock.calls[0] as [unknown, RequestInit])).toMatchObject({
      model: "custom-reasoning-model", reasoning_effort: "high", max_completion_tokens: 2820,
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
    const fallback = bodyFor(fetcher.mock.calls[1] as [unknown, RequestInit]);
    expect(fallback).toMatchObject({
      model: "deepseek-v4-pro", messages, response_format: { type: "json_object" }, max_tokens: 8000,
    });
    expect(fallback).not.toHaveProperty("reasoning_effort");
    expect(fallback).not.toHaveProperty("max_completion_tokens");
  });

  it.each([
    { override: undefined, model: "deepseek-v4-pro", maxTokens: 420, expected: 2820 },
    { override: "deepseek-v4-pro", model: "deepseek-v4-pro", maxTokens: 7000, expected: 8000 },
    { override: "deepseek-reasoner", model: "deepseek-reasoner", maxTokens: 420, expected: 2820 },
    { override: "deepseek-v4-pro-preview", model: "deepseek-v4-pro-preview", maxTokens: 420, expected: 2820 },
    { override: "deepseek-flash", model: "deepseek-flash", maxTokens: 420, expected: 420 },
    { override: "deepseek-chat", model: "deepseek-chat", maxTokens: 420, expected: 420 },
  ])("sends DeepSeek $model a budget of $expected for $maxTokens output tokens", async ({ override, model, maxTokens, expected }) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      choices: [{ message: { content: '{"titleZh":"你好"}', reasoning_content: "This is not the JSON answer." }, finish_reason: "stop" }],
      usage: { completion_tokens: 1212, completion_tokens_details: { reasoning_tokens: 1200 } },
    }));
    const request = createLlmClient({
      fetcher, env: { DEEPSEEK_API_KEY: "test-deepseek", DEEPSEEK_MODEL: override, OPENAI_REASONING_EFFORT: "high" },
    });
    await expect(request(messages, decode, { maxTokens })).resolves.toEqual({ value: "你好", provider: "deepseek" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe(deepseekUrl);
    const body = bodyFor(fetcher.mock.calls[0] as [unknown, RequestInit]);
    expect(body).toMatchObject({ model, messages, response_format: { type: "json_object" }, max_tokens: expected });
    expect(body).not.toHaveProperty("reasoning_effort");
    expect(body).not.toHaveProperty("max_completion_tokens");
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

  it.each([
    { variant: "the provider defaults", openai: 22_000, deepseek: 18_000, timeoutPerProviderMs: undefined },
    { variant: "a caller override", openai: 5_000, deepseek: 5_000, timeoutPerProviderMs: 5_000 },
  ])("gives each provider a fresh timeout with $variant", async ({ openai, deepseek, timeoutPerProviderMs }) => {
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
    const pending = createLlmClient({ fetcher, env })(messages, decode, { timeoutPerProviderMs });
    await vi.advanceTimersByTimeAsync(openai - 1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ value: "你好", provider: "deepseek" });
    expect(timeout.mock.calls).toEqual([[openai], [deepseek]]);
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
