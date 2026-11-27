"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from "react";
import { ArrowDownWideNarrow, CalendarDays, ChevronDown, CircleAlert, Search, TrendingUp } from "lucide-react";
import { sources } from "@/config/sources";
import {
  defaultRankingSort, featuredCounts, filterFeaturedTopics, filterPublishedTopics, filterTopics, nextFeaturedFilter, projectTopics, sortFeaturedTopics, sortRankingTopics,
  topFiveTopics, visibleKeywords, type FeaturedFilter, type FeaturedSort, type QuickFilter, type RankingSort,
} from "@/lib/client/filters";
import { gapLabels, isArchived, type IdeaTopic } from "@/lib/client/model";
import { insightSlices } from "@/lib/client/insights";
import { isGoldenTopic } from "@/lib/client/opportunity";
import { detailNeighbors, moveTopicCursor, workspaceShortcut } from "@/lib/client/shortcuts";
import { copyText } from "@/lib/client/clipboard";
import { savedStatusesById, topicBriefMarkdown } from "@/lib/client/library";
import { hidePublishedKey, readHidePublished, writeHidePublished } from "@/lib/client/preferences";
import { historyWithSources, sourcesFromHistory } from "@/lib/client/source-history";
import { restoreSourceSelection, sourceSelectionLabel, writeSourcePreference } from "@/lib/client/source-presets";
import { tabLink } from "@/lib/client/tabs";
import { parseUrlState, urlForState, type RadarUrlState } from "@/lib/client/url-state";
import { highlightTerms } from "@/lib/client/highlight";
import { filterWatchedTopics, watchwordMatches } from "@/lib/client/watchwords";
import { HIGH_GAP_SCORE } from "@/lib/engine/gaps";
import type { GapType, SourceId, TopicCluster } from "@/lib/types";
import { DetailDrawer } from "./detail";
import { BackToTop } from "./back-to-top";
import { Digest } from "./digest";
import { categoryLabels, Feed, Ranking, rankingSortLabels, RightRail } from "./feed";
import { FilterSummary, type SearchWatchwords } from "./filter-summary";
import { Insights } from "./charts/insights";
import { Library, useLibrary } from "./library";
import { Navigation, views, type View } from "./navigation";
import { ShortcutHelp } from "./shortcut-help";
import { useRadar } from "./use-radar";
import { useWatchwords, WatchwordPanel } from "./watchwords";

const sourceIds = Object.values(sources).map(source => source.id);
const quickLabels: Record<QuickFilter, string> = { all: "全部", gap: "仅看内容缺口", overseas: "海外社区", cn: "中文社区" };
const featuredLabels: Record<FeaturedFilter, string> = { golden: "黄金选题", resonance: "跨平台共振", new: "新上榜" };
const sortLabels: Record<FeaturedSort, string> = { combined: "综合", velocity: "按流速", gap: "按缺口分", latest: "按最新" };
const dateLabel = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long", timeZone: "Asia/Shanghai" });
const emptyTopics: TopicCluster[] = [];
type CursorOrigin = "list" | "rail";

function replaceViewUrl(state: RadarUrlState) {
  const current = new URL(window.location.href);
  const next = urlForState(current, state);
  const entry = historyWithSources(window.history.state, state.enabledSources);
  if (next.href !== current.href || entry !== window.history.state) window.history.replaceState(entry, "", next);
}

function Loading() {
  return <div className="radar-skeleton" role="status" aria-label="正在加载情报">{[0,1,2].map(i=>
    <div key={i} aria-hidden="true"><i/><b/><b/><span/></div>
  )}</div>;
}

interface FeaturedControls {
  filter: FeaturedFilter | null;
  counts: Record<FeaturedFilter, number>;
  hasNewTopics: boolean;
  sort: FeaturedSort;
  onFilter: (filter: FeaturedFilter | null) => void;
  onSort: (sort: FeaturedSort) => void;
}

function Toolbar({ mode, query, searchRef, chartFilters, enabled, total, featured, hidePublished, shareState, watch, onHidePublished, onMode, onQuery, onClear }: {
  mode: QuickFilter; query: string; chartFilters: {label: string; clear: () => void}[]; enabled: SourceId[]; total?: number;
  shareState: RadarUrlState;
  watch: SearchWatchwords;
  searchRef: RefObject<HTMLInputElement | null>;
  featured?: FeaturedControls;
  hidePublished?: boolean;
  onHidePublished: (enabled: boolean) => void;
  onMode: (value: QuickFilter) => void; onQuery: (value: string) => void; onClear: () => void;
}) {
  const active = [mode === "all" ? "" : quickLabels[mode], featured?.filter && featuredLabels[featured.filter],
    hidePublished && "隐藏已发布",
    query.trim() && "搜索「"+query.trim()+"」",
    sourceSelectionLabel(enabled)].filter((label): label is string => Boolean(label));
  return <div className="stream-toolbar">
    <div className="filter-row"><div className="quick-filters" role="group" aria-label="筛选话题">{(Object.keys(quickLabels) as QuickFilter[]).map(key=>
      <button type="button" key={key} aria-pressed={mode === key && (key !== "all" || !featured?.filter)}
        onClick={() => { onMode(key); if (key === "all") featured?.onFilter(null); }}>{quickLabels[key]}</button>
    )}{featured && <span className="featured-pills">{(Object.keys(featuredLabels) as FeaturedFilter[])
      .filter(key => key !== "new" || featured.hasNewTopics || featured.filter === "new").map(key => (
      <button type="button" key={key} className="featured-pill" data-empty={featured.counts[key] === 0}
        aria-pressed={featured.filter === key} onClick={() => featured.onFilter(key)}>
        {featuredLabels[key]} <span className="filter-count">{key === "new" ? `(${featured.counts[key]})` : featured.counts[key]}</span>
      </button>
    ))}</span>}
    {hidePublished !== undefined && <button type="button" className="featured-pill" aria-pressed={hidePublished}
      onClick={() => onHidePublished(!hidePublished)}>隐藏已发布</button>}</div>
    <div className="stream-controls">
    <label className="search-field"><Search size={15}/><input ref={searchRef} type="search" aria-label="搜索话题"
      aria-keyshortcuts="/" placeholder="搜索关键词" value={query} onChange={e=>onQuery(e.target.value)}/>
      <kbd aria-hidden="true">/</kbd></label>
    {featured && <label className="stream-sort" title="精选排序，按最新使用主帖发布时间">
      <ArrowDownWideNarrow size={14} aria-hidden="true" />
      <select aria-label="精选排序" value={featured.sort} onChange={event => featured.onSort(event.target.value as FeaturedSort)}>
        {(Object.keys(sortLabels) as FeaturedSort[]).map(key => <option key={key} value={key}>{sortLabels[key]}</option>)}
      </select>
      <ChevronDown size={12} aria-hidden="true" />
    </label>}</div></div>
    <FilterSummary labels={active} chips={chartFilters} total={total ?? 0} shareState={shareState} watch={watch} onClear={onClear} />
  </div>;
}

export function RadarWorkspace() {
  const [view, setView] = useState<View>("feed");
  const [urlReady, setUrlReady] = useState(false);
  const [cursor, setCursor] = useState<{ id: string; origin: CursorOrigin } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [shortcutNotice, setShortcutNotice] = useState<{ text: string; detailId?: string } | null>(null);
  const navigate = useCallback((next: View) => {
    setCursor(null);
    setView(next);
  }, []);
  const searchRef = useRef<HTMLInputElement>(null);
  const pendingSearch = useRef(false);
  const { data, deltas, busy, error, cache, local, refresh: requestRefresh, autoRefresh, setAutoRefresh } = useRadar();
  const library = useLibrary();
  const savedStatuses = useMemo(() => savedStatusesById(library.entries), [library.entries]);
  const hasPublished = library.entries.some(entry => entry.status === "published");
  const [hidePublished, setHidePublished] = useState(false);
  useEffect(() => {
    const syncPreference = (event: StorageEvent) => {
      if (event.key === hidePublishedKey || event.key === null) setHidePublished(readHidePublished());
    };
    window.addEventListener("storage", syncPreference);
    return () => window.removeEventListener("storage", syncPreference);
  }, []);
  function changeHidePublished(enabled: boolean) {
    setHidePublished(enabled);
    writeHidePublished(enabled);
  }
  const watch = useWatchwords();
  const { setSelection: setWatchSelection } = watch;
  const [sourceSelection, setSourceSelection] = useState<SourceId[]>();
  const enabled = sourceSelection ?? sourceIds;
  const [feedMode, setFeedMode] = useState<QuickFilter>("all");
  const [feedChoice, setFeedFilter] = useState<FeaturedFilter | "prefer-golden" | null>(null);
  const [feedSort, setFeedSort] = useState<FeaturedSort>("combined");
  const [rankMode, setRankMode] = useState<QuickFilter>("all");
  const [rankSort, setRankSort] = useState<RankingSort>(defaultRankingSort);
  const [feedQuery, setFeedQuery] = useState("");
  const [rankQuery, setRankQuery] = useState("");
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [gap, setGap] = useState<GapType | null>(null);
  const [digestGap, setDigestGap] = useState<GapType | null>(null);
  const [libraryQuery, setLibraryQuery] = useState("");
  const [libraryGap, setLibraryGap] = useState<GapType | null>(null);
  const [detail, setDetail] = useState<IdeaTopic | null>(null);
  const [railOpen, setRailOpen] = useState(false);
  const [resetId, setResetId] = useState(0);
  const onFeed = view === "feed";
  const listView = onFeed || view === "ranking";
  const mode = onFeed ? feedMode : rankMode;
  const query = onFeed ? feedQuery : rankQuery;
  useEffect(() => {
    function restore() {
      const state = parseUrlState(new URL(window.location.href));
      navigate(state.view);
      setDetail(null);
      const restoredSources = restoreSourceSelection(state.enabledSources ?? sourcesFromHistory(window.history.state));
      setSourceSelection(restoredSources);
      setHidePublished(state.hidePublished ?? readHidePublished());
      switch (state.view) {
        case "feed":
        case "ranking":
          if (state.view === "feed") {
            setWatchSelection(state.watch ?? null);
            setFeedMode(state.mode);
            setFeedFilter(state.featured);
            setFeedQuery(state.q);
          } else {
            setRankMode(state.mode);
            setRankQuery(state.q);
          }
          setGap(state.gap);
          setKeyword(state.keyword);
          setCategory(state.category ?? null);
          break;
        case "digest":
          setDigestGap(state.gap);
          break;
        case "library":
          setLibraryGap(state.gap);
          setLibraryQuery(state.q);
          break;
      }
      replaceViewUrl({ ...state, enabledSources: restoredSources });
    }
    restore();
    setUrlReady(true);
    window.addEventListener("popstate", restore);
    window.addEventListener("hashchange", restore);
    return () => {
      window.removeEventListener("popstate", restore);
      window.removeEventListener("hashchange", restore);
    };
  }, [navigate, setWatchSelection]);
  const topics = useMemo(()=>projectTopics(data?.topics ?? emptyTopics, enabled, data ? Date.parse(data.fetchedAt) : 0),[data,enabled]);
  const hidingPublished = listView && hasPublished && hidePublished;
  const streamTopics = useMemo(() => filterPublishedTopics(topics, savedStatuses, hidingPublished), [topics, savedStatuses, hidingPublished]);
  const feedFilter = feedChoice === "prefer-golden"
    ? (streamTopics.some(isGoldenTopic) ? "golden" : null) : feedChoice;
  useEffect(() => {
    // The empty-library action can precede the first radar response.
    if (feedChoice === "prefer-golden" && (data || !busy)) setFeedFilter(feedFilter);
  }, [feedChoice, feedFilter, data, busy]);
  const watchSelection = onFeed ? watch.selection : null;
  const watchMatches = useMemo(() => {
    // A shared word can filter this visit without adding it to the recipient's watchlist.
    const word = watchSelection && watchSelection !== "any" ? watchSelection.word : null;
    const words = word && !watch.words.includes(word) ? [...watch.words, word] : watch.words;
    return watchwordMatches(streamTopics, words);
  }, [streamTopics, watch.words, watchSelection]);
  const highlights = useMemo(() => highlightTerms(query, keyword, watchSelection, watch.words), [query, keyword, watchSelection, watch.words]);
  const watchedTopics = useMemo(() => filterWatchedTopics(streamTopics, watchSelection, watchMatches), [streamTopics, watchSelection, watchMatches]);
  const base = useMemo(() => mode === "all" && !query.trim() ? watchedTopics : filterTopics(watchedTopics, mode, query, ""), [watchedTopics, mode, query]);
  const chartSelection = useMemo(() => ({ keyword, category, gap }), [keyword, category, gap]);
  const hasNewTopics = useMemo(() => Array.from(deltas.values()).some(delta => delta.kind === "new"), [deltas]);
  const filter = onFeed ? feedFilter : null;
  const activeGap = listView ? gap : view === "digest" ? digestGap : libraryGap;
  const activeQuery = listView ? query : view === "library" ? libraryQuery : "";
  const shareState = useMemo<RadarUrlState>(() => ({
    view, mode, featured: filter, gap: activeGap, keyword, q: activeQuery,
    category, enabledSources: sourceSelection, watch: watchSelection, hidePublished: hidingPublished,
  }), [view, mode, filter, activeGap, keyword, activeQuery, category, sourceSelection, watchSelection, hidingPublished]);
  useEffect(() => {
    if (urlReady) replaceViewUrl(shareState);
  }, [urlReady, shareState]);
  const filteredBase = useMemo(() => filterFeaturedTopics(base, filter, deltas), [base, filter, deltas]);
  const slices = useMemo(() => insightSlices(filteredBase, chartSelection), [filteredBase, chartSelection]);
  const shown = slices.shown;
  const counts = useMemo(() => {
    // Counts preview each pill under the other active constraints.
    const eligible = filteredBase === base ? shown : insightSlices(base, chartSelection).shown;
    return featuredCounts(eligible, deltas);
  }, [base, filteredBase, shown, chartSelection, deltas]);
  const words = useMemo(() => {
    if (!category && !gap && filteredBase === topics && enabled.length === sourceIds.length && data) return data.surgingKeywords;
    return visibleKeywords(slices.keywords);
  }, [category, gap, filteredBase, topics, enabled.length, data, slices.keywords]);
  const orderedTopics = useMemo(() => {
    if (view === "feed") return sortFeaturedTopics(shown, feedSort);
    return view === "ranking" ? sortRankingTopics(shown, rankSort) : shown;
  }, [shown, view, feedSort, rankSort]);
  const topTopics = useMemo(() => topFiveTopics(shown), [shown]);
  const railCursor = cursor?.origin === "rail";
  const readingOrder = railCursor ? topTopics : orderedTopics;
  const neighbors = detailNeighbors(listView ? readingOrder : null, detail?.id ?? null);
  function openListTopic(topic: TopicCluster, origin: CursorOrigin = "list") {
    setDetail(topic);
    setCursor({ id: topic.id, origin });
  }
  function stepDetail(direction: -1 | 1) {
    const next = direction === 1 ? neighbors?.next : neighbors?.previous;
    if (next && cursor) openListTopic(next, cursor.origin);
  }
  const cursorTopic = listView && cursor ? orderedTopics.find(topic => topic.id === cursor.id) : undefined;
  useEffect(() => {
    if (cursor && !cursorTopic && cursor.id !== detail?.id) setCursor(null);
  }, [cursor, cursorTopic, detail?.id]);
  useEffect(() => {
    if (!shortcutNotice) return;
    const timer = window.setTimeout(() => setShortcutNotice(null), 2200);
    return () => window.clearTimeout(timer);
  }, [shortcutNotice]);
  const savedVisible = useMemo(()=>library.entries.flatMap(entry=>{
    const original = entry.topic;
    if (isArchived(original)) return original.sourceIds.every(id=>enabled.includes(id)) ? [entry] : [];
    const [topic] = projectTopics([original],enabled,Date.parse(entry.savedAt));
    return topic ? [{...entry,topic}] : [];
  }),[library.entries,enabled]);
  const days = useMemo(()=>{
    if (!data) return [];
    return data.dailyDigests.some(day=>day.date === data.dailyDigest.date) || !data.dailyDigest.topTrend
      ? data.dailyDigests : [data.dailyDigest,...data.dailyDigests];
  },[data]);
  useEffect(()=>{
    setDetail(null);
    window.scrollTo(0,0);
    document.title = views[view].label+" · TrendGap Radar";
    if (pendingSearch.current) {
      searchRef.current?.focus();
      pendingSearch.current = false;
    }
  },[view]);
  function reset() {
    if (hidingPublished) changeHidePublished(false);
    setFeedFilter(null);
    watch.setSelection(null);
    setFeedMode("all"); setRankMode("all"); setFeedQuery(""); setRankQuery(""); setKeyword("");
    setGap(null); setDigestGap(null); setCategory(null); setLibraryGap(null); setLibraryQuery("");
    // Clearing a shared view must not overwrite the recipient's sidebar preferences.
    setSourceSelection(restoreSourceSelection() === undefined ? undefined : sourceIds);
    setResetId(value=>value+1);
  }
  function chooseSources(ids: SourceId[]) {
    setSourceSelection(ids.length === sourceIds.length ? undefined : ids);
    writeSourcePreference(ids);
    setCursor(null);
    setDetail(null);
  }
  function toggleSource(id:SourceId) {
    chooseSources(enabled.includes(id) ? enabled.filter(source=>source!==id) : [...enabled,id]);
  }
  function chooseFeaturedFilter(selected: FeaturedFilter | null) {
    setFeedFilter(nextFeaturedFilter(feedFilter, selected));
  }
  function browseGolden() {
    setFeedMode("all");
    setFeedQuery("");
    watch.setSelection(null);
    setKeyword("");
    setCategory(null);
    setGap(null);
    setFeedFilter("prefer-golden");
    navigate("feed");
  }
  function changeRankSort(next: RankingSort) {
    setRankSort(next);
    setCursor(null);
  }
  const highGaps = shown.filter(topic=>topic.gapType && topic.gapScore>=HIGH_GAP_SCORE).length;
  const subtext = data ? ({
    feed: `${shown.length} 个热点 · ${highGaps} 个高分内容缺口`,
    ranking: `${shown.length} 个话题，按${rankingSortLabels[rankSort.key]}${rankSort.direction === "desc" ? "降序" : "升序"}排列`,
    digest: `已归档 ${days.length} 天`,
    library: `已收藏 ${library.entries.length} 个选题`,
  })[view] : view === "library" ? `已收藏 ${library.entries.length} 个选题` : "";
  const failures = data?.sourceHealth.filter(s=>s.status!=="ok") ?? [];
  const status = data?.dataMode === "stale" ? "所有信源暂不可用，当前显示上次抓取的数据。" :
    data?.dataMode === "offline" ? "当前无法连接信源，可稍后重新抓取。" :
    data?.dataMode === "partial" && !local ? failures.map(s=>sources[s.source].name).join("、")+" 抓取不完整，已显示可用内容。" : "";
  const chartFilters = [
    ...(watchSelection ? [{ label: watchSelection === "any" ? "命中关注词" : "关注词「" + watchSelection.word + "」", clear: () => watch.setSelection(null) }] : []),
    ...(keyword ? [{label: "#" + keyword, clear: () => setKeyword("")}] : []),
    ...(category ? [{label: categoryLabels[category] ?? category, clear: () => setCategory(null)}] : []),
    ...(gap ? [{label: gapLabels[gap], clear: () => setGap(null)}] : []),
  ];
  const filtered = hidingPublished || mode!=="all" || Boolean(filter || query.trim()) || chartFilters.length > 0 || enabled.length!==sourceIds.length;
  const notice = error || (view === "library" ? "" : status);
  const selectedEntry = detail ? library.entries.find(entry=>entry.topic.id===detail.id) : undefined;
  function forStorage(topic: IdeaTopic) {
    if (view === "feed" || view === "ranking") return data?.topics.find(candidate=>candidate.id===topic.id) ?? topic;
    return topic;
  }
  function save(topic: IdeaTopic) { return library.toggle(forStorage(topic)); }
  function note(topic: IdeaTopic, value:string) { library.setNote(forStorage(topic),value); }
  function refresh() {
    const result = requestRefresh();
    if (result) setShortcutNotice({ text: result === "started" ? "已开始刷新信源" : "正在刷新信源…" });
  }
  function addSearchWatchword(query: string) {
    const { error, sessionOnly } = watch.add(query);
    setShortcutNotice({ text: error ?? (sessionOnly ? "已添加到关注词雷达，仅保存在当前页面" : "已添加到关注词雷达") });
  }
  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target instanceof Element ? event.target : document.activeElement;
    const search = searchRef.current;
    const editing = target?.closest("input, textarea, select, [role=textbox], [role=combobox]")
      || (target instanceof HTMLElement && target.isContentEditable);
    const control = target?.closest("button, a[href], summary, [role=button], [role=link], [role=switch]");
    const inReader = !helpOpen && detail && target?.closest("dialog.idea-dialog[open]")
      && (!editing || target?.matches('input[type="radio"]'));
    const scope = inReader ? "detail" : helpOpen || detail || document.querySelector("dialog[open]") ? "dialog"
      : search && target === search ? "search" : editing ? "editor" : control ? "control" : "page";
    const action = workspaceShortcut(event, scope, inReader ? !!neighbors : listView);
    if (!action) return;
    const activeTopic = inReader ? detail : cursorTopic;
    const detailId = inReader ? detail.id : undefined;
    switch (action) {
      case "detail-next":
      case "detail-previous":
        stepDetail(action === "detail-next" ? 1 : -1);
        break;
      case "cursor-next":
      case "cursor-previous":
        if (!orderedTopics.length) return;
        setCursor(previous => {
          const id = moveTopicCursor(orderedTopics, previous?.id ?? null, action === "cursor-next" ? 1 : -1);
          // A boundary key can return focus from a sidebar control to the same topic.
          return id ? { id, origin: "list" } : null;
        });
        break;
      case "open-topic":
        if (!cursorTopic) return;
        openListTopic(cursorTopic);
        break;
      case "toggle-save":
        if (!activeTopic) return;
        setShortcutNotice({ detailId, text: save(activeTopic) ? "已收藏到选题库" : "已从选题库移除" });
        break;
      case "copy-topic":
        if (!activeTopic) return;
        void copyText(topicBriefMarkdown(activeTopic, inReader ? selectedEntry : undefined)).then(
          () => setShortcutNotice({ detailId, text: "已复制选题简报" }),
          () => setShortcutNotice({ detailId, text: "复制失败，请检查浏览器剪贴板权限" }),
        );
        break;
      case "show-help":
        setHelpOpen(true);
        break;
      case "refresh":
        refresh();
        break;
      case "blur-search":
        search?.blur();
        break;
      case "focus-search":
        if (search) search.focus();
        else {
          pendingSearch.current = true;
          navigate("feed");
        }
        break;
      default:
        pendingSearch.current = false;
        navigate(action);
    }
    event.preventDefault();
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => onShortcut(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  return <div className="workspace">
    <a className="skip-link" href="#radar-main" onClick={e=>{e.preventDefault();document.getElementById("radar-main")?.focus();}}>跳到正文</a>
    <Navigation view={view} enabled={enabled} savedCount={library.entries.length} data={data} busy={busy} cache={cache} local={local} syncError={error}
      autoRefresh={autoRefresh} onAutoRefresh={setAutoRefresh} onRefresh={refresh} onView={navigate} onToggle={toggleSource}
      onPreset={chooseSources} onHelp={() => setHelpOpen(true)}/>
    <main id="radar-main" className="radar-main" tabIndex={-1}>
      <header className="page-mast"><div><h1>{views[view].label}</h1>{subtext && <p>{subtext}</p>}</div>
        {data && <div className="page-date"><CalendarDays size={15}/><time dateTime={data.checkedAt}>{dateLabel.format(new Date(data.checkedAt))}</time></div>}
      </header>
      {notice && <div className="source-notice sync-notice" role="status"><CircleAlert size={14}/><span>{notice}</span>
        <button type="button" disabled={busy} onClick={refresh}>重试刷新</button></div>}
      {listView && data && <Insights ranking={!onFeed} slices={slices} words={words} keyword={keyword}
        goldenCount={counts.golden} goldenSelected={filter === "golden"}
        onToggleGolden={() => chooseFeaturedFilter("golden")}
        category={category} gap={gap} selectedId={detail?.id ?? null} onKeyword={setKeyword}
        onCategory={setCategory} onGap={setGap} onOpen={openListTopic} />}
      {library.error && <p className="source-notice" role="status"><CircleAlert size={14}/>{library.error}</p>}
      <div className={onFeed?"content-grid with-rail":"content-grid"}>
        <div className="content-body">
          {listView && <Toolbar mode={mode} query={query} searchRef={searchRef} chartFilters={chartFilters} enabled={enabled} total={shown.length} shareState={shareState}
            watch={{ words: watch.words, add: addSearchWatchword }}
            hidePublished={hasPublished ? hidePublished : undefined} onHidePublished={changeHidePublished}
            featured={onFeed ? { filter, counts, hasNewTopics, sort: feedSort, onFilter: chooseFeaturedFilter, onSort: setFeedSort } : undefined}
            onMode={onFeed?setFeedMode:setRankMode} onQuery={onFeed?setFeedQuery:setRankQuery} onClear={reset}/>}
          {view === "library" ? <Library key={resetId} entries={savedVisible} allEntries={library.entries} watchwords={watch.words}
            query={libraryQuery} gap={libraryGap} onQuery={setLibraryQuery} onGap={setLibraryGap}
            searchRef={searchRef} onClearPublished={library.clearPublished} onBrowseGolden={browseGolden}
            onRestore={raw => {
              const result = library.restore(raw, watch.sessionOnly ? watch.words : undefined);
              watch.applyRestore(result.watchwords);
              return result;
            }}
            onReset={reset} onOpen={setDetail} onSave={save} onNote={note} onStatus={library.setStatus}/> :
            !data && busy ? <Loading/> : view === "digest" ? <Digest digests={days} enabled={enabled} savedStatuses={savedStatuses} onSave={save}
              visibleTopics={topics} fetchedAt={data?.fetchedAt} selectedGap={digestGap} onGapChange={setDigestGap} onOpen={setDetail} onReset={reset}/> :
            shown.length===0 ? <section className="empty-stream"><Search size={26}/><h2>{filtered ? "没有符合筛选条件的话题" : "暂无可用话题"}</h2><button onClick={filtered ? reset : refresh}>{filtered ? "重置筛选" : "重新抓取"}</button>
              {!filtered && days.length > 0 && <a className="archive-link" href={tabLink("digest")} onClick={event => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                navigate("digest");
              }}>查看最近日报</a>}</section> :
            onFeed ? <Feed topics={orderedTopics} deltas={deltas} cursor={cursor} suspendCursorFocus={!!detail || railCursor} highlights={highlights} savedStatuses={savedStatuses} onOpen={openListTopic} onSave={save}/> :
              <Ranking topics={orderedTopics} deltas={deltas} cursor={cursor} suspendCursorFocus={!!detail} highlights={highlights} savedStatuses={savedStatuses} sort={rankSort} onSort={changeRankSort} onOpen={openListTopic}/>}
        </div>
        {onFeed && <div className="right-column" data-expanded={railOpen}>
          <button type="button" className="mobile-rail-toggle" aria-expanded={railOpen} aria-controls="radar-insights" onClick={()=>setRailOpen(value=>!value)}>
            <TrendingUp size={15}/>热点 Top 5 与飙升词<ChevronDown size={15}/>
          </button>
          <div id="radar-insights">
            {!data && busy ? <Loading/> : <RightRail topTopics={topTopics} savedStatuses={savedStatuses} keywords={words} keyword={keyword}
              onOpen={topic => openListTopic(topic, "rail")} focusTopicId={railCursor && !detail ? cursor.id : undefined}
              onKeyword={value=>{setKeyword(value);setRailOpen(false);}} onRank={()=>navigate("ranking")}>
              <WatchwordPanel radar={watch} matches={watchMatches} keywords={words} onSelect={value => {
                watch.setSelection(value);
                if (!value || value === "any") setRailOpen(false);
              }}/>
            </RightRail>}
          </div>
        </div>}
      </div>
    </main>
    <BackToTop />
    {!detail && <div className="shortcut-notice" role="status">{!shortcutNotice?.detailId && shortcutNotice?.text}</div>}
    {helpOpen && <ShortcutHelp onClose={() => setHelpOpen(false)} />}
    {detail && <DetailDrawer topic={detail} status={selectedEntry?.status} note={selectedEntry?.note ?? ""} onClose={()=>setDetail(null)}
      shortcutNotice={shortcutNotice?.detailId === detail.id ? shortcutNotice.text : undefined}
      navigation={neighbors ? { index: neighbors.index, total: neighbors.total, onStep: stepDetail } : undefined}
      onSave={save} onNote={note} onStatus={library.setStatus}
      onCategory={listView ? value => { setCategory(value); setDetail(null); } : undefined}
      keywordChoices={listView && !isArchived(detail) ? words.map(word => word.term).filter(term => detail.keywords.includes(term)).slice(0, 3) : []}
      onKeyword={listView ? value => { setKeyword(value); setDetail(null); } : undefined}
      onGap={view !== "library" ? value => { (view === "digest" ? setDigestGap : setGap)(value); setDetail(null); } : undefined} />}
  </div>;
}
