export { autoRefreshKey, readAutoRefresh, writeAutoRefresh } from "./preferences";
export const autoRefreshInterval = 15 * 60 * 1000;

type Visibility = EventTarget & { readonly hidden: boolean };

export function startRadarRefresh(page: Visibility, enabled: boolean, load: (force: boolean) => Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dueAt = Date.now() + autoRefreshInterval;
  let initial = true;
  let pending = false;
  let disposed = false;

  function cancelTimer() {
    clearTimeout(timer);
    timer = undefined;
  }

  function settle() {
    pending = false;
    // A failed check also starts a fresh interval, so focus changes cannot cause a retry storm.
    dueAt = Date.now() + autoRefreshInterval;
    check();
  }

  function request(force: boolean): "started" | "busy" | undefined {
    if (disposed || page.hidden) return;
    if (pending) return "busy";
    cancelTimer();
    initial = false;
    pending = true;
    void load(force).then(settle, settle);
    return "started";
  }

  function check() {
    cancelTimer();
    if (disposed || page.hidden || pending) return;
    const remaining = dueAt - Date.now();
    if (initial || (enabled && remaining <= 0)) {
      request(false);
    } else if (enabled) {
      timer = setTimeout(check, remaining);
    }
  }

  page.addEventListener("visibilitychange", check);
  check();
  return {
    refresh: () => request(true),
    setEnabled(next: boolean) {
      if (enabled === next) return;
      enabled = next;
      dueAt = Date.now() + autoRefreshInterval;
      check();
    },
    dispose() {
      disposed = true;
      cancelTimer();
      page.removeEventListener("visibilitychange", check);
    },
  };
}
