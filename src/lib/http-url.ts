/** Resolve a feed-relative link only when its caller supplies a feed base. */
export function httpUrl(value: unknown, base?: string): string | undefined {
  if (typeof value !== "string" || !value.trim()) return;
  try {
    const url = new URL(value, base);
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  } catch {
    // Malformed URLs have no navigable destination.
  }
}
