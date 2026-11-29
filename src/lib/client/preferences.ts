function storedToggle(key: string) {
  return {
    key,
    read(storage?: Pick<Storage, "getItem">) {
      try {
        return (storage ?? window.localStorage).getItem(key) === "1";
      } catch {
        return false;
      }
    },
    write(enabled: boolean, storage?: Pick<Storage, "setItem">) {
      try {
        (storage ?? window.localStorage).setItem(key, enabled ? "1" : "0");
      } catch { /* The preference still applies in this tab. */ }
    },
  };
}

export const {
  key: autoRefreshKey, read: readAutoRefresh, write: writeAutoRefresh,
} = storedToggle("trendgap.auto-refresh.v1");

export const {
  key: hidePublishedKey, read: readHidePublished, write: writeHidePublished,
} = storedToggle("trendgap.hide-published.v1");

export const {
  key: hideLowSignalKey, read: readHideLowSignal, write: writeHideLowSignal,
} = storedToggle("trendgap.hide-low-signal.v1");

export const {
  read: readInfoGapHighlightsCollapsed, write: writeInfoGapHighlightsCollapsed,
} = storedToggle("trendgap.info-gap-highlights-collapsed.v1");
