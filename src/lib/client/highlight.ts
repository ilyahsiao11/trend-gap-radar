import { keywordAliasRanges } from "../engine/keywords";
import { findLiteral, normalizeSearchText, searchTerms } from "./literal-match";
import type { WatchFilter } from "./watchwords";

export interface HighlightTerms {
  literals: ReadonlyMap<string, boolean>;
  keyword: string;
}

export function highlightTerms(query: string, keyword: string, selection: WatchFilter, watchwords: readonly string[]): HighlightTerms {
  const selected = selection === "any" ? watchwords : selection ? [selection.word] : [];
  const literals = new Map<string, boolean>();
  for (const word of [...selected, keyword]) {
    const value = normalizeSearchText(word);
    if (value) literals.set(value, true);
  }
  // Free text uses the same substring semantics as the search box.
  for (const term of searchTerms(query)) literals.set(term, false);
  return { literals, keyword: normalizeSearchText(keyword) };
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

// NFKC can split one original grapheme (ﬃ → ffi) or combine several (ㄱㅏ → 가).
// Both forms have the same decomposed length, letting matches retain their source spans.
function indexedText(text: string) {
  const compatible = text.normalize("NFKC");
  const origins: { start: number; end: number }[] = [];
  if (compatible !== text) {
    for (const { segment, index } of graphemes.segment(text)) {
      const origin = { start: index, end: index + segment.length };
      const length = segment.normalize("NFKD").length;
      for (let i = 0; i < length; i++) origins.push(origin);
    }
  }

  let normalized = "";
  let decomposedOffset = 0;
  const starts: number[] = [];
  const ends: number[] = [];
  for (const { segment, index } of graphemes.segment(compatible)) {
    let start = index;
    let end = index + segment.length;
    if (origins.length) {
      start = origins[decomposedOffset].start;
      decomposedOffset += segment.normalize("NFD").length;
      end = origins[decomposedOffset - 1].end;
    }
    const value = segment.replace(/\s+/gu, " ");
    if (value === " " && normalized.endsWith(" ")) {
      ends[ends.length - 1] = end;
      continue;
    }
    normalized += value;
    for (let i = 0; i < value.toLowerCase().length; i++) {
      starts.push(start);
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
    if (last && range.start < last.end) last.end = Math.max(last.end, range.end);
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
