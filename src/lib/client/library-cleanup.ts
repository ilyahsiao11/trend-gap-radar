import { libraryPrefix, parseEntry, type LibraryEntry } from "./library";

type CleanupStorage = Pick<Storage, "getItem" | "removeItem">;

export function clearPublishedEntries(
  storage: CleanupStorage,
  entries: readonly LibraryEntry[],
  confirmedIds: readonly string[],
  unsaved: ReadonlySet<string>,
) {
  const confirmed = new Set(confirmedIds);
  const removedIds: string[] = [];
  let failedCount = 0;
  const remaining: LibraryEntry[] = [];

  for (const entry of entries) {
    const id = entry.topic.id;
    if (!confirmed.has(id) || entry.status !== "published") {
      remaining.push(entry);
      continue;
    }
    try {
      const key = libraryPrefix + id;
      const raw = storage.getItem(key);
      if (raw === null) {
        // Another tab may have removed it, or this entry only existed in this tab.
        if (unsaved.has(id)) removedIds.push(id);
        continue;
      }
      const stored = parseEntry(raw, id);
      if (stored?.status === "published") {
        storage.removeItem(key);
        removedIds.push(id);
        continue;
      }
      if (stored && !unsaved.has(id)) {
        // A status change can reach storage before this tab receives its event.
        remaining.push(stored);
        continue;
      }
    } catch {
      // Keep the entry so a failed read or removal can be retried.
    }
    remaining.push(entry);
    failedCount++;
  }
  return { entries: remaining, removedIds, failedCount };
}
