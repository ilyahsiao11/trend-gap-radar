import { describe, expect, it } from "vitest";
import { autoRefreshKey, hidePublishedKey, readHidePublished, writeHidePublished } from "./preferences";

describe("hide published preference", () => {
  it("defaults to off for missing and malformed values", () => {
    for (const value of [null, "0", "true", "unexpected"]) {
      expect(readHidePublished({ getItem: () => value })).toBe(false);
    }
  });

  it("restores explicit opt-in and opt-out without changing automatic refresh", () => {
    const entries = new Map([[autoRefreshKey, "1"]]);
    const storage = {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
    };
    expect(readHidePublished(storage)).toBe(false);
    writeHidePublished(true, storage);
    expect(entries.get(hidePublishedKey)).toBe("1");
    expect(readHidePublished(storage)).toBe(true);
    writeHidePublished(false, storage);
    expect(readHidePublished(storage)).toBe(false);
    expect(entries.get(autoRefreshKey)).toBe("1");
  });

  it("tolerates privacy-mode read errors and write quota errors", () => {
    expect(readHidePublished({ getItem() { throw new Error("SecurityError"); } })).toBe(false);
    expect(() => writeHidePublished(true, { setItem() { throw new Error("QuotaExceededError"); } })).not.toThrow();
  });
});
