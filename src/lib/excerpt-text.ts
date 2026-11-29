const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const trailingWord = /\s+[\p{Script=Latin}\p{N}][\p{Script=Latin}\p{N}'’]*$/u;

export function clipExcerptText(text: string, limit: number) {
  if (text.length <= limit) return text;
  const cutoff = limit - 1;
  const last = graphemes.segment(text).containing(cutoff);
  const end = last?.index ?? cutoff;

  const clipped = text.slice(0, end);
  const incompleteWord = /^[\p{Script=Latin}\p{N}'’]/u.test(text.slice(end)) ? trailingWord.exec(clipped) : null;
  return (incompleteWord && incompleteWord.index >= end * 0.8 ? clipped.slice(0, incompleteWord.index) : clipped).trimEnd() + "…";
}
