import { sources } from "../../config/sources";
import { aiBriefStyleLabels, aiBriefStyles } from "../ai-brief-style";
import type { GapType, SourceId } from "../types";
import type { TopicTranslationLookup } from "../translation-shared";
import type { LibraryEntry, WritingStatus } from "./library";
import { matchesSearchTerms, searchTerms } from "./literal-match";

export type LibraryFilter = WritingStatus | "all" | "withNotes";

export function nextLibraryFilter(current: LibraryFilter, selected: LibraryFilter): LibraryFilter {
  return current === selected ? "all" : selected;
}

export function hasLibraryNote(note: string) {
  return note.trim().length > 0;
}

export function libraryEntriesFrom(entries: readonly LibraryEntry[], source: SourceId | null) {
  return source ? entries.filter(({ topic }) => topic.sourceIds.includes(source)) : entries;
}

export function libraryReadingSequence(displayed: readonly LibraryEntry[]) {
  return displayed.map(entry => entry.topic);
}

export function librarySourceOptions(entries: readonly LibraryEntry[]) {
  const counts = new Map<SourceId, number>();
  for (const { topic } of entries) {
    for (const id of new Set(topic.sourceIds)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return Object.values(sources).flatMap(({ id, name }) => {
    const count = counts.get(id);
    return count ? [{ id, name, count }] : [];
  });
}

export function filterLibrary(
  entries: readonly LibraryEntry[], type: GapType | "all", filter: LibraryFilter, query = "", editingId?: string,
  lookupTranslation?: TopicTranslationLookup,
) {
  const terms = searchTerms(query);
  return entries.filter(({ topic, note, status, savedBriefs }) => {
    if (type !== "all" && topic.gapType !== type) return false;
    if (filter !== "all" && filter !== "withNotes" && status !== filter) return false;
    // Saving each keystroke must keep the editor mounted until the user leaves it.
    if (topic.id === editingId) return true;
    if (filter === "withNotes" && !hasLibraryNote(note)) return false;
    if (!terms.length) return true;
    const translation = lookupTranslation?.(topic);
    const briefText = savedBriefs ? aiBriefStyles.flatMap(style => {
      const saved = savedBriefs[style];
      if (!saved) return [];
      const { titles, angle, outline, factChecks } = saved.brief;
      return [aiBriefStyleLabels[style], ...titles, angle, ...outline, ...factChecks];
    }) : [];
    return matchesSearchTerms([topic.title, topic.gapReason, note, translation?.titleZh ?? "", translation?.summaryZh ?? "", ...briefText], terms);
  });
}
