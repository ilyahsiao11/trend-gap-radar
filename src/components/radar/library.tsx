"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { Bookmark, Check, CircleAlert, Copy, Download, FileDown, PencilLine, Trash2, Upload } from "lucide-react";
import { exportBackup, restoreBackup } from "@/lib/client/backup";
import { copyText } from "@/lib/client/clipboard";
import { downloadMarkdown, downloadTextFile } from "@/lib/client/download";
import { changeEntry, filterLibrary, libraryMarkdown, libraryPrefix, libraryStatusCounts, parseEntry, readLibrary,
  statusLabels, writeEntry, writingStatuses, type LibraryEntry, type WritingStatus } from "@/lib/client/library";
import { gapLabels, type IdeaTopic } from "@/lib/client/model";
import type { GapType } from "@/lib/types";
import { GapBadge, SourceDots } from "./feed";
import "./library.css";

export type { LibraryEntry } from "@/lib/client/library";

function replaceEntry(entries: LibraryEntry[], id: string, value: LibraryEntry | null) {
  const others = entries.filter(entry => entry.topic.id !== id);
  return value ? [value, ...others].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt)) : others;
}

export function useLibrary() {
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [error, setError] = useState("");
  const latest = useRef<LibraryEntry[]>([]);
  const unsaved = useRef(new Set<string>());
  const update = useCallback((next: LibraryEntry[]) => {
    latest.current = next;
    setEntries(next);
  }, []);

  useEffect(() => {
    try {
      update(readLibrary(window.localStorage));
    } catch {
      setError("浏览器限制了本地存储，选题库更改仅在本次打开期间保留。");
    }
    const sync = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      if (!event.key) return update([]);
      if (!event.key.startsWith(libraryPrefix)) return;
      const id = event.key.slice(libraryPrefix.length);
      if (unsaved.current.has(id)) return;
      update(replaceEntry(latest.current, id, parseEntry(event.storageArea.getItem(event.key), id)));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [update]);

  const edit = useCallback((topic: IdeaTopic, change?: string | { status: WritingStatus }) => {
    let previous = latest.current.find(entry => entry.topic.id === topic.id);
    try {
      // Another tab may have saved a status or note before its storage event arrives.
      if (!unsaved.current.has(topic.id)) {
        previous = parseEntry(window.localStorage.getItem(libraryPrefix + topic.id), topic.id) ?? undefined;
      }
    } catch {
      // The in-memory record still supports edits when browser storage is blocked.
    }
    const next = changeEntry(previous, topic, change);
    update(replaceEntry(latest.current, topic.id, next));
    try {
      writeEntry(window.localStorage, topic.id, next);
      unsaved.current.delete(topic.id);
      if (!unsaved.current.size) setError("");
    } catch {
      unsaved.current.add(topic.id);
      setError("本次更改仅保存在当前页面。浏览器存储不可用，可导出简报留存。");
    }
  }, [update]);
  const restore = useCallback((raw: string, words?: string[]) => {
    let storage: Storage;
    try {
      storage = window.localStorage;
    } catch {
      throw new Error("浏览器存储不可用，请允许本地存储后再导入。");
    }
    const entries = latest.current.filter(entry => unsaved.current.has(entry.topic.id));
    const removedIds = [...unsaved.current].filter(id => !entries.some(entry => entry.topic.id === id));
    const result = restoreBackup(raw, storage, { entries, words, removedIds });
    unsaved.current.clear();
    update(result.savedTopics);
    setError("");
    return result;
  }, [update]);
  return { entries, restore, toggle: (topic: IdeaTopic) => edit(topic),
    setNote: (topic: IdeaTopic, note: string) => edit(topic, note),
    setStatus: (topic: IdeaTopic, status: WritingStatus) => edit(topic, { status }), error };
}

interface LibraryProps {
  entries: LibraryEntry[];
  allEntries: LibraryEntry[];
  watchwords: string[];
  onRestore: (raw: string) => ReturnType<typeof restoreBackup>;
  onOpen: (topic: IdeaTopic) => void;
  onSave: (topic: IdeaTopic) => void;
  onNote: (topic: IdeaTopic, note: string) => void;
  onStatus: (topic: IdeaTopic, status: WritingStatus) => void;
  onReset: () => void;
  filtered: boolean;
}

const savedDate = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", timeZone: "Asia/Shanghai" });
const exportDate = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" });

function downloadBrief(entries: LibraryEntry[]) {
  const date = exportDate.format(new Date());
  downloadMarkdown(`trend-gap-brief-${date}.md`, libraryMarkdown(entries, date));
}

export function Library({ entries, allEntries, watchwords, onRestore, onOpen, onSave, onNote, onStatus, onReset, filtered }: LibraryProps) {
  const [type, setType] = useState<GapType | "all">("all");
  const [status, setStatus] = useState<WritingStatus | "all">("all");
  const [copyState, setCopyState] = useState<"ready" | "copied" | "error">("ready");
  const [importing, setImporting] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const eligible = filterLibrary(entries, type, "all");
  const counts = libraryStatusCounts(eligible);
  const visible = status === "all" ? eligible : filterLibrary(eligible, "all", status);
  const hasFilter = filtered || type !== "all" || status !== "all";

  useEffect(() => {
    if (copyState === "ready") return;
    const timer = window.setTimeout(() => setCopyState("ready"), 2500);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  async function copyAll() {
    try {
      await copyText(libraryMarkdown(allEntries, exportDate.format(new Date())));
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  function backup() {
    try {
      const { filename, json } = exportBackup(allEntries, watchwords, exportDate.format(new Date()));
      downloadTextFile(filename, json, "application/json;charset=utf-8");
      setFeedback(null);
    } catch {
      setFeedback({ message: "无法生成备份文件，请重试。", error: true });
    }
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setImporting(true);
    setFeedback(null);
    try {
      const raw = await file.text();
      const { topicCount, wordCount, skippedWords } = onRestore(raw);
      const more = skippedWords ? ` 关注词已达上限，另有 ${skippedWords} 个词未导入。` : "";
      setFeedback({ message: `已合并 ${topicCount} 条选题、${wordCount} 个关注词。${more}` });
    } catch (error) {
      const message = error instanceof Error && !(error instanceof DOMException)
        ? error.message : "无法读取备份，请重新选择 JSON 文件。";
      setFeedback({ message, error: true });
    } finally {
      setImporting(false);
    }
  }

  return <section className="idea-library" aria-label="收藏的选题">
    <div className="idea-toolbar">
      <div className="idea-toolbar-group">
        <label className="idea-filter">缺口类型
          <select value={type} onChange={event => setType(event.target.value as typeof type)}>
            <option value="all">全部类型</option>
            {(Object.keys(gapLabels) as GapType[]).map(key => <option key={key} value={key}>{gapLabels[key]}</option>)}
          </select>
        </label>
        <label className="idea-filter">创作状态
          <select value={status} onChange={event => setStatus(event.target.value as typeof status)}>
            <option value="all">全部状态 ({eligible.length})</option>
            {writingStatuses.map(key => <option key={key} value={key}>{statusLabels[key]} ({counts[key]})</option>)}
          </select>
        </label>
      </div>
      <div className="idea-toolbar-group">
        <button type="button" className="idea-action" onClick={copyAll}
          disabled={!allEntries.length} title={`复制全部 ${allEntries.length} 条收藏`}>
          {copyState === "copied" ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          <span role="status">{copyState === "ready" ? "复制 Markdown" : copyState === "copied" ? "已复制" : "复制失败，请重试"}</span>
        </button>
        <button type="button" className="idea-action" onClick={() => downloadBrief(visible)} disabled={!visible.length}
          title={`导出当前列表中的 ${visible.length} 条收藏`}>
          <Download size={15} aria-hidden="true" />导出 .md 简报
        </button>
        <div className="idea-backup-actions" role="group" aria-label="本地数据备份">
          <button type="button" className="idea-action" aria-label="备份 JSON" title="备份全部收藏和关注词" onClick={backup}>
            <FileDown size={15} aria-hidden="true" />备份 JSON
          </button>
          <button type="button" className="idea-action" aria-label="导入" title="从 JSON 备份合并收藏和关注词"
            onClick={() => fileInput.current?.click()} disabled={importing}>
            <Upload size={15} aria-hidden="true" />{importing ? "导入中…" : "导入"}
          </button>
          <input type="file" ref={fileInput} aria-label="导入备份文件" accept=".json,application/json" hidden onChange={importFile} />
        </div>
      </div>
    </div>
    {feedback && <p className="idea-backup-feedback" role={feedback.error ? "alert" : "status"}>
      {feedback.error ? <CircleAlert size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
      {feedback.message}
    </p>}
    {visible.length ? <div className="idea-records">
      {visible.map(({ topic, note, savedAt, status: currentStatus }) => <article className="idea-record" key={topic.id} onClick={event => {
        if (event.target instanceof Element && !event.target.closest("button, a, label, textarea, select")
          && !window.getSelection()?.toString()) onOpen(topic);
      }}>
        <div className="idea-record-meta">
          <SourceDots ids={topic.sourceIds} />
          {topic.gapType && <GapBadge type={topic.gapType} />}
          <time dateTime={savedAt}>{savedDate.format(new Date(savedAt))} 收藏</time>
          <select className="idea-status" aria-label={`创作状态：${topic.title}`} value={currentStatus}
            onChange={event => onStatus(topic, event.target.value as WritingStatus)}>
            {writingStatuses.map(key => <option key={key} value={key}>{statusLabels[key]}</option>)}
          </select>
          <button className="idea-remove" type="button" title="移除收藏" aria-label={`移除收藏：${topic.title}`} onClick={() => onSave(topic)}>
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
        <h2><button type="button" className="idea-open" onClick={() => onOpen(topic)}>{topic.title}</button></h2>
        {topic.gapReason && <p className="idea-reason">{topic.gapReason}</p>}
        <label className="idea-notes">
          <span><PencilLine size={14} aria-hidden="true" />灵感备注</span>
          <textarea rows={2} value={note} onChange={event => onNote(topic, event.target.value)}
            aria-label={`灵感备注：${topic.title}`} placeholder="记下切入角度或待核实的问题…" />
        </label>
      </article>)}
    </div> : <div className="idea-empty">
      <Bookmark size={26} strokeWidth={1.5} aria-hidden="true" />
      <h2>{hasFilter ? "没有符合筛选的收藏" : "选题库还是空的"}</h2>
      {hasFilter ? <button className="idea-action" onClick={() => { setType("all"); setStatus("all"); onReset(); }}>重置筛选</button>
        : <p>在情报卡片或话题详情中点击收藏，即可在这里整理选题。</p>}
    </div>}
  </section>;
}
