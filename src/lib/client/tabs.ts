import { shortcutViews } from "./shortcuts";

export type WorkspaceView = (typeof shortcutViews)[number];

export function tabLink(view: WorkspaceView) {
  return view === "feed" ? "/" : "?tab=" + view;
}

function legacyView(hash: string) {
  return shortcutViews.find(view => "#" + view === hash);
}

export function viewFromUrl(url: URL): WorkspaceView {
  const tab = url.searchParams.get("tab");
  if (tab === "featured") return "feed";
  return shortcutViews.find(view => view === tab) ?? legacyView(url.hash) ?? "feed";
}

export function urlForView(url: URL, view: WorkspaceView) {
  const next = new URL(url);
  if (view === "feed") next.searchParams.delete("tab");
  else next.searchParams.set("tab", view);
  if (legacyView(next.hash)) next.hash = "";
  return next;
}
