export const radarFeedGenerator = "TrendGap Radar";

const entities: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
};

export function escapeMarkup(value: string): string {
  // XML 1.0 excludes most C0 controls, isolated surrogates and U+FFFE/U+FFFF.
  return value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/[&<>"']/gu, character => entities[character]);
}
