import "server-only";

export type LlmProvider = "openai" | "deepseek";
export type ChatMessage = { role: "system" | "user"; content: string };

const quotaCooldownMs = 10 * 60 * 1000;
const providerTimeoutMs = 22_000;
const maxOutputTokens = 6000;
const reasoningTokenHeadroom = 2400;
const maxReasoningCompletionTokens = 8000;
const reasoningEfforts = ["none", "minimal", "low", "medium", "high", "xhigh"] as const;
const openAiReasoningModel = /^(?:gpt-[56](?=[.-]|$)|o[34](?=-|$))/iu;
const deepSeekReasoningModel = /^deepseek-(?:flash|v4-pro|reasoner)(?:-|$)/iu;

const providers = [
  { id: "openai", key: "OPENAI_API_KEY", base: "OPENAI_BASE_URL", model: "OPENAI_MODEL",
    defaultBase: "https://api.openai.com/v1", defaultModel: "gpt-6.2-sol", timeoutMs: providerTimeoutMs },
  { id: "deepseek", key: "DEEPSEEK_API_KEY", base: "DEEPSEEK_BASE_URL", model: "DEEPSEEK_MODEL",
    defaultBase: "https://api.deepseek.com/v1", defaultModel: "deepseek-flash", timeoutMs: 18_000 },
] as const;

type Env = Readonly<Record<string, string | undefined>>;
type Options = { fetcher?: typeof fetch; env?: Env; now?: () => number; timeoutMs?: number };
type CompletionOptions = { maxTokens?: number; signal?: AbortSignal; timeoutPerProviderMs?: number; beforeRequest?: () => void };

function reasoningCompletionTokens(maxTokens: number) {
  return Math.min(maxReasoningCompletionTokens, maxTokens + reasoningTokenHeadroom);
}

function openAiCompletionOptions(model: string, maxTokens: number, env: Env) {
  const configured = env.OPENAI_REASONING_EFFORT?.trim().toLowerCase();
  const effort = reasoningEfforts.find(value => value === configured)
    ?? (openAiReasoningModel.test(model) ? "medium" : undefined);
  const completionTokens = effort && effort !== "none"
    ? reasoningCompletionTokens(maxTokens)
    : maxTokens;
  return {
    max_completion_tokens: completionTokens,
    ...(effort ? { reasoning_effort: effort } : {}),
  };
}

function completionUrl(base: string) {
  try {
    const url = new URL(base);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash
      || !(url.protocol === "https:" || (local && url.protocol === "http:"))) return null;
    url.pathname = url.pathname.replace(/\/+$/u, "") + "/chat/completions";
    return url.href;
  } catch {
    return null;
  }
}

export function llmHealth(env: Env = process.env) {
  return {
    openaiConfigured: Boolean(env.OPENAI_API_KEY?.trim()),
    deepseekConfigured: Boolean(env.DEEPSEEK_API_KEY?.trim()),
  };
}

export function createLlmClient({ fetcher, env = process.env, now = Date.now, timeoutMs }: Options = {}) {
  const coolingUntil = new Map<LlmProvider, number>();

  return async function requestJson<T>(
    messages: readonly ChatMessage[], parse: (json: unknown) => T | null,
    { maxTokens = maxOutputTokens, signal: deadline, timeoutPerProviderMs = timeoutMs, beforeRequest }: CompletionOptions = {},
  ) {
    for (const provider of providers) {
      if (deadline?.aborted) return null;
      const apiKey = env[provider.key]?.trim();
      if (!apiKey || (coolingUntil.get(provider.id) ?? 0) > now()) continue;
      const url = completionUrl(env[provider.base]?.trim() || provider.defaultBase);
      if (!url) continue;
      beforeRequest?.();

      try {
        const timeout = AbortSignal.timeout(timeoutPerProviderMs ?? provider.timeoutMs);
        const signal = deadline ? AbortSignal.any([deadline, timeout]) : timeout;
        const model = env[provider.model]?.trim() || provider.defaultModel;
        const response = await (fetcher ?? fetch)(url, {
          method: "POST", cache: "no-store", redirect: "error", signal,
          headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            model,
            messages, response_format: { type: "json_object" }, stream: false,
            ...(provider.id === "openai" ? openAiCompletionOptions(model, maxTokens, env)
              : { max_tokens: deepSeekReasoningModel.test(model) ? reasoningCompletionTokens(maxTokens) : maxTokens }),
          }),
        });
        if (response.status === 401 || response.status === 402) {
          coolingUntil.set(provider.id, now() + quotaCooldownMs);
          void response.body?.cancel().catch(() => {});
          continue;
        }

        const body = await response.text();
        signal.throwIfAborted();
        if (!response.ok) {
          if (body.includes("insufficient_quota")) coolingUntil.set(provider.id, now() + quotaCooldownMs);
          continue;
        }
        const payload = JSON.parse(body);
        if (payload?.error?.code === "insufficient_quota" || payload?.error?.type === "insufficient_quota") {
          coolingUntil.set(provider.id, now() + quotaCooldownMs);
          continue;
        }
        const choice = payload?.choices?.[0];
        const content: unknown = choice?.message?.content;
        if (choice?.finish_reason === "length" || choice?.finish_reason === "content_filter"
          || typeof content !== "string" || !content.trim()) continue;
        const value = parse(JSON.parse(content));
        if (value !== null) return { provider: provider.id, value };
      } catch {
        // Provider responses and failures may contain sensitive information.
        // Keep them out of diagnostics and continue with the next channel.
      }
    }
    return null;
  };
}

export const requestLlmJson = createLlmClient();
