"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type RefObject } from "react";
import { ArrowDownWideNarrow, Bookmark, Check, ChevronDown, CircleAlert, Copy, Download, FileDown, PencilLine, Search, Trash2, Upload } from "lucide-react";
import type { AiBriefStyle } from "@/lib/ai-brief-style";
import type { AiBrief } from "@/lib/ai-content";
import { exportBackup, restoreBackup } from "@/lib/client/backup";
import { copyText } from "@/lib/client/clipboard";
import { downloadMarkdown, downloadTextFile } from "@/lib/client/download";
import { highlightTerms, splitHighlights, type HighlightTerms } from "@/lib/client/highlight";
import { clearPublishedEntries } from "@/lib/client/library-cleanup";
import { filterLibrary, libraryEntriesFrom, libraryReadingSequence, librarySourceOptions, nextLibraryFilter, type LibraryFilter } from "@/lib/client/library-search";
import { changeEntry, libraryMarkdown, libraryOverview, libraryPrefix, libraryStatusCounts, parseEntry,
  readLibrary, removeLibraryBrief, saveLibraryBrief, sortLibrary, statusLabels, writeEntry, writingStatuses, type LibraryEntry, type LibrarySort,
  type WritingStatus } from "@/lib/client/library";
import { gapLabels, type IdeaTopic } from "@/lib/client/model";
import { useBilingualTranslations, useCachedTranslationLookup } from "@/lib/client/translations";
import { topicTranslationItem } from "@/lib/translation-shared";
import type { GapType, SourceId } from "@/lib/types";
import { BilingualText } from "./bilingual-text";
import { CopyTopic } from "./copy-topic";
import { GapBadge, HighlightedText, Score, TopicSources } from "./feed";
import { SavedAiBriefs } from "./saved-ai-briefs";
import { useNearbyTopics } from "./use-nearby-topics";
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

  const edit = useCallback((id: string, change: (previous: LibraryEntry | undefined) => LibraryEntry | null, allowSessionOnly = true) => {
    let previous = latest.current.find(entry => entry.topic.id === id);
    try {
      // Another tab may have saved a status or note before its storage event arrives.
      if (!unsaved.current.has(id)) {
        previous = parseEntry(window.localStorage.getItem(libraryPrefix + id), id) ?? undefined;
      }
    } catch {
      // The in-memory record still supports edits when browser storage is blocked.
    }
    const next = change(previous);
    let persisted = true;
    try {
      writeEntry(window.localStorage, id, next);
      unsaved.current.delete(id);
      if (!unsaved.current.size) setError("");
    } catch {
      if (!allowSessionOnly) return { entry: previous ?? null, persisted: false };
      persisted = false;
      unsaved.current.add(id);
      setError("本次更改仅保存在当前页面。浏览器存储不可用，可导出简报留存。");
    }
    update(replaceEntry(latest.current, id, next));
    return { entry: next, persisted };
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
  const clearPublished = useCallback((ids: readonly string[]) => {
    let storage: Storage;
    try { storage = window.localStorage; }
    catch { return { removedCount: 0, failedCount: new Set(ids).size }; }
    const result = clearPublishedEntries(storage, latest.current, ids, unsaved.current);
    for (const id of result.removedIds) unsaved.current.delete(id);
    update(result.entries);
    if (!unsaved.current.size && !result.failedCount) setError("");
    return { removedCount: result.removedIds.length, failedCount: result.failedCount };
  }, [update]);
  return { entries, restore, clearPublished,
    toggle: (topic: IdeaTopic) => edit(topic.id, previous => changeEntry(previous, topic)).entry,
    setNote: (topic: IdeaTopic, note: string) => edit(topic.id, previous => changeEntry(previous, topic, note)).entry,
    setStatus: (topic: IdeaTopic, status: WritingStatus) => edit(topic.id, previous => changeEntry(previous, topic, { status })).entry,
    saveBrief(topic: IdeaTopic, style: AiBriefStyle, brief: AiBrief) {
      let updated = false;
      const { persisted } = edit(topic.id, previous => {
        updated = Boolean(previous?.savedBriefs?.[style]);
        return saveLibraryBrief(previous, topic, style, brief);
      });
      return { updated, persisted };
    },
    removeBrief: (topic: IdeaTopic, style: AiBriefStyle) => edit(topic.id, previous => removeLibraryBrief(previous, style), false).persisted,
    error };
}

interface LibraryProps {
  query: string;
  gap: GapType | null;
  onQuery: (query: string) => void;
  onGap: (gap: GapType | null) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  entries: LibraryEntry[];
  allEntries: LibraryEntry[];
  watchwords: string[];
  onRestore: (raw: string) => ReturnType<typeof restoreBackup>;
  onClearPublished: ReturnType<typeof useLibrary>["clearPublished"];
  onOpen: (topic: IdeaTopic, sequence: IdeaTopic[]) => void;
  onSave: (topic: IdeaTopic) => void;
  onNote: (topic: IdeaTopic, note: string) => void;
  onStatus: (topic: IdeaTopic, status: WritingStatus) => void;
  onRemoveBrief?: (topic: IdeaTopic, style: AiBriefStyle) => boolean;
  onBrowseGolden: () => void;
  onReset: () => void;
}

const savedDate = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", timeZone: "Asia/Shanghai" });
const exportDate = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" });

function downloadBrief(entries: LibraryEntry[]) {
  const date = exportDate.format(new Date());
  downloadMarkdown(`trend-gap-brief-${date}.md`, libraryMarkdown(entries, date));
}

function LibraryOverview({ entries, active, onSelect }: {
  entries: LibraryEntry[]; active: LibraryFilter | null; onSelect: (filter: LibraryFilter) => void;
}) {
  const overview = libraryOverview(entries);
  return <section className="idea-overview" aria-label="选题库进度概览">
    <div className="idea-counts" role="group" aria-label="按进度筛选选题">
      <button type="button" aria-pressed={active === "all"} onClick={() => onSelect("all")}>
        总收藏 <b>{overview.total}</b>
      </button>
      {writingStatuses.map(status => <button key={status} type="button" data-stage={status}
        aria-pressed={active === status} onClick={() => onSelect(status)}>
        {statusLabels[status]} <b>{overview[status]}</b>
      </button>)}
      <button type="button" aria-pressed={active === "withNotes"} onClick={() => onSelect("withNotes")}>
        含备注 <b>{overview.withNotes}</b>
      </button>
    </div>
    <div className="idea-progress" aria-hidden="true">
      {writingStatuses.map(status => <span key={status} data-stage={status} style={{ flexGrow: overview[status] }} />)}
    </div>
  </section>;
}

function PublishedCleanup({ ids, hiddenCount, onConfirm }: {
  ids: string[]; hiddenCount: number; onConfirm: (ids: string[]) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return <div className="idea-cleanup" role="group" aria-label="清理已发布选题">
    <button type="button" className="idea-action idea-cleanup-trigger" aria-expanded={confirming}
      title={confirming ? undefined : "清理整个选题库中的已发布选题"} onClick={() => setConfirming(value => !value)}>
      <span aria-hidden={confirming || undefined}><Trash2 size={15} aria-hidden="true" />清理已发布 ({ids.length})</span>
      {confirming && <span>取消</span>}
    </button>
    {confirming && <>
      <button type="button" className="idea-action idea-confirm-cleanup" aria-describedby={hiddenCount ? "cleanup-scope" : undefined}
        onClick={() => { setConfirming(false); onConfirm(ids); }}>确认清理 {ids.length} 条</button>
      {hiddenCount > 0 && <small id="cleanup-scope">含当前筛选外的 {hiddenCount} 条</small>}
    </>}
  </div>;
}

function NotePreview({ note, terms }: { note: string; terms: HighlightTerms }) {
  const preview = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const box = preview.current;
    if (box) box.scrollTop = Math.max(0, (box.querySelector("mark")?.offsetTop ?? 0) - box.clientHeight / 3);
  }, [note, terms]);
  return <span className="idea-note-preview" ref={preview} aria-hidden="true">
    <HighlightedText text={note} terms={terms} />
  </span>;
}

export function Library({ entries, allEntries, query, gap, onQuery, onGap, searchRef, watchwords, onRestore, onClearPublished, onOpen,
  onSave, onNote, onStatus, onRemoveBrief, onBrowseGolden, onReset }: LibraryProps) {
  const type = gap ?? "all";
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [source, setSource] = useState<SourceId | null>(null);
  const [sort, setSort] = useState<LibrarySort>("updated");
  const [editor, setEditor] = useState<{ id: string; index: number }>();
  const highlights = useMemo(() => highlightTerms(query, "", null, []), [query]);
  const lookupTranslation = useCachedTranslationLookup();
  const [copyState, setCopyState] = useState<"ready" | "copied" | "error">("ready");
  const [importing, setImporting] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const publishedIds = allEntries.filter(entry => entry.status === "published").map(entry => entry.topic.id);
  const sourceOptions = useMemo(() => librarySourceOptions(allEntries), [allEntries]);
  // Forget a removed option, including when the whole control disappears.
  if (source && (sourceOptions.length < 2 || !sourceOptions.some(option => option.id === source))) setSource(null);
  const ordered = useMemo(() => sortLibrary(libraryEntriesFrom(entries, source), sort), [entries, source, sort]);
  const eligible = filterLibrary(ordered, type, "all", query, undefined, lookupTranslation);
  const counts = libraryStatusCounts(eligible);
  const visible = filter === "all" ? eligible : filterLibrary(eligible, "all", filter);
  const displayed = editor ? filterLibrary(ordered, type, filter, query, editor.id, lookupTranslation) : visible;
  if (editor) {
    // Auto-saving a note changes its update time. Keep the field in place until blur.
    const index = displayed.findIndex(entry => entry.topic.id === editor.id);
    if (index >= 0 && index !== editor.index) {
      const [editing] = displayed.splice(index, 1);
      displayed.splice(editor.index, 0, editing);
    }
  }

  const { list, nearby } = useNearbyTopics(displayed.map(({ topic }) => topic.id));
  useBilingualTranslations(displayed.filter(({ topic }) => nearby.has(topic.id)).map(({ topic }) => {
    const { id, title } = topicTranslationItem(topic);
    return { id, title };
  }));
  const highlight = (value: string) => <HighlightedText text={value} terms={highlights} />;

  useEffect(() => {
    if (copyState === "ready") return;
    const timer = window.setTimeout(() => setCopyState("ready"), 2500);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  function showAll() {
    setFilter("all");
    setSource(null);
    onReset();
  }

  function openEntry(topic: IdeaTopic) {
    onOpen(topic, libraryReadingSequence(displayed));
  }

  async function copyVisible() {
    try {
      await copyText(libraryMarkdown(visible, exportDate.format(new Date())));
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

  function chooseBackup() {
    fileInput.current?.click();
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
      <div className="idea-toolbar-group idea-filters">
        <div className="idea-search-sort">
          <label className="search-field idea-search"><Search size={15} aria-hidden="true" />
            <input ref={searchRef} type="search" aria-label="搜索选题库" placeholder="搜索标题、切入理由、备注或拆解"
              aria-keyshortcuts="/" value={query} onChange={event => onQuery(event.target.value)} />
            <kbd aria-hidden="true">/</kbd>
          </label>
          <label className="stream-sort idea-sort">
            <ArrowDownWideNarrow size={14} aria-hidden="true" />
            <select aria-label="选题库排序" value={sort} onChange={event => setSort(event.target.value as LibrarySort)}>
              <option value="updated">最近更新</option>
              <option value="gap">按缺口分</option>
              <option value="velocity">按流速</option>
            </select>
            <ChevronDown size={12} aria-hidden="true" />
          </label>
        </div>
        <div className="idea-filter-group">
          <label className="idea-filter">缺口类型
            <select value={type} onChange={event => onGap(event.target.value === "all" ? null : event.target.value as GapType)}>
              <option value="all">全部类型</option>
              {(Object.keys(gapLabels) as GapType[]).map(key => <option key={key} value={key}>{gapLabels[key]}</option>)}
            </select>
          </label>
          <label className="idea-filter">创作状态
            <select value={filter === "withNotes" ? "all" : filter} onChange={event => setFilter(event.target.value as WritingStatus | "all")}>
              <option value="all">全部状态 ({eligible.length})</option>
              {writingStatuses.map(key => <option key={key} value={key}>{statusLabels[key]} ({counts[key]})</option>)}
            </select>
          </label>
          {sourceOptions.length >= 2 && <label className="idea-filter idea-filter-source">来源平台
            <select value={source ?? "all"} onChange={event => setSource(event.target.value === "all" ? null : event.target.value as SourceId)}>
              <option value="all">全部平台</option>
              {sourceOptions.map(option => <option key={option.id} value={option.id}>{option.name} ({option.count})</option>)}
            </select>
          </label>}
        </div>
      </div>
      <div className="idea-toolbar-group">
        <button type="button" className="idea-action" onClick={copyVisible}
          disabled={!visible.length} title={`复制当前列表中的 ${visible.length} 条收藏`}>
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
            onClick={chooseBackup} disabled={importing}>
            <Upload size={15} aria-hidden="true" />{importing ? "导入中…" : "导入"}
          </button>
          <input type="file" ref={fileInput} aria-label="导入备份文件" accept=".json,application/json" hidden onChange={importFile} />
        </div>
        {publishedIds.length > 0 && <PublishedCleanup key={JSON.stringify(publishedIds)} ids={publishedIds}
          hiddenCount={publishedIds.length - visible.filter(entry => entry.status === "published").length}
          onConfirm={ids => {
            const { removedCount, failedCount } = onClearPublished(ids);
            setFeedback({ error: failedCount > 0, message: `已清理 ${removedCount} 条已发布选题。` +
              (failedCount ? `另有 ${failedCount} 条清理失败，可重试。` : "") });
            searchRef.current?.focus({ preventScroll: true });
          }} />}
      </div>
    </div>
    {allEntries.length > 0 && <LibraryOverview entries={allEntries}
      active={filter === "all" && (query.trim() || gap || source || entries.length < allEntries.length) ? null : filter}
      onSelect={selected => selected === "all" ? showAll() : setFilter(current => nextLibraryFilter(current, selected))} />}
    {feedback && <p className="idea-backup-feedback" role={feedback.error ? "alert" : "status"}>
      {feedback.error ? <CircleAlert size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
      {feedback.message}
    </p>}
    {displayed.length ? <div className="idea-records" ref={list}>
      {displayed.map((entry, index) => {
        const { topic, note, savedAt, status: currentStatus } = entry;
        const translation = lookupTranslation(topic);
        const matchedSummary = translation?.summaryZh && splitHighlights(translation.summaryZh, highlights).some(part => part.matched)
          ? topicTranslationItem(topic).summary : undefined;
        return <article className="idea-record" key={topic.id} data-topic-id={topic.id} onClick={event => {
          if (event.target instanceof Element && !event.target.closest("button, a, label, textarea, select, details")
            && !window.getSelection()?.toString()) openEntry(topic);
        }}>
          <div className="idea-record-meta">
            <div className="idea-record-scores">
              <Score value={topic.velocityScore} />
              {topic.gapType && <>
                <span className="idea-gap-score">缺口 {topic.gapScore}</span>
                <GapBadge type={topic.gapType} />
              </>}
            </div>
            <div className="idea-record-origin">
              <span className="idea-record-sources"><TopicSources topic={topic} /></span>
              <time dateTime={savedAt}>{savedDate.format(new Date(savedAt))} 收藏</time>
            </div>
            <div className="idea-record-actions">
              <select className="idea-status" aria-label={`创作状态：${topic.title}`} value={currentStatus}
                onChange={event => onStatus(topic, event.target.value as WritingStatus)}>
                {writingStatuses.map(key => <option key={key} value={key}>{statusLabels[key]}</option>)}
              </select>
              <CopyTopic entry={entry} />
              <button className="idea-remove" type="button" title="移除收藏" aria-label={`移除收藏：${topic.title}`} onClick={() => onSave(topic)}>
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
          <h2><button type="button" data-reader-trigger className="idea-open" onClick={() => openEntry(topic)}>
            <BilingualText original={topic.title} translation={translation?.titleZh} highlight={highlight} />
          </button></h2>
          {matchedSummary && <p className="bilingual-summary idea-search-summary">
            <BilingualText original={matchedSummary} translation={translation?.summaryZh} highlight={highlight} />
          </p>}
          {topic.gapReason && <p className="idea-reason">{highlight(topic.gapReason)}</p>}
          <label className="idea-notes">
            <span><PencilLine size={14} aria-hidden="true" />灵感备注</span>
            <span className="idea-note-field">
              <textarea rows={2} value={note} onChange={event => onNote(topic, event.target.value)}
                onFocus={() => setEditor({ id: topic.id, index })} onBlur={() => setEditor(undefined)}
                aria-label={`灵感备注：${topic.title}`} placeholder="记下切入角度或待核实的问题…" />
              {note && highlights.literals.size > 0 && topic.id !== editor?.id && <NotePreview note={note} terms={highlights} />}
            </span>
          </label>
          {entry.savedBriefs && <SavedAiBriefs briefs={entry.savedBriefs} highlight={highlight}
            onRemove={onRemoveBrief && (style => onRemoveBrief(topic, style))} />}
        </article>;
      })}
    </div> : <div className="idea-empty">
      <Bookmark size={26} strokeWidth={1.5} aria-hidden="true" />
      {allEntries.length ? <>
        <h2>没有符合筛选的收藏</h2>
        <button type="button" className="idea-action" onClick={showAll}>显示全部选题</button>
      </> : <>
        <h2>还没有收藏的选题</h2>
        <p>收藏感兴趣的话题，就能在这里记下切入角度、跟进写作进度。</p>
        <div className="idea-empty-actions">
          <button type="button" className="idea-action idea-browse-golden" onClick={onBrowseGolden}>去精选页看黄金选题</button>
          <button type="button" className="idea-action" onClick={chooseBackup} disabled={importing}>导入 JSON 备份</button>
        </div>
      </>}
    </div>}
  </section>;
}
