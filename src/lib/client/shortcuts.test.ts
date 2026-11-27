import { describe, expect, it } from "vitest";
import { workspaceShortcut } from "./shortcuts";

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

  it("ignores IME, repeated and modified keystrokes and already handled events", () => {
    const guards = [
      { isComposing: true }, { keyCode: 229 }, { repeat: true }, { defaultPrevented: true },
      { ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true },
    ];
    for (const guard of guards) {
      expect(workspaceShortcut({ ...plainKey, ...guard, key: "2" }, "page")).toBeNull();
      expect(workspaceShortcut({ ...plainKey, ...guard, key: "Escape" }, "search")).toBeNull();
    }
    expect(workspaceShortcut({ ...plainKey, key: "5" }, "page")).toBeNull();
  });
});
