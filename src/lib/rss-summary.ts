// Match the whole navigation pair. A sentence ending in "discussion", "link" or "comments"
// can be the story itself; a lone Comments label needs a line, separator or sentence boundary.
const discussionFooter = /(?:^|[|·]\s*|(?<=\s))discussion\s*[|·]\s*link$/iu;
const commentsFooter = /(?:^|[\r\n|·]|(?<=[.!?。！？…])(?=\s))[^\S\r\n]*comments$/iu;

export function stripRssFooter(text: string): string {
  return text.trimEnd().replace(commentsFooter, "").trimEnd().replace(discussionFooter, "").trimEnd();
}
