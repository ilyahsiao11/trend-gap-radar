"use client";

import type { RefObject } from "react";
import { ArrowDownWideNarrow, ChevronDown, Search } from "lucide-react";
import type { FeaturedFilter, FeaturedSort, QuickFilter } from "@/lib/client/filters";
import { sourceSelectionLabel } from "@/lib/client/source-presets";
import type { RadarUrlState } from "@/lib/client/url-state";
import { parseVerticalFocus, verticalFocuses, verticalFocusLabels, type VerticalFocus } from "@/lib/client/vertical-focus";
import type { SourceId } from "@/lib/types";
import { FilterSummary, type NoiseSummary, type SearchWatchwords } from "./filter-summary";

const quickLabels: Record<QuickFilter, string> = { all: "全部", gap: "仅看内容缺口", overseas: "海外社区", cn: "中文社区" };
const featuredLabels: Record<FeaturedFilter, string> = { golden: "黄金选题", resonance: "跨平台共振", new: "新上榜" };
const sortLabels: Record<FeaturedSort, string> = { combined: "综合", value: "按创作价值", velocity: "按流速", gap: "按缺口分", latest: "按最新" };

interface ToolbarProps {
  searchRef: RefObject<HTMLInputElement | null>;
  chartFilters: { label: string; clear: () => void }[];
  enabled: SourceId[];
  total: number;
  shareState: RadarUrlState;
  watch: SearchWatchwords;
  counts: Record<FeaturedFilter, number>;
  hasNewTopics: boolean;
  feedSorting?: { value: FeaturedSort; change: (sort: FeaturedSort) => void };
  hidePublished?: boolean;
  hideLowSignal: boolean;
  lowSignalCount: number;
  muted?: NoiseSummary["muted"];
  onHidePublished: (enabled: boolean) => void;
  onHideLowSignal: (enabled: boolean) => void;
  onInfoGap: (enabled: boolean) => void;
  onFocusChange: (focus: VerticalFocus) => void;
  onFilter: (filter: FeaturedFilter | null) => void;
  onMode: (value: QuickFilter) => void;
  onQuery: (value: string) => void;
  onClear: () => void;
}

export function Toolbar({ searchRef, chartFilters, enabled, total, shareState, watch, counts, hasNewTopics,
  feedSorting, hidePublished, hideLowSignal, lowSignalCount, muted, onHidePublished, onHideLowSignal, onInfoGap, onFocusChange, onFilter, onMode, onQuery, onClear }: ToolbarProps) {
  const { mode, featured, q: query } = shareState;
  const feed = shareState.view === "feed";
  const infoGap = feed && Boolean(shareState.infoGap);
  const focus = feed ? shareState.focus ?? "all" : "all";
  const chips = focus === "all" ? chartFilters : [...chartFilters, {
    label: `主攻 ${verticalFocusLabels[focus]}`,
    clear: () => onFocusChange("all"),
  }];
  const active = [mode === "all" ? "" : quickLabels[mode], featured && featuredLabels[featured],
    hidePublished && "隐藏已发布", infoGap && "信息差", query.trim() && "搜索「" + query.trim() + "」", sourceSelectionLabel(enabled),
    feedSorting?.value === "value" && sortLabels.value,
  ].filter((label): label is string => Boolean(label));
  const filters = (Object.keys(featuredLabels) as FeaturedFilter[]).filter(key =>
    key !== "new" || (feed && (hasNewTopics || featured === "new")));
  return <div className="stream-toolbar">
    <div className="filter-row"><div className="quick-filters" role="group" aria-label="筛选话题">
      {(Object.keys(quickLabels) as QuickFilter[]).map(key =>
        <button type="button" key={key} aria-pressed={mode === key && (key !== "all" || !featured)}
          onClick={() => { onMode(key); if (key === "all") onFilter(null); }}>{quickLabels[key]}</button>
      )}
      <span className="featured-pills">{filters.map(key =>
        <button type="button" key={key} className="featured-pill" data-empty={counts[key] === 0}
          aria-pressed={featured === key} onClick={() => onFilter(key)}>
          {featuredLabels[key]} <span className="filter-count">{key === "new" ? `(${counts[key]})` : counts[key]}</span>
        </button>
      )}</span>
      {hidePublished !== undefined && <button type="button" className="featured-pill" aria-pressed={hidePublished}
        onClick={() => onHidePublished(!hidePublished)}>隐藏已发布</button>}
      <button id="stream-quality-toggle" type="button" className="featured-pill" aria-pressed={hideLowSignal}
        onClick={() => onHideLowSignal(!hideLowSignal)}>过滤低质</button>
      {feed && <button type="button" className="featured-pill" aria-pressed={infoGap}
        onClick={() => onInfoGap(!infoGap)}>信息差</button>}
    </div>
    <div className="stream-controls">
      <label className="search-field"><Search size={15}/><input ref={searchRef} type="search" aria-label="搜索话题"
        aria-keyshortcuts="/" placeholder="搜索关键词" value={query} onChange={e=>onQuery(e.target.value)}/>
        <kbd aria-hidden="true">/</kbd></label>
      {feedSorting && <label className="stream-sort" title="精选排序，按最新使用主帖发布时间">
        <ArrowDownWideNarrow size={14} aria-hidden="true" />
        <select aria-label="精选排序" value={feedSorting.value} onChange={event => feedSorting.change(event.target.value as FeaturedSort)}>
          {(Object.keys(sortLabels) as FeaturedSort[]).map(key => <option key={key} value={key}>{sortLabels[key]}</option>)}
        </select>
        <ChevronDown size={12} aria-hidden="true" />
      </label>}
      {feed && <label className="stream-sort stream-focus" data-active={focus !== "all" || undefined}
        title="主攻赛道影响综合排序、创作价值排序与跨区信息差亮点">
        <span aria-hidden="true">赛道</span>
        <select aria-label="主攻赛道" value={focus} onChange={event => onFocusChange(parseVerticalFocus(event.currentTarget.value))}>
          {verticalFocuses.map(option => <option key={option} value={option}>{verticalFocusLabels[option]}</option>)}
        </select>
        <ChevronDown size={12} aria-hidden="true" />
      </label>}
    </div></div>
    <FilterSummary labels={active} chips={chips} total={total} shareState={shareState} watch={watch} onClear={onClear}
      noise={{ lowSignal: hideLowSignal ? { count: lowSignalCount, clear: () => onHideLowSignal(false) } : undefined, muted }}/>
  </div>;
}
