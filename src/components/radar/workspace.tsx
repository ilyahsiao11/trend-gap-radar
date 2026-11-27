"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { CalendarDays, ChevronDown, CircleAlert, ListFilter, Search, TrendingUp, X } from "lucide-react";
import { sources } from "@/config/sources";
import { filterTopics, projectTopics, visibleKeywords, type QuickFilter } from "@/lib/client/filters";
import { isArchived, type IdeaTopic } from "@/lib/client/model";
import { HIGH_GAP_SCORE } from "@/lib/engine/gaps";
import type { SourceId, TopicCluster } from "@/lib/types";
import { DetailDrawer } from "./detail";
import { Digest } from "./digest";
import { Feed, Ranking, RightRail } from "./feed";
import { Library, useLibrary } from "./library";
import { Navigation, views, type View } from "./navigation";
import { useRadar } from "./use-radar";

const sourceIds = Object.values(sources).map(source => source.id);
const quickLabels: Record<QuickFilter, string> = { all: "全部", gap: "仅看内容缺口", overseas: "海外社区", cn: "中文社区" };
const dateLabel = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long", timeZone: "Asia/Shanghai" });
const emptyTopics: TopicCluster[] = [];

function watchHash(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}
function currentView(): View {
  const name = window.location.hash.slice(1);
  return Object.hasOwn(views, name) ? name as View : "feed";
}

function Loading() {
  return <div className="radar-skeleton" role="status" aria-label="正在加载情报">{[0,1,2].map(i=>
    <div key={i} aria-hidden="true"><i/><b/><b/><span/></div>
  )}</div>;
}

function Toolbar({ mode, query, keyword, enabledCount, total, onMode, onQuery, onClear }: {
  mode: QuickFilter; query: string; keyword: string; enabledCount: number; total?: number;
  onMode: (value: QuickFilter) => void; onQuery: (value: string) => void; onClear: () => void;
}) {
  const active = [mode === "all" ? "" : quickLabels[mode], keyword && "#"+keyword, query.trim() && "搜索「"+query.trim()+"」",
    enabledCount < sourceIds.length ? `${enabledCount} 个信源` : ""].filter(Boolean);
  return <div className="stream-toolbar">
    <div className="filter-row"><div className="quick-filters" role="group" aria-label="筛选话题">{(Object.keys(quickLabels) as QuickFilter[]).map(key=>
      <button type="button" key={key} aria-pressed={mode === key} onClick={()=>onMode(key)}>{quickLabels[key]}</button>
    )}</div>
    <label className="search-field"><Search size={15}/><input type="search" aria-label="搜索话题" placeholder="搜索关键词" value={query} onChange={e=>onQuery(e.target.value)}/></label></div>
    {active.length>0 && <div className="filter-summary"><ListFilter size={13}/><span>{active.join(" / ")}</span><span>{total ?? 0} 条</span><button onClick={onClear}><X size={12}/>清除筛选</button></div>}
  </div>;
}

export function RadarWorkspace() {
  const view = useSyncExternalStore(watchHash, currentView, (): View => "feed");
  const { data, busy, error, cache, refresh } = useRadar();
  const library = useLibrary();
  const [enabled, setEnabled] = useState<SourceId[]>(sourceIds);
  const [feedMode, setFeedMode] = useState<QuickFilter>("all");
  const [rankMode, setRankMode] = useState<QuickFilter>("all");
  const [feedQuery, setFeedQuery] = useState("");
  const [rankQuery, setRankQuery] = useState("");
  const [keyword, setKeyword] = useState("");
  const [detail, setDetail] = useState<IdeaTopic | null>(null);
  const [railOpen, setRailOpen] = useState(false);
  const [resetId, setResetId] = useState(0);
  const onFeed = view === "feed";
  const listView = onFeed || view === "ranking";
  const mode = onFeed ? feedMode : rankMode;
  const query = onFeed ? feedQuery : rankQuery;
  const topics = useMemo(()=>projectTopics(data?.topics ?? emptyTopics, enabled, data ? Date.parse(data.fetchedAt) : 0),[data,enabled]);
  const words = useMemo(()=>enabled.length === sourceIds.length && data ? data.surgingKeywords : visibleKeywords(topics),[enabled,data,topics]);
  const shown = useMemo(()=>filterTopics(topics,mode,query,onFeed ? keyword : ""),[topics,mode,query,keyword,onFeed]);
  const recommended = useMemo(()=>{
    const score = (topic:TopicCluster) => topic.velocityScore * 0.6 + topic.gapScore * 0.32 + topic.heatIndex * 0.08;
    return onFeed ? [...shown].sort((a,b)=>score(b)-score(a)) : shown;
  },[shown,onFeed]);
  const savedIds = useMemo(()=>new Set(library.entries.map(entry=>entry.topic.id)),[library.entries]);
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
  },[view]);
  function navigate(next: View) { window.location.hash = next; }
  function reset() {
    setFeedMode("all"); setRankMode("all"); setFeedQuery(""); setRankQuery(""); setKeyword("");
    setEnabled(sourceIds); setResetId(value=>value+1);
  }
  function toggleSource(id:SourceId) {
    setEnabled(list=>list.includes(id) ? list.filter(source=>source!==id) : [...list,id]);
    setDetail(null);
  }
  const highGaps = topics.filter(topic=>topic.gapType && topic.gapScore>=HIGH_GAP_SCORE).length;
  const subtext = data ? ({
    feed: `${topics.length} 个热点 · ${highGaps} 个高分内容缺口`,
    ranking: `${topics.length} 个话题，按当前流速排序`,
    digest: `已归档 ${days.length} 天`,
    library: `已收藏 ${library.entries.length} 个选题`,
  })[view] : view === "library" ? `已收藏 ${library.entries.length} 个选题` : "";
  const failures = data?.sourceHealth.filter(s=>s.status!=="ok") ?? [];
  const status = error || (data?.dataMode === "stale" ? "所有信源暂不可用，当前显示上次抓取的数据。" :
    data?.dataMode === "offline" ? "当前无法连接信源，可稍后重新抓取。" :
    data?.dataMode === "partial" ? failures.map(s=>sources[s.source].name).join("、")+" 抓取不完整，已显示可用内容。" : "");
  const filtered = mode!=="all" || Boolean(query.trim()) || (onFeed && Boolean(keyword)) || enabled.length!==sourceIds.length;
  const showNoticeRetry = (!listView || shown.length > 0 || filtered) &&
    (error || data?.dataMode === "offline" || data?.dataMode === "stale");
  const selectedEntry = detail ? library.entries.find(entry=>entry.topic.id===detail.id) : undefined;
  function forStorage(topic: IdeaTopic) {
    if (view === "feed" || view === "ranking") return data?.topics.find(candidate=>candidate.id===topic.id) ?? topic;
    return topic;
  }
  function save(topic: IdeaTopic) { library.toggle(forStorage(topic)); }
  function note(topic: IdeaTopic, value:string) { library.setNote(forStorage(topic),value); }
  return <div className="workspace">
    <a className="skip-link" href="#radar-main" onClick={e=>{e.preventDefault();document.getElementById("radar-main")?.focus();}}>跳到正文</a>
    <Navigation view={view} enabled={enabled} savedCount={library.entries.length} data={data} busy={busy} cache={cache} onRefresh={refresh} onView={navigate} onToggle={toggleSource}/>
    <main id="radar-main" className="radar-main" tabIndex={-1}>
      <header className="page-mast"><div><h1>{views[view].label}</h1>{subtext && <p>{subtext}</p>}</div>
        {data && <div className="page-date"><CalendarDays size={15}/><time dateTime={data.checkedAt}>{dateLabel.format(new Date(data.checkedAt))}</time></div>}
      </header>
      <div className="visualization-slots" data-view={view}>{["opportunity","heatmap","distribution","keywords"].map(id=><div key={id} data-visualization-slot={id}/>)}</div>
      {library.error && <p className="source-notice" role="status"><CircleAlert size={14}/>{library.error}</p>}
      <div className={onFeed?"content-grid with-rail":"content-grid"}>
        <div className="content-body">
          {listView && <Toolbar mode={mode} query={query} keyword={onFeed?keyword:""} enabledCount={enabled.length} total={shown.length} onMode={onFeed?setFeedMode:setRankMode} onQuery={onFeed?setFeedQuery:setRankQuery} onClear={reset}/>}
          {status && view !== "library" && <div className="source-notice" role="status"><CircleAlert size={14}/><span>{status}</span>{showNoticeRetry && <button disabled={busy} onClick={refresh}>重新抓取</button>}</div>}
          {view === "library" ? <Library key={resetId} entries={savedVisible} filtered={enabled.length!==sourceIds.length} onReset={reset} onOpen={setDetail} onSave={save} onNote={note}/> :
            !data && busy ? <Loading/> : view === "digest" ? <Digest digests={days} enabled={enabled} topics={topics} onOpen={setDetail} onReset={reset}/> :
            shown.length===0 ? <section className="empty-stream"><Search size={26}/><h2>{filtered ? "没有符合筛选条件的话题" : "暂无可用话题"}</h2><button onClick={filtered ? reset : refresh}>{filtered ? "重置筛选" : "重新抓取"}</button>
              {!filtered && days.length > 0 && <a className="archive-link" href="#digest">查看最近日报</a>}</section> :
            onFeed ? <Feed topics={recommended} savedIds={savedIds} onOpen={setDetail} onSave={save}/> : <Ranking topics={shown} onOpen={setDetail}/>}
        </div>
        {onFeed && <div className="right-column" data-expanded={railOpen}>
          <button type="button" className="mobile-rail-toggle" aria-expanded={railOpen} aria-controls="radar-insights" onClick={()=>setRailOpen(value=>!value)}>
            <TrendingUp size={15}/>热点 Top 5 与飙升词<ChevronDown size={15}/>
          </button>
          <div id="radar-insights">
            {!data && busy ? <Loading/> : <RightRail topics={topics} keywords={words} keyword={keyword} onOpen={setDetail}
              onKeyword={value=>{setKeyword(value);setRailOpen(false);}} onRank={()=>navigate("ranking")}/>}
          </div>
        </div>}
      </div>
    </main>
    {detail && <DetailDrawer topic={detail} saved={!!selectedEntry} note={selectedEntry?.note ?? ""} onClose={()=>setDetail(null)} onSave={save} onNote={note}/>}
  </div>;
}
