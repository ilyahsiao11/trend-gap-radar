export const shortcutViews = ["feed", "ranking", "digest", "library"] as const;

type ShortcutEvent = Pick<KeyboardEvent,
  "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "isComposing" | "keyCode" | "repeat" | "defaultPrevented">;
type ShortcutScope = "page" | "search" | "editor" | "dialog";

export function workspaceShortcut(event: ShortcutEvent, scope: ShortcutScope) {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229
    || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  if (scope === "search" && event.key === "Escape") return "blur-search";
  if (scope !== "page") return null;
  if (event.key === "/") return "focus-search";
  if (/^[1-4]$/.test(event.key)) return shortcutViews[Number(event.key) - 1];
  return null;
}
