// Match the whole navigation pair. A sentence ending in "discussion", "link" or "comments"
// can be the story itself; a lone Comments label needs a line, separator or sentence boundary.
const discussionFooter = /(?:^|[|·]\s*|(?<=\s))discussion\s*[|·]\s*link$/iu;
const commentsFooter = /(?:^|[\r\n|·]|(?<=[.!?。！？…])(?=\s))[^\S\r\n]*comments$/iu;
const readMoreFooter = /(?:^|(?<=[\s。！？.!?…]))\s*(?:>\s*)?(\.{3}|…)?\s*查看全文$/u;

export function stripRssFooter(text: string): string {
  const clean = text.trimEnd().replace(commentsFooter, "").trimEnd().replace(discussionFooter, "").trimEnd();
  const readMore = readMoreFooter.exec(clean);
  if (!readMore) return clean;
  const body = clean.slice(0, readMore.index).trimEnd();
  return readMore[1] && body && !/[。！？.!?…]$/u.test(body) ? body + "…" : body;
}
