import "server-only";

import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { record } from "./client/validation";
import type { LlmProvider } from "./llm";
import { RateLimitError } from "./rate-limit";

export function aiCachePath(file: string) {
  const directory = process.env.RADAR_ARCHIVE_DIR ?? (process.env.VERCEL === "1"
    ? join(tmpdir(), "trend-gap-radar") : join(process.cwd(), ".radar-data"));
  return join(directory, file);
}

type Generated<T> = { value: T; provider: LlmProvider };
type Cached<T> = { value: T; provider: "cache" };
type Artifact<T> = Generated<T> | Cached<T> | null;

export function createAiArtifactCache<T>(file: string | null, parseEntry: (value: unknown) => T | null,
  expired?: (value: T) => boolean,
) {
  const entries = new Map<string, T>();
  const inFlight = new Map<string, { client?: string; result: Promise<Artifact<T>> }>();
  let ready: Promise<void> | undefined;
  let writes = Promise.resolve();

  async function read() {
    if (!file) return;
    try {
      const data: unknown = JSON.parse(await readFile(file, "utf8"));
      if (!record(data) || data.version !== 1 || !record(data.entries)) return;
      for (const [key, raw] of Object.entries(data.entries)) {
        const value = parseEntry(raw);
        if (value !== null && !expired?.(value)) entries.set(key, value);
      }
    } catch {
      // A missing, corrupt, or unavailable file leaves the in-memory path usable.
    }
  }

  async function get(key: string): Promise<Cached<T> | null> {
    ready ??= read();
    await ready;
    const value = entries.get(key);
    if (value === undefined) return null;
    if (expired?.(value)) {
      entries.delete(key);
      return null;
    }
    return { value, provider: "cache" };
  }

  function persist(): Promise<void> {
    if (!file) return Promise.resolve();
    const path = file;
    writes = writes.then(async () => {
      const temporary = path + "." + randomUUID() + ".tmp";
      try {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(temporary, JSON.stringify({ version: 1, entries: Object.fromEntries(entries) }), { flag: "wx" });
        await rename(temporary, path);
      } catch {
        await unlink(temporary).catch(() => {});
      }
    });
    return writes;
  }

  async function generate(key: string, produce: () => Promise<Artifact<T>>, force = false, client?: string): Promise<Artifact<T>> {
    for (;;) {
      const cached = await get(key);
      if (cached && !force) return cached;
      const pending = inFlight.get(key);
      if (pending) {
        try {
          return await pending.result;
        } catch (error) {
          // A waiting client can still produce the artifact under its own quota.
          if (!(error instanceof RateLimitError) || client === pending.client) throw error;
          continue;
        }
      }
      if (inFlight.size >= 3) return null;
      const result = Promise.resolve().then(produce).then(async generated => {
        if (generated) {
          if (expired) for (const [id, value] of entries) if (expired(value)) entries.delete(id);
          entries.set(key, generated.value);
          await persist();
        }
        return generated;
      }).catch(error => {
        if (error instanceof RateLimitError) throw error;
        return null;
      }).finally(() => inFlight.delete(key));
      inFlight.set(key, { client, result });
      return result;
    }
  }
  return { get, generate };
}
