import type { GapType } from "../types";
import type { LibraryEntry, WritingStatus } from "./library";
import { matchesSearchTerms, searchTerms } from "./literal-match";

export type LibraryFilter = WritingStatus | "all" | "withNotes";

export function nextLibraryFilter(current: LibraryFilter, selected: LibraryFilter): LibraryFilter {
  return current === selected ? "all" : selected;
}

export function hasLibraryNote(note: string) {
  return note.trim().length > 0;
}

export function filterLibrary(
  entries: readonly LibraryEntry[], type: GapType | "all", filter: LibraryFilter, query = "", editingId?: string,
) {
  const terms = searchTerms(query);
  return entries.filter(({ topic, note, status }) => {
    if (type !== "all" && topic.gapType !== type) return false;
    if (filter !== "all" && filter !== "withNotes" && status !== filter) return false;
    // Saving each keystroke must keep the editor mounted until the user leaves it.
    if (topic.id === editingId) return true;
    if (filter === "withNotes" && !hasLibraryNote(note)) return false;
    return !terms.length || matchesSearchTerms([topic.title, topic.gapReason, note], terms);
  });
}
