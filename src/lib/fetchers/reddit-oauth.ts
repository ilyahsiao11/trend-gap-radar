import { row } from "./json-item";

export interface RedditCredentials {
  clientId: string;
  clientSecret: string;
}

type Token = { value: string; refreshAt: number };
type Client = {
  credentials: RedditCredentials;
  token?: Token;
  pending?: Promise<Token>;
};

const clients = new WeakMap<typeof fetch, Client>();

export function getRedditCredentials(): RedditCredentials | undefined {
  const clientId = process.env.REDDIT_CLIENT_ID?.trim();
  const clientSecret = process.env.REDDIT_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

export function redditOAuthUserAgent() {
  const configured = process.env.REDDIT_USER_AGENT?.trim();
  return configured && /^[\x20-\x7e]{1,300}$/u.test(configured)
    ? configured
    : "web:trend-gap-radar:v1.0 (public feed reader)";
}

async function requestToken(fetcher: typeof fetch, { clientId, clientSecret }: RedditCredentials, signal: AbortSignal): Promise<Token> {
  const startedAt = Date.now();
  const authorization = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  let response: Response;
  try {
    response = await fetcher("https://www.reddit.com/api/v1/access_token", {
      method: "POST",
      body: new URLSearchParams({ grant_type: "client_credentials" }),
      cache: "no-store",
      redirect: "error",
      signal,
      headers: {
        Accept: "application/json",
        Authorization: `Basic ${authorization}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": redditOAuthUserAgent(),
      },
    });
  } catch {
    signal.throwIfAborted();
    throw new Error("Reddit OAuth token request failed");
  }
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw new Error(`Reddit OAuth token HTTP ${response.status}`);
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    signal.throwIfAborted();
    throw new Error("Invalid Reddit OAuth token response");
  }
  signal.throwIfAborted();
  const { access_token: value, expires_in: seconds, token_type: type } = row(data);
  if (typeof value !== "string" || !/^[A-Za-z0-9._~+/-]+=*$/u.test(value)
    || typeof type !== "string" || type.toLowerCase() !== "bearer"
    || typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) {
    throw new Error("Invalid Reddit OAuth token response");
  }
  const lifetime = Math.min(seconds, 86_400) * 1000;
  return { value, refreshAt: startedAt + lifetime - Math.min(30_000, lifetime / 10) };
}

function awaitToken(pending: Promise<Token>, signal: AbortSignal) {
  return new Promise<Token>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    void pending.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

export async function getRedditAccessToken(fetcher: typeof fetch, credentials: RedditCredentials, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  const cached = clients.get(fetcher);
  const client: Client = cached?.credentials.clientId === credentials.clientId && cached.credentials.clientSecret === credentials.clientSecret
    ? cached
    : { credentials };
  clients.set(fetcher, client);
  if (client.token && client.token.refreshAt > Date.now()) return client.token.value;
  // Radar refreshes share one token exchange. Each caller can stop waiting at its own timeout.
  client.pending ??= requestToken(fetcher, credentials, signal)
    .then(token => {
      client.token = token;
      return token;
    })
    .finally(() => { client.pending = undefined; });
  return (await awaitToken(client.pending, signal)).value;
}

export function invalidateRedditAccessToken(fetcher: typeof fetch, token: string) {
  const client = clients.get(fetcher);
  if (client?.token?.value === token) client.token = undefined;
}
