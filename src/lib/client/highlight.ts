import { keywordAliasRanges } from "../engine/keywords";
import { findLiteral } from "./literal-match";
import { normalizeWatchword, type WatchFilter } from "./watchwords";

export interface HighlightTerms {
  literals: ReadonlyMap<string, boolean>;
  keyword: string;
}

export function highlightTerms(query: string, keyword: string, selection: WatchFilter, watchwords: readonly string[]): HighlightTerms {
  const selected = selection === "any" ? watchwords : selection ? [selection.word] : [];
  const literals = new Map<string, boolean>();
  for (const word of [...selected, keyword]) {
    const value = normalizeWatchword(word).toLowerCase();
    if (value) literals.set(value, true);
  }
  // Free text uses the same substring semantics as the search box.
  for (const term of normalizeWatchword(query).toLowerCase().split(" ")) {
    if (term) literals.set(term, false);
  }
  return { literals, keyword: normalizeWatchword(keyword).toLowerCase() };
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

// NFKC can expand a ligature or combine an accent. Store original grapheme offsets
// so the rendered text keeps its spelling, marks, emoji, and original whitespace.
function indexedText(text: string) {
  let normalized = "";
  const starts: number[] = [];
  const ends: number[] = [];
  for (const { segment, index } of graphemes.segment(text)) {
    const value = segment.normalize("NFKC").replace(/\s+/gu, " ");
    const end = index + segment.length;
    if (value === " " && normalized.endsWith(" ")) {
      ends[ends.length - 1] = end;
      continue;
    }
    normalized += value;
    for (let i = 0; i < value.toLowerCase().length; i++) {
      starts.push(index);
      ends.push(end);
    }
  }
  return { normalized: normalized.toLowerCase(), starts, ends };
}

export function splitHighlights(text: string, terms: HighlightTerms): { text: string; matched: boolean }[] {
  if (!text || !terms.literals.size) return [{ text, matched: false }];
  const { normalized, starts, ends } = indexedText(text);
  const ranges: { start: number; end: number }[] = [];
  function addRange(index: number, length: number) {
    ranges.push({ start: starts[index], end: ends[index + length - 1] });
  }
  for (const [term, wholeWord] of terms.literals) {
    for (let at = findLiteral(normalized, term, wholeWord); at >= 0; at = findLiteral(normalized, term, wholeWord, at + 1)) {
      addRange(at, term.length);
    }
  }
  if (terms.keyword) {
    for (const [at, length] of keywordAliasRanges(normalized, terms.keyword)) addRange(at, length);
  }

  const merged: typeof ranges = [];
  for (const range of ranges.sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push(range);
  }
  const parts: { text: string; matched: boolean }[] = [];
  let cursor = 0;
  for (const { start, end } of merged) {
    if (start > cursor) parts.push({ text: text.slice(cursor, start), matched: false });
    parts.push({ text: text.slice(start, end), matched: true });
    cursor = end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), matched: false });
  return parts;
}
