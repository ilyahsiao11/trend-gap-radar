import { describe, expect, it } from "vitest";
import { autoRefreshKey, hideLowSignalKey, hidePublishedKey, readHideLowSignal, readHidePublished, readInfoGapHighlightsCollapsed, readVerticalFocus, verticalFocusKey, writeHideLowSignal, writeHidePublished, writeInfoGapHighlightsCollapsed, writeVerticalFocus } from "./preferences";

describe("vertical focus preference", () => {
  it("stores each selection and resets to a balanced default independently", () => {
    const values = new Map<string, string>([[hideLowSignalKey, "1"]]);
    const storage = { getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); } };
    expect(readVerticalFocus(storage)).toBe("all");
    for (const focus of ["ai", "dev", "biz", "tech", "all"] as const) {
      writeVerticalFocus(focus, storage);
      expect(values.get(verticalFocusKey)).toBe(focus);
      expect(readVerticalFocus(storage)).toBe(focus);
    }
    expect(readHideLowSignal(storage)).toBe(true);
  });

  it("falls back safely on invalid values and unavailable storage", () => {
    expect(readVerticalFocus({ getItem: () => "all balanced" })).toBe("all");
    expect(readVerticalFocus({ getItem() { throw new Error("denied"); } })).toBe("all");
    expect(() => writeVerticalFocus("ai", { setItem() { throw new Error("denied"); } })).not.toThrow();
  });
});

it("stores the info gap highlight expansion preference independently", () => {
  const values = new Map<string, string>([[hideLowSignalKey, "1"]]);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  expect(readInfoGapHighlightsCollapsed(storage)).toBe(false);
  writeInfoGapHighlightsCollapsed(true, storage);
  expect(readInfoGapHighlightsCollapsed(storage)).toBe(true);
  writeInfoGapHighlightsCollapsed(false, storage);
  expect(readInfoGapHighlightsCollapsed(storage)).toBe(false);
  expect(readHideLowSignal(storage)).toBe(true);
});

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

describe("low signal filter preference", () => {
  it("starts off, remembers both choices and stores them independently of publication filters", () => {
    const entries = new Map([[hidePublishedKey, "1"]]);
    const storage = { getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => { entries.set(key, value); } };
    expect(readHideLowSignal(storage)).toBe(false);
    writeHideLowSignal(true, storage);
    expect(entries.get(hideLowSignalKey)).toBe("1");
    expect(readHideLowSignal(storage)).toBe(true);
    writeHideLowSignal(false, storage);
    expect(readHideLowSignal(storage)).toBe(false);
    expect(readHidePublished(storage)).toBe(true);
  });

  it("tolerates unavailable storage", () => {
    expect(readHideLowSignal({ getItem() { throw new Error("denied"); } })).toBe(false);
    expect(() => writeHideLowSignal(true, { setItem() { throw new Error("denied"); } })).not.toThrow();
  });
});
