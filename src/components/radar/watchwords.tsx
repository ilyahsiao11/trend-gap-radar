"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Crosshair, Plus, X } from "lucide-react";
import { mutewordList } from "@/lib/client/mutewords";
import { recommendWatchwords, watchwordList, type WatchFilter } from "@/lib/client/watchwords";
import { wordListLimit, type createWordList } from "@/lib/client/word-list";
import type { SurgingKeyword } from "@/lib/engine/reports";
import { RssSubscription } from "./rss-subscription";
import "./watchwords.css";

function useStoredWordList(list: ReturnType<typeof createWordList>, onChange?: (previous: string[], next: string[]) => void) {
  const [words, setWords] = useState<string[]>([]);
  const [sessionOnly, setSessionOnly] = useState(false);
  const current = useRef<string[]>([]);

  const update = useCallback((next: string[]) => {
    const previous = current.current;
    current.current = next;
    setWords(next);
    onChange?.(previous, next);
  }, [onChange]);

  useEffect(() => {
    function read() {
      try { update(list.read(window.localStorage)); }
      catch { setSessionOnly(true); }
    }
    read();
    function sync(event: StorageEvent) {
      if (event.key === list.key || event.key === null) read();
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [list, update]);

  function edit(word: string, action: Parameters<typeof list.edit>[2]) {
    const result = list.edit(current.current, word, action, sessionOnly);
    update(result.words);
    setSessionOnly(result.sessionOnly);
    return result;
  }
  function applyRestore(next: string[]) {
    update(next);
    setSessionOnly(false);
  }
  function clear(confirmed: readonly string[]) {
    const result = list.clear(confirmed);
    update(result.words);
    setSessionOnly(result.sessionOnly);
    return result;
  }
  return { words, sessionOnly, applyRestore, clear, add: (word: string) => edit(word, "add"),
    remove: (word: string) => edit(word, "remove"), toggle: (word: string) => edit(word, "toggle") };
}

export function useWatchwords() {
  const [selection, setSelection] = useState<WatchFilter>(null);
  const onChange = useCallback((previous: string[], next: string[]) => {
    setSelection(active => {
      if (!active) return null;
      if (active === "any") return previous.length && !next.length ? null : active;
      return previous.includes(active.word) && !next.includes(active.word) ? null : active;
    });
  }, []);
  const { toggle: _, ...list } = useStoredWordList(watchwordList, onChange);
  return { ...list, selection, setSelection, clear(confirmed: readonly string[]) {
    const result = list.clear(confirmed);
    setSelection(null);
    return result;
  } };
}

export function useMutewords() {
  const { applyRestore: _, ...list } = useStoredWordList(mutewordList);
  return list;
}

export function WatchwordCleanup({ words, pending, onPending, onConfirm, label = "关注词" }: {
  words: readonly string[];
  pending: readonly string[] | null;
  onPending: (words: readonly string[] | null) => void;
  onConfirm: (words: readonly string[]) => void;
  label?: string;
}) {
  if (words.length < 3) return null;
  const confirming = pending === words;
  return <span className="watchword-cleanup" role="group" aria-label={`清空${label}`}>
    <button type="button" aria-expanded={confirming} onClick={() => onPending(confirming ? null : words)}>
      {confirming ? "取消" : "清空"}
    </button>
    {confirming && <button type="button" className="watchword-confirm" onClick={() => {
      onPending(null);
      onConfirm(words);
    }}>确认清空</button>}
  </span>;
}

export type WordPanelTab = "watch" | "mute";

type WatchControls = {
  radar: ReturnType<typeof useWatchwords>;
  matches: Map<string, Set<string>>;
  keywords: readonly SurgingKeyword[];
  onSelect: (selection: WatchFilter) => void;
};
type WordPanelList = Omit<ReturnType<typeof useMutewords>, "toggle">;

const labels = { watch: "关注词", mute: "屏蔽词" };
const panelIds = { watch: "watchword-panel-view", mute: "muteword-panel" };

function WordPanelContent({ list, watch, mutedWords = [], heading, onNotice }: {
  list: WordPanelList;
  watch?: WatchControls;
  mutedWords?: readonly string[];
  heading: RefObject<HTMLHeadingElement | null>;
  onNotice: (message: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<readonly string[] | null>(null);
  const { words, sessionOnly } = list;
  const selection = watch?.radar.selection;
  const label = watch ? labels.watch : labels.mute;
  const suggestions = watch && words.length === 0 ? recommendWatchwords(watch.keywords, mutedWords) : [];
  function add(word: string) {
    const { error } = list.add(word);
    setMessage(error ?? "");
    return !error;
  }
  return <>
    <form className="watchword-form" onSubmit={event => {
      event.preventDefault();
      if (add(draft)) setDraft("");
    }}>
      <input aria-label={`新${label}`} placeholder={watch ? "如 Claude、NAS、独立开发" : "输入不想看到的词"} value={draft}
        onChange={event => { setDraft(event.target.value); setMessage(""); }} />
      <button type="submit" disabled={!draft.trim()}><Plus size={13} aria-hidden="true" />添加</button>
    </form>
    {suggestions.length > 0 && <div className="watchword-suggestions" role="group" aria-label="推荐关注词">
      {suggestions.map(word => <button type="button" key={word}
        aria-label={`添加关注词 ${word}`} title={`添加关注词 ${word}`} onClick={() => add(word)}>
        <Plus size={12} aria-hidden="true" /><span>{word}</span>
      </button>)}
    </div>}
    {(message || sessionOnly) && <p className="watchword-feedback" role="status">{message || `${label}仅保存在当前页面，浏览器存储不可用。`}</p>}
    {!watch && words.length === 0 && <p className="watchword-feedback">包含屏蔽词的话题会从信息流隐藏。</p>}
    {words.length > 0 && <>
      <ul className="watchword-list" aria-label={`自定义${label}`}>{words.map(word => {
        const count = watch?.matches.get(word)?.size ?? 0;
        const active = selection !== "any" && selection?.word === word;
        return <li key={word} data-active={active}>
          {watch ? <button type="button" className="watchword-filter" aria-pressed={active} aria-label={word + "，命中 " + count + " 个话题"}
            title={word + " · 当前启用信源内 " + count + " 个话题"} onClick={() => watch.onSelect(active ? null : { word })}>
            <span>{word}</span><small>{count}</small>
          </button> : <span className="muteword-label" title={word}>{word}</span>}
          <button type="button" className="watchword-remove" aria-label={`删除${label} ${word}`} title={"删除 " + word}
            onClick={() => { list.remove(word); setMessage(""); }}><X size={12} aria-hidden="true" /></button>
        </li>;
      })}</ul>
      {(watch || words.length >= 3) && <div className="watchword-actions">
        {watch && <label className="watchword-toggle"><input type="checkbox" checked={selection === "any"}
          onChange={event => watch.onSelect(event.target.checked ? "any" : null)} />仅看命中关注词</label>}
        <WatchwordCleanup words={words} label={label} pending={pending} onPending={setPending} onConfirm={confirmed => {
          const result = list.clear(confirmed);
          setMessage("");
          const notice = result.words.length ? `已保留其他页面新添加的${label}` : `已清空${label}`;
          onNotice(result.sessionOnly ? notice + "，更改仅在当前页面生效" : notice);
          heading.current?.focus({ preventScroll: true });
        }} />
      </div>}
    </>}
  </>;
}

export function WatchwordPanel({ activeTab = "watch", onTabChange, mute, onNotice, ...watch }: WatchControls & {
  activeTab?: WordPanelTab;
  onTabChange?: (tab: WordPanelTab) => void;
  mute?: WordPanelList;
  onNotice: (message: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { radar } = watch;
  const list = mute && activeTab === "mute" ? mute : radar;
  const selectedWord = list === radar && radar.selection && radar.selection !== "any" ? radar.selection.word : null;
  function moveTab(event: KeyboardEvent<HTMLButtonElement>) {
    let next: WordPanelTab;
    if (event.key === "Home") next = "watch";
    else if (event.key === "End") next = "mute";
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") next = activeTab === "watch" ? "mute" : "watch";
    else return;
    event.preventDefault();
    onTabChange?.(next);
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#word-tab-${next}`)?.focus();
  }
  return <section className="feed-rail-panel watchword-panel" aria-labelledby="watchword-heading">
    <div className="feed-rail-head watchword-heading">
      <h2 id="watchword-heading" tabIndex={-1} ref={heading}><Crosshair size={15} aria-hidden="true" />关注词雷达</h2>
      {mute && onTabChange && <div className="watchword-tabs" role="tablist" aria-label="词表管理">
        {(["watch", "mute"] as const).map(tab => <button type="button" key={tab} role="tab" id={`word-tab-${tab}`}
          aria-controls={panelIds[tab]} aria-selected={activeTab === tab} tabIndex={activeTab === tab ? 0 : -1}
          onClick={() => onTabChange(tab)} onKeyDown={moveTab}>{labels[tab]}</button>)}
      </div>}
      <span className="watchword-capacity" title={`最多可添加 ${wordListLimit} 个${labels[activeTab]}`}>{list.words.length} / {wordListLimit}</span>
      {selectedWord && <RssSubscription key={selectedWord} filters={{ mode: "all", q: selectedWord }} />}
    </div>
    <div id={panelIds.watch} role={mute ? "tabpanel" : undefined} aria-labelledby={mute ? "word-tab-watch" : undefined} hidden={list !== radar}>
      {list === radar && <WordPanelContent list={radar} watch={watch} mutedWords={mute?.words} onNotice={onNotice} heading={heading} />}
    </div>
    {mute && <div id={panelIds.mute} role="tabpanel" aria-labelledby="word-tab-mute" tabIndex={-1} hidden={list !== mute}>
      {list === mute && <WordPanelContent list={mute} onNotice={onNotice} heading={heading} />}
    </div>}
  </section>;
}
