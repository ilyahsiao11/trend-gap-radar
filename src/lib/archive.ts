import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { mergeDailyDigests, restoreDigest, type DailyDigest } from "./engine/reports";
import { validDigestEditorial, validDigestTopic } from "./client/validation";
import type { TopicCluster } from "./types";

const dayFile = /^\d{4}-\d{2}-\d{2}\.json$/;
const historyLimit = 30;
const gapTypes = ["tutorial", "alternative", "pain_point", "deep_dive"] as const;

export function createDigestArchive(directory: string) {
  const memory = new Map<string, DailyDigest>();

  async function readDay(date: string) {
    const cached = memory.get(date);
    if (cached) return cached;
    try {
      const digest = JSON.parse(await readFile(join(directory, date + ".json"), "utf8")) as DailyDigest;
      if (digest?.date === date && typeof digest.markdown === "string"
        && (digest.topTrend === null || validDigestTopic(digest.topTrend))
        && gapTypes.every(type => Array.isArray(digest.topGaps?.[type]) && digest.topGaps[type].every(validDigestTopic))) {
        const { editorial, ...report } = digest;
        return restoreDigest(validDigestEditorial(editorial) ? digest : report);
      }
    } catch {
      // Skip a missing or unreadable archive entry.
    }
  }

  return async (current: DailyDigest, record: boolean, observations: readonly TopicCluster[] = [], replaced?: ReadonlySet<string>) => {
    let archiveStorage: "disk" | "memory" = "disk";
    const previous = await readDay(current.date);
    const digest = previous && record ? mergeDailyDigests(previous, current, observations, replaced) : previous ?? current;
    if (record) {
      memory.set(digest.date, digest);
      while (memory.size > historyLimit) memory.delete([...memory.keys()].sort()[0]);
      try {
        await mkdir(directory, { recursive: true });
        const destination = join(directory, digest.date + ".json");
        const temporary = destination + "." + randomUUID() + ".tmp";
        await writeFile(temporary, JSON.stringify(digest), "utf8");
        await rename(temporary, destination);
      } catch {
        archiveStorage = "memory";
      }
    }

    const dates = new Set(memory.keys());
    try {
      for (const name of await readdir(directory)) {
        if (dayFile.test(name)) dates.add(name.slice(0, -5));
      }
    } catch {
      archiveStorage = "memory";
    }
    const recent = [...dates].sort().reverse().slice(0, historyLimit);
    const days = await Promise.all(recent.map(readDay));
    return {
      dailyDigest: digest,
      dailyDigests: days.filter((day): day is DailyDigest => day !== undefined),
      archiveStorage,
    };
  };
}
