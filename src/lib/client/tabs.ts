import { shortcutViews } from "./shortcuts";

type View = (typeof shortcutViews)[number];
const tabNames: Record<View, string> = {
  feed: "featured", ranking: "ranking", digest: "digest", library: "library",
};

export function tabLink(view: View) {
  return "?tab=" + tabNames[view];
}

function legacyView(hash: string) {
  return shortcutViews.find(view => "#" + view === hash);
}

export function viewFromUrl(url: URL): View {
  const tab = url.searchParams.get("tab");
  return shortcutViews.find(view => tabNames[view] === tab) ?? legacyView(url.hash) ?? "feed";
}

export function urlForView(url: URL, view: View) {
  const next = new URL(url);
  next.searchParams.set("tab", tabNames[view]);
  if (legacyView(next.hash)) next.hash = "";
  return next;
}
