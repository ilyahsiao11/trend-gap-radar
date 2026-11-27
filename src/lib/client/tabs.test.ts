import { describe, expect, it } from "vitest";
import { tabLink, urlForView, viewFromUrl } from "./tabs";

const site = "https://example.test";

describe("workspace tab URLs", () => {
  it.each([
    ["feed", "featured"], ["ranking", "ranking"], ["digest", "digest"], ["library", "library"],
  ] as const)("uses the same %s destination for navigation, links and reloads", (view, tab) => {
    const target = new URL(tabLink(view), site);
    expect(target.search).toBe("?tab=" + tab);
    expect(viewFromUrl(target)).toBe(view);
    expect(urlForView(new URL(site), view)).toEqual(target);
  });

  it("migrates old hash bookmarks while giving an explicit tab precedence", () => {
    const legacy = new URL("/?ref=notes#library", site);
    expect(viewFromUrl(legacy)).toBe("library");
    expect(urlForView(legacy, viewFromUrl(legacy)).href).toBe(site + "/?ref=notes&tab=library");
    expect(viewFromUrl(new URL("/?tab=digest#ranking", site))).toBe("digest");
  });

  it("preserves unrelated query parameters and section anchors when switching tabs", () => {
    const original = new URL("/radar?label=a&label=b&tab=unknown#radar-main", site);
    expect(viewFromUrl(original)).toBe("feed");
    const target = urlForView(original, "ranking");
    expect(target.href).toBe(site + "/radar?label=a&label=b&tab=ranking#radar-main");
    expect(original.searchParams.get("tab")).toBe("unknown");
  });
});
