import { afterEach, describe, expect, it, vi } from "vitest";
import { summarizeTopic } from "../engine/summary";
import type { SourceItem } from "../types";
import type { ArchivedTopic } from "./model";
import { detailNeighbors, detailReturnId, moveTopicCursor, openOriginalPost, workspaceShortcut } from "./shortcuts";

const plainKey = {
  altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
  isComposing: false, keyCode: 0, repeat: false, defaultPrevented: false,
};

describe("workspace shortcuts", () => {
  it.each([
    ["/", "focus-search"], ["1", "feed"], ["2", "ranking"], ["3", "digest"], ["4", "library"],
  ])("handles %s on the page without intercepting it in a field or dialog", (key, action) => {
    const event = { ...plainKey, key };
    expect(workspaceShortcut(event, "page")).toBe(action);
    for (const scope of ["editor", "search", "dialog"] as const) {
      expect(workspaceShortcut(event, scope)).toBeNull();
    }
  });

  it("blurs only the search field on Escape and lets an open dialog handle cancellation", () => {
    const event = { ...plainKey, key: "Escape" };
    expect(workspaceShortcut(event, "search")).toBe("blur-search");
    for (const scope of ["editor", "dialog", "page"] as const) {
      expect(workspaceShortcut(event, scope)).toBeNull();
    }
  });

  it("accepts a plain r from any tab, including from a focused button", () => {
    const event = { ...plainKey, key: "r" };
    for (const listView of [false, true]) {
      expect(workspaceShortcut(event, "page", listView)).toBe("refresh");
      expect(workspaceShortcut(event, "control", listView)).toBe("refresh");
    }
    for (const scope of ["search", "editor", "dialog", "detail"] as const) {
      expect(workspaceShortcut(event, scope, true)).toBeNull();
    }
  });

  it.each([
    ["j", "cursor-next"], ["k", "cursor-previous"], ["Enter", "open-topic"],
    ["s", "toggle-save"], ["c", "copy-topic"], ["o", "open-original"],
  ])("enables %s only in a list view with page shortcuts available", (key, action) => {
    const event = { ...plainKey, key };
    expect(workspaceShortcut(event, "page", true)).toBe(action);
    expect(workspaceShortcut(event, "page", false)).toBeNull();
    expect(workspaceShortcut(event, "control", true)).toBe(key === "Enter" ? null : action);
    for (const scope of ["editor", "search", "dialog"] as const) {
      expect(workspaceShortcut(event, scope, true)).toBeNull();
    }
    for (const guard of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true },
      { isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }]) {
      expect(workspaceShortcut({ ...event, ...guard }, "page", true)).toBeNull();
    }
  });

  it("opens help from any tab with keyboards that produce ? directly or with Shift", () => {
    for (const shiftKey of [false, true]) {
      const event = { ...plainKey, key: "?", shiftKey };
      expect(workspaceShortcut(event, "page")).toBe("show-help");
      expect(workspaceShortcut(event, "control", true)).toBe("show-help");
      for (const scope of ["dialog", "editor", "search"] as const) {
        expect(workspaceShortcut(event, scope, true)).toBeNull();
      }
      expect(workspaceShortcut({ ...event, ctrlKey: true }, "page")).toBeNull();
    }
  });

  it("allows holding a navigation key without repeatedly toggling, copying or opening", () => {
    const held = { ...plainKey, repeat: true };
    expect(workspaceShortcut({ ...held, key: "j" }, "page", true)).toBe("cursor-next");
    expect(workspaceShortcut({ ...held, key: "k" }, "page", true)).toBe("cursor-previous");
    for (const key of ["s", "c", "o", "Enter", "?", "/"]) {
      expect(workspaceShortcut({ ...held, key }, "page", true)).toBeNull();
    }
  });

  it.each([["[", "detail-previous"], ["]", "detail-next"]])("uses %s only for a list-backed drawer", (key, action) => {
    const event = { ...plainKey, key };
    expect(workspaceShortcut(event, "detail", true)).toBe(action);
    expect(workspaceShortcut({ ...event, repeat: true }, "detail", true)).toBe(action);
    expect(workspaceShortcut(event, "detail", false)).toBeNull();
    for (const scope of ["editor", "search", "dialog", "page", "control"] as const) {
      expect(workspaceShortcut(event, scope, true)).toBeNull();
    }
    for (const guard of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { shiftKey: true },
      { isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }]) {
      expect(workspaceShortcut({ ...event, ...guard }, "detail", true)).toBeNull();
    }
  });

  it.each([["s", "toggle-save"], ["c", "copy-topic"], ["o", "open-original"]])("runs %s in a drawer with or without a reading sequence", (key, action) => {
    const event = { ...plainKey, key };
    for (const hasSequence of [true, false]) {
      expect(workspaceShortcut(event, "detail", hasSequence)).toBe(action);
      for (const guard of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { shiftKey: true },
        { repeat: true }, { isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }]) {
        expect(workspaceShortcut({ ...event, ...guard }, "detail", hasSequence)).toBeNull();
      }
    }
  });

  it.each(["s", "c", "o", "[", "]"])("preserves %s as text when editing a drawer note", key => {
    const event = { ...plainKey, key };
    expect(workspaceShortcut(event, "editor", true)).toBeNull();
    expect(workspaceShortcut(event, "dialog", true)).toBeNull();
  });

  it("keeps native Escape and page actions out of drawer navigation", () => {
    for (const key of ["Escape", "j", "k", "Enter", "/", "?", "1"]) {
      expect(workspaceShortcut({ ...plainKey, key }, "detail", true)).toBeNull();
    }
  });

  it("ignores IME, repeated and modified keystrokes and already handled events", () => {
    const guards = [
      { isComposing: true }, { keyCode: 229 }, { repeat: true }, { defaultPrevented: true },
      { ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true },
    ];
    for (const guard of guards) {
      expect(workspaceShortcut({ ...plainKey, ...guard, key: "r" }, "page")).toBeNull();
      expect(workspaceShortcut({ ...plainKey, ...guard, key: "2" }, "page")).toBeNull();
      expect(workspaceShortcut({ ...plainKey, ...guard, key: "Escape" }, "search")).toBeNull();
    }
    expect(workspaceShortcut({ ...plainKey, key: "5" }, "page")).toBeNull();
  });
});

describe("opening the current original post", () => {
  const primary: SourceItem = {
    id: "v2ex:42", source: "v2ex", region: "cn", title: "Editor notes", url: "https://www.v2ex.com/t/42",
    description: "", publishedAt: null, points: 0, comments: 0, tags: [],
  };
  const hn: SourceItem = { ...primary, id: "hackernews:123", source: "hackernews", region: "overseas", url: "https://example.org/news" };
  const cluster = summarizeTopic("news", [primary, hn], 0);
  const archive: ArchivedTopic = { archived: true, date: "2026-11-27", id: "retained", title: "Archived notes",
    sourceIds: ["v2ex"], velocityScore: 65, heatIndex: 55, gapScore: 0, gapType: null, gapReason: "", url: primary.url };
  afterEach(() => vi.unstubAllGlobals());

  it("opens the primary discussion with an isolated new tab even when the opener returns null", () => {
    const open = vi.fn(() => null);
    vi.stubGlobal("window", { open });
    expect(openOriginalPost(cluster)).toBe("已请求在新标签页打开原帖");
    expect(open).toHaveBeenCalledExactlyOnceWith(primary.url, "_blank", "noopener,noreferrer");
  });

  it("uses the same HN community thread as the drawer's discussion link", () => {
    const open = vi.fn();
    vi.stubGlobal("window", { open });
    openOriginalPost({ ...cluster, primaryItem: hn, relatedItems: [primary] });
    expect(open).toHaveBeenCalledExactlyOnceWith("https://news.ycombinator.com/item?id=123", "_blank", "noopener,noreferrer");
  });

  it("opens the archived link when there is no live topic snapshot", () => {
    const open = vi.fn();
    vi.stubGlobal("window", { open });
    openOriginalPost({ ...archive, url: "http://example.org/old post" });
    expect(open).toHaveBeenCalledExactlyOnceWith("http://example.org/old%20post", "_blank", "noopener,noreferrer");
  });

  it.each(["javascript:alert(1)", "data:text/html,test", "vbscript:msgbox(1)", "//example.org/path", "/relative", ""])(
    "declines %j in a live or archived topic without opening a related post", url => {
      const open = vi.fn();
      vi.stubGlobal("window", { open });
      for (const entry of [{ ...cluster, primaryItem: { ...primary, url } }, { ...archive, url }]) {
        expect(openOriginalPost(entry)).toBe("原帖链接无效，无法打开");
      }
      expect(open).not.toHaveBeenCalled();
    },
  );

  it("provides feedback if the browser throws while opening a safe link", () => {
    vi.stubGlobal("window", { open() { throw new Error("Not allowed"); } });
    expect(openOriginalPost(cluster)).toBe("无法打开原帖，请检查浏览器设置");
  });
});

describe("detail reading sequence", () => {
  const [first, middle, last] = [{ id: "c" }, { id: "a" }, { id: "b" }];
  const ordered = [first, middle, last];

  it("uses the current list order and exposes only the available direction at each end", () => {
    expect(detailNeighbors(ordered, "c")).toEqual({ index: 0, total: 3, previous: null, next: middle });
    expect(detailNeighbors(ordered, "a")).toEqual({ index: 1, total: 3, previous: first, next: last });
    expect(detailNeighbors(ordered, "b")).toEqual({ index: 2, total: 3, previous: middle, next: null });
  });

  it("reads adjacent entries in a filtered list without including hidden topics", () => {
    expect(detailNeighbors([first, last], "c")).toEqual({ index: 0, total: 2, previous: null, next: last });
    expect(detailNeighbors([first, last], "a")).toBeNull();
  });

  it("omits navigation for standalone drawers, empty results and single matches", () => {
    expect(detailNeighbors(null, "a")).toBeNull();
    expect(detailNeighbors([], "a")).toBeNull();
    expect(detailNeighbors([middle], "a")).toBeNull();
    expect(detailNeighbors(ordered, null)).toBeNull();
  });

  it("returns focus to the latest reviewed card even when editing reordered the library", () => {
    expect(detailReturnId(ordered, last.id, new Set([last.id, first.id, middle.id]))).toBe(last.id);
  });

  it("prefers the next surviving card when the current saved topic leaves the filter", () => {
    expect(detailReturnId(ordered, middle.id, new Set([first.id, last.id]))).toBe(last.id);
    expect(detailReturnId(ordered, last.id, new Set([first.id]))).toBe(first.id);
  });

  it("leaves focus to the page when every reviewed topic has been removed", () => {
    expect(detailReturnId(ordered, first.id, new Set(["new-save"]))).toBeNull();
    expect(detailReturnId([middle], middle.id, new Set())).toBeNull();
  });
});

describe("topic cursor", () => {
  const topics = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("starts at either end and stops at the boundaries", () => {
    expect(moveTopicCursor(topics, null, 1)).toBe("a");
    expect(moveTopicCursor(topics, null, -1)).toBe("c");
    expect(moveTopicCursor(topics, "a", -1)).toBe("a");
    expect(moveTopicCursor(topics, "c", 1)).toBe("c");
    expect(moveTopicCursor(topics, "b", 1)).toBe("c");
    expect(moveTopicCursor(topics, "b", -1)).toBe("a");
  });

  it("uses the displayed order and recovers from a removed or filtered selection", () => {
    const reordered = [topics[2], topics[0], topics[1]];
    expect(moveTopicCursor(reordered, "a", -1)).toBe("c");
    const remaining = [topics[2], topics[0]];
    expect(moveTopicCursor(remaining, "b", 1)).toBe("c");
    expect(moveTopicCursor(remaining, "b", -1)).toBe("a");
  });

  it("keeps an empty list unselected and a single match in bounds", () => {
    for (const direction of [1, -1] as const) {
      expect(moveTopicCursor([], null, direction)).toBeNull();
      expect(moveTopicCursor([], "a", direction)).toBeNull();
      expect(moveTopicCursor([topics[1]], "b", direction)).toBe("b");
    }
  });
});
