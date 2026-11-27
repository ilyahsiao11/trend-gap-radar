import { httpUrl } from "../http-url";
import { discussionUrl, isArchived, type IdeaTopic } from "./model";

export const shortcutViews = ["feed", "ranking", "digest", "library"] as const;

type ShortcutEvent = Pick<KeyboardEvent,
  "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "isComposing" | "keyCode" | "repeat" | "defaultPrevented">;
type ShortcutScope = "page" | "control" | "search" | "editor" | "dialog" | "detail";

export function workspaceShortcut(event: ShortcutEvent, scope: ShortcutScope, listView = false) {
  const { key } = event;
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229
    || event.altKey || event.ctrlKey || event.metaKey || (event.shiftKey && key !== "?")) return null;
  if (scope === "detail") {
    if (listView && key === "[") return "detail-previous";
    if (listView && key === "]") return "detail-next";
    if (!event.repeat && key === "s") return "toggle-save";
    if (!event.repeat && key === "c") return "copy-topic";
    if (!event.repeat && key === "o") return "open-original";
    return null;
  }
  if (event.repeat && key !== "j" && key !== "k") return null;
  if (scope === "search" && key === "Escape") return "blur-search";
  if (scope !== "page" && scope !== "control") return null;
  if (key === "?") return "show-help";
  if (key === "/") return "focus-search";
  if (key === "r") return "refresh";
  if (/^[1-4]$/.test(key)) return shortcutViews[Number(key) - 1];
  if (!listView) return null;
  if (key === "j") return "cursor-next";
  if (key === "k") return "cursor-previous";
  if (key === "Enter" && scope === "page") return "open-topic";
  if (key === "s") return "toggle-save";
  if (key === "c") return "copy-topic";
  if (key === "o") return "open-original";
  return null;
}

export function openOriginalPost(topic: IdeaTopic) {
  const href = httpUrl(isArchived(topic) ? topic.url : discussionUrl(topic.primaryItem));
  if (!href) return "原帖链接无效，无法打开";
  try {
    // Browsers can return null for a successful open with noopener.
    window.open(href, "_blank", "noopener,noreferrer");
    return "已请求在新标签页打开原帖";
  } catch {
    return "无法打开原帖，请检查浏览器设置";
  }
}

export function moveTopicCursor(topics: readonly { id: string }[], cursorId: string | null, direction: 1 | -1) {
  if (topics.length === 0) return null;
  const current = topics.findIndex(topic => topic.id === cursorId);
  if (current === -1) return topics[direction === 1 ? 0 : topics.length - 1].id;
  return topics[Math.max(0, Math.min(topics.length - 1, current + direction))].id;
}

export function detailNeighbors<T extends { id: string }>(topics: readonly T[] | null, id: string | null) {
  if (!topics || topics.length < 2 || id === null) return null;
  const index = topics.findIndex(topic => topic.id === id);
  if (index < 0) return null;
  return { index, total: topics.length, previous: topics[index - 1] ?? null, next: topics[index + 1] ?? null };
}

// If the card left the filter during review, return focus to a nearby visible card.
export function detailReturnId(sequence: readonly { id: string }[], current: string, visible: Pick<ReadonlySet<string>, "has">) {
  if (visible.has(current)) return current;
  const index = sequence.findIndex(topic => topic.id === current);
  if (index < 0) return null;
  for (let distance = 1; distance < sequence.length; distance++) {
    const next = sequence[index + distance];
    if (next && visible.has(next.id)) return next.id;
    const previous = sequence[index - distance];
    if (previous && visible.has(previous.id)) return previous.id;
  }
  return null;
}
