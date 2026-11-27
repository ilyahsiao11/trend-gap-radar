"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Crosshair, Plus, X } from "lucide-react";
import {
  clearConfirmedWatchwords, editWatchwords, readWatchwords, recommendWatchwords, watchwordKey, watchwordLimit, type WatchFilter,
} from "@/lib/client/watchwords";
import type { SurgingKeyword } from "@/lib/engine/reports";
import { RssSubscription } from "./rss-subscription";
import "./watchwords.css";

export function useWatchwords() {
  const [words, setWords] = useState<string[]>([]);
  const [selection, setSelection] = useState<WatchFilter>(null);
  const [sessionOnly, setSessionOnly] = useState(false);
  const current = useRef<string[]>([]);

  const update = useCallback((next: string[]) => {
    const previous = current.current;
    current.current = next;
    setWords(next);
    setSelection(active => {
      if (!active) return null;
      if (active === "any") return previous.length && !next.length ? null : active;
      return previous.includes(active.word) && !next.includes(active.word) ? null : active;
    });
  }, []);

  useEffect(() => {
    function read() {
      try { update(readWatchwords(window.localStorage)); }
      catch { setSessionOnly(true); }
    }
    read();
    function sync(event: StorageEvent) {
      if (event.key === watchwordKey || event.key === null) read();
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [update]);

  function edit(word: string, action: "add" | "remove") {
    const result = editWatchwords(current.current, word, action, sessionOnly);
    update(result.words);
    setSessionOnly(result.sessionOnly);
    return result;
  }
  function applyRestore(next: string[]) {
    update(next);
    setSessionOnly(false);
  }
  function clear(confirmed: readonly string[]) {
    const result = clearConfirmedWatchwords(confirmed);
    update(result.words);
    setSessionOnly(result.sessionOnly);
    setSelection(null);
    return result;
  }
  return { words, selection, setSelection, sessionOnly, applyRestore, clear, add: (word: string) => edit(word, "add"), remove: (word: string) => edit(word, "remove") };
}

export function WatchwordCleanup({ words, pending, onPending, onConfirm }: {
  words: readonly string[];
  pending: readonly string[] | null;
  onPending: (words: readonly string[] | null) => void;
  onConfirm: (words: readonly string[]) => void;
}) {
  if (words.length < 3) return null;
  const confirming = pending === words;
  return <span className="watchword-cleanup" role="group" aria-label="清空关注词">
    <button type="button" aria-expanded={confirming} onClick={() => onPending(confirming ? null : words)}>
      {confirming ? "取消" : "清空"}
    </button>
    {confirming && <button type="button" className="watchword-confirm" onClick={() => {
      onPending(null);
      onConfirm(words);
    }}>确认清空</button>}
  </span>;
}

export function WatchwordPanel({ radar, matches, keywords, onSelect, onNotice }: {
  radar: ReturnType<typeof useWatchwords>;
  matches: Map<string, Set<string>>;
  keywords: readonly SurgingKeyword[];
  onSelect: (selection: WatchFilter) => void;
  onNotice: (message: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<readonly string[] | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { words, selection } = radar;
  const selectedWord = selection && selection !== "any" ? selection.word : null;
  function add(word: string) {
    const { error } = radar.add(word);
    setMessage(error ?? "");
    return !error;
  }
  return <section className="feed-rail-panel watchword-panel" aria-labelledby="watchword-heading">
    <div className="feed-rail-head watchword-heading">
      <h2 id="watchword-heading" tabIndex={-1} ref={heading}><Crosshair size={15} aria-hidden="true" />关注词雷达</h2>
      <span className="watchword-capacity" title="最多可添加 12 个关注词">{words.length} / {watchwordLimit}</span>
      {selectedWord && <RssSubscription key={selectedWord} filters={{ mode: "all", q: selectedWord }} />}
    </div>
    <form className="watchword-form" onSubmit={event => {
      event.preventDefault();
      if (add(draft)) setDraft("");
    }}>
      <input aria-label="新关注词" placeholder="如 Claude、NAS、独立开发" value={draft}
        onChange={event => { setDraft(event.target.value); setMessage(""); }} />
      <button type="submit" disabled={!draft.trim()}><Plus size={13} aria-hidden="true" />添加</button>
    </form>
    {words.length === 0 && <div className="watchword-suggestions" role="group" aria-label="推荐关注词">
      {recommendWatchwords(keywords).map(word => <button type="button" key={word}
        aria-label={`添加关注词 ${word}`} title={`添加关注词 ${word}`} onClick={() => add(word)}>
        <Plus size={12} aria-hidden="true" /><span>{word}</span>
      </button>)}
    </div>}
    {(message || radar.sessionOnly) && <p className="watchword-feedback" role="status">{message || "关注词仅保存在当前页面，浏览器存储不可用。"}</p>}
    {words.length > 0 && <>
      <ul className="watchword-list" aria-label="自定义关注词">{words.map(word => {
        const count = matches.get(word)?.size ?? 0;
        const active = selection !== "any" && selection?.word === word;
        return <li key={word} data-active={active}>
          <button type="button" className="watchword-filter" aria-pressed={active} aria-label={word + "，命中 " + count + " 个话题"}
            title={word + " · 当前启用信源内 " + count + " 个话题"} onClick={() => onSelect(active ? null : { word })}>
            <span>{word}</span><small>{count}</small>
          </button>
          <button type="button" className="watchword-remove" aria-label={"删除关注词 " + word} title={"删除 " + word}
            onClick={() => { radar.remove(word); setMessage(""); }}><X size={12} aria-hidden="true" /></button>
        </li>;
      })}</ul>
      <div className="watchword-actions">
        <label className="watchword-toggle"><input type="checkbox" checked={selection === "any"}
          onChange={event => onSelect(event.target.checked ? "any" : null)} />仅看命中关注词</label>
        <WatchwordCleanup words={words} pending={pending} onPending={setPending} onConfirm={confirmed => {
          const result = radar.clear(confirmed);
          setMessage("");
          const notice = result.words.length ? "已保留其他页面新添加的关注词" : "已清空关注词";
          onNotice(result.sessionOnly ? notice + "，更改仅在当前页面生效" : notice);
          heading.current?.focus({ preventScroll: true });
        }} />
      </div>
    </>}
  </section>;
}
