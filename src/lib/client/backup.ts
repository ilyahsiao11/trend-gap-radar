import { aiBriefStyles } from "../ai-brief-style";
import { libraryPrefix, readLibrary, restoreLibraryPitch, writingStatuses, type LibraryEntry } from "./library";
import { isArchived } from "./model";
import { validSavedBriefs } from "./saved-briefs";
import { record, safeUrl, validTopic } from "./validation";
import { normalizeWatchword, readWatchwords, watchwordKey, watchwordLimit } from "./watchwords";

interface Backup {
  version: 1;
  savedTopics: LibraryEntry[];
  watchwords: string[];
}

type BackupStorage = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;
interface SessionChanges {
  entries: LibraryEntry[];
  removedIds?: string[];
  words?: string[];
}

export function exportBackup(savedTopics: LibraryEntry[], watchwords: string[], date: string) {
  const backup: Backup = { version: 1, savedTopics, watchwords };
  return { filename: `trendgap-backup-${date}.json`, json: JSON.stringify(backup, null, 2) };
}

function validDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(day)) return false;
  const date = new Date(day);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

function validStamp(value: unknown): value is string {
  return typeof value === "string" && validDay(value.slice(0, 10))
    && /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/u.test(value)
    && Number.isFinite(Date.parse(value));
}

function validEntry(value: unknown): value is LibraryEntry {
  if (!record(value) || !validTopic(value.topic) || !validStamp(value.savedAt)
    || (value.updatedAt !== undefined && !validStamp(value.updatedAt))
    || typeof value.note !== "string" || !writingStatuses.some(status => value.status === status)) return false;
  const topic = value.topic;
  if (!topic.id.trim() || !topic.title.trim()
    || [topic.gapScore, topic.velocityScore, topic.heatIndex].some(score => score < 0 || score > 100)) return false;
  if (isArchived(topic)) return validDay(topic.date);
  return [topic.primaryItem, ...topic.relatedItems].every(item =>
    item.id.trim() && item.title.trim() && (item.publishedAt === null || validStamp(item.publishedAt))
    && item.points >= 0 && item.comments >= 0);
}

// Entries round-trip as JSON, including optional fields from other versions.
// Check every URL field before retaining the entry or merging any storage keys.
function validateBackupUrls(entry: unknown, index: number) {
  const pending = [entry];
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== "object") continue;
    for (const [key, value] of Object.entries(node)) {
      if (key === "url" && !safeUrl(value)) {
        throw new Error(`第 ${index + 1} 条选题含无效链接，请使用 http:// 或 https:// 开头的绝对地址。`);
      }
      if (value !== null && typeof value === "object") pending.push(value);
    }
  }
}

export function parseBackup(text: string): Backup {
  let data: unknown;
  try { data = JSON.parse(text.replace(/^\uFEFF/u, "")); }
  catch { throw new Error("无法读取 JSON，请选择有效的备份文件。"); }
  if (!record(data) || !Object.hasOwn(data, "version")) throw new Error("备份格式无效，缺少版本号。");
  if (data.version !== 1) throw new Error("备份版本不受支持，请使用版本 1 的备份。");
  if (!Array.isArray(data.savedTopics) || !Array.isArray(data.watchwords)) {
    throw new Error("备份格式无效，savedTopics 和 watchwords 必须是数组。");
  }
  const savedTopics = data.savedTopics.map((entry: unknown, index) => {
    validateBackupUrls(entry, index);
    if (record(entry) && entry.savedBriefs !== undefined && !validSavedBriefs(entry.savedBriefs)) {
      throw new Error(`第 ${index + 1} 条选题的 AI 拆解无效，请检查风格、内容与保存时间。`);
    }
    if (!validEntry(entry)) throw new Error(`第 ${index + 1} 条选题无效，请检查话题、日期、状态与备注。`);
    return { ...entry, topic: restoreLibraryPitch(entry.topic) };
  });
  const watchwords = data.watchwords.map((word: unknown, index) => {
    if (typeof word !== "string" || !normalizeWatchword(word)) throw new Error(`第 ${index + 1} 个关注词必须是非空文字。`);
    return normalizeWatchword(word);
  });
  return { version: 1, savedTopics, watchwords };
}

function preferredEntry(local: LibraryEntry | undefined, incoming: LibraryEntry) {
  if (!local) return incoming;
  const newer = Date.parse(incoming.updatedAt ?? incoming.savedAt) > Date.parse(local.updatedAt ?? local.savedAt);
  const preferred = newer ? incoming : local;
  const other = newer ? local : incoming;
  const note = !preferred.note.trim() && other.note.trim() ? other.note : preferred.note;
  let savedBriefs = preferred.savedBriefs;
  for (const style of aiBriefStyles) {
    const localBrief = local.savedBriefs?.[style];
    const incomingBrief = incoming.savedBriefs?.[style];
    const latest = incomingBrief && (!localBrief || Date.parse(incomingBrief.savedAt) > Date.parse(localBrief.savedAt))
      ? incomingBrief : localBrief;
    if (latest && latest !== savedBriefs?.[style]) savedBriefs = { ...savedBriefs, [style]: latest };
  }
  if (note === preferred.note && savedBriefs === preferred.savedBriefs) return preferred;
  return { ...preferred, note, ...(savedBriefs ? { savedBriefs } : {}) };
}

function writeChanges(storage: BackupStorage, changes: Map<string, string | null>) {
  const applied: { key: string; before: string | null; after: string | null }[] = [];
  try {
    for (const [key, after] of changes) {
      const before = storage.getItem(key);
      if (before === after) continue;
      if (after === null) storage.removeItem(key);
      else storage.setItem(key, after);
      applied.push({ key, before, after });
    }
  } catch {
    // Reverse only our own writes; a different tab may have edited a key meanwhile.
    for (const { key, before, after } of applied.reverse()) {
      if (storage.getItem(key) !== after) continue;
      if (before === null) storage.removeItem(key);
      else storage.setItem(key, before);
    }
    throw new Error("无法保存备份，请检查浏览器存储空间后重试。");
  }
}

export function restoreBackup(text: string, storage: BackupStorage, session?: SessionChanges) {
  const backup = parseBackup(text);
  let stored: LibraryEntry[];
  let words: string[];
  try {
    stored = readLibrary(storage);
    words = session?.words ?? readWatchwords(storage);
  } catch {
    throw new Error("无法读取浏览器本地数据，请检查存储权限后重试。");
  }
  const original = new Map(stored.map(entry => [entry.topic.id, entry]));
  const entries = new Map(original);
  for (const id of session?.removedIds ?? []) entries.delete(id);
  for (const entry of session?.entries ?? []) entries.set(entry.topic.id, entry);

  const changedIds = new Set<string>();
  for (const entry of backup.savedTopics) {
    const id = entry.topic.id;
    const previous = entries.get(id);
    const merged = preferredEntry(previous, entry);
    if (previous !== merged) {
      entries.set(id, merged);
      changedIds.add(id);
    }
  }

  const watchwords = [...words];
  const seen = new Set(words.map(word => normalizeWatchword(word).toLowerCase()));
  let skippedWords = 0;
  for (const word of backup.watchwords) {
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (watchwords.length < watchwordLimit) watchwords.push(word);
    else skippedWords++;
  }

  const changes = new Map<string, string | null>();
  for (const id of session?.removedIds ?? []) if (!entries.has(id)) changes.set(libraryPrefix + id, null);
  for (const [id, entry] of entries) {
    if (entry !== original.get(id)) changes.set(libraryPrefix + id, JSON.stringify(entry));
  }
  const wordCount = watchwords.length - words.length;
  if (wordCount || session?.words) changes.set(watchwordKey, JSON.stringify(watchwords));
  writeChanges(storage, changes);
  const savedTopics = [...entries.values()].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  return { savedTopics, watchwords, topicCount: changedIds.size, wordCount, skippedWords };
}
