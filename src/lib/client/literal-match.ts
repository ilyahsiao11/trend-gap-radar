const asciiAlphanumeric = /[a-z0-9]/u;

export function normalizeSearchText(text: string) {
  return text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}

export function searchTerms(query: string): string[] {
  const normalized = normalizeSearchText(query);
  return normalized ? [...new Set(normalized.split(" "))] : [];
}

export function matchesSearchTerms(fields: readonly string[], terms: readonly string[]) {
  const text = normalizeSearchText(fields.join(" "));
  return terms.every(term => findLiteral(text, term, false) >= 0);
}

/** Offsets in normalized, lower-case text. Chinese and punctuation can adjoin a Latin term. */
export function findLiteral(text: string, term: string, wholeWord: boolean, from = 0): number {
  if (!term) return -1;
  for (let at = text.indexOf(term, from); at !== -1; at = text.indexOf(term, at + 1)) {
    if (!wholeWord) return at;
    const insideStart = asciiAlphanumeric.test(term[0]) && asciiAlphanumeric.test(text.charAt(at - 1));
    const insideEnd = asciiAlphanumeric.test(term[term.length - 1]) && asciiAlphanumeric.test(text.charAt(at + term.length));
    if (!insideStart && !insideEnd) return at;
  }
  return -1;
}
