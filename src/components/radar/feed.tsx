"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from "react";
import {
  ArrowDown, ArrowDownRight, ArrowRight, ArrowUp, ArrowUpDown, ArrowUpRight, BookOpen, Bookmark, Check,
  ChevronDown, Flame, GitCompareArrows, Layers, Lightbulb,
  MessageSquare, Minus, ThumbsUp, TrendingUp, TriangleAlert,
} from "lucide-react";
import { isBoardSource, sources } from "@/config/sources";
import { topicExcerpt } from "@/lib/engine/excerpt";
import { getLowSignalReason, lowSignalReasonLabels } from "@/lib/engine/quality";
import type { SurgingKeyword } from "@/lib/engine/reports";
import { clipExcerptText } from "@/lib/excerpt-text";
import type { GapType, SourceId, SourceItem, TopicCluster } from "@/lib/types";
import type { TopicDelta, TopicDeltas } from "@/lib/client/deltas";
import { nextRankingSort, type RankingSort, type RankingSortKey } from "@/lib/client/filters";
import { saveButtonLabel, statusLabels, type SavedStatuses, type WritingStatus } from "@/lib/client/library";
import { categoryLabels, discussionLabel, discussionUrl, gapLabels, isArchived, trendLabels, type IdeaTopic } from "@/lib/client/model";
import { splitHighlights, type HighlightTerms } from "@/lib/client/highlight";
import { formatMagnitude, interactionCount, topicInteractions } from "@/lib/client/interactions";
import { useBilingualTranslations } from "@/lib/client/translations";
import { needsZhTranslation, topicTranslationItem, type Translation } from "@/lib/translation-shared";
import { BilingualText } from "./bilingual-text";
import { CopyTopic } from "./copy-topic";
import { DiscussionLink } from "./discussion-link";
import { useNearbyTopics } from "./use-nearby-topics";
import "./feed.css";

export { categoryLabels };
const gapIcons = { tutorial: BookOpen, alternative: GitCompareArrows, pain_point: TriangleAlert, deep_dive: Layers };
const dateFormat = new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", timeZone: "Asia/Shanghai" });
const pageSize = 24;

type TopicAction = (topic: TopicCluster) => void;
type TopicList = { topics: TopicCluster[]; onOpen: TopicAction };
type CursorProps = { cursor: { id: string } | null; suspendCursorFocus?: boolean };

export function SourceDots({ ids }: { ids: SourceId[] }) {
  const label = "覆盖社区 · " + ids.map(id => sources[id].name).join("、");
  return <span className="feed-dots" role="img" aria-label={label} title={label}>
    {ids.map(id => <span key={id} className="feed-dot" title={ids.length > 1 ? sources[id].name + " · " + label : label}
      style={{ "--source-color": sources[id].color } as CSSProperties} />)}
  </span>;
}

export function TopicSources({ topic }: { topic: IdeaTopic }) {
  const ids = [...new Set(topic.sourceIds)];
  // Summary-only archives store the primary source first.
  const primary = isArchived(topic) ? ids[0] : topic.primaryItem.source;
  return <><SourceDots ids={ids} />
    <span>{sources[primary].name}{ids.length > 1 && ` 等 ${ids.length} 个平台`}</span></>;
}

export function GapBadge({ type }: { type: GapType }) {
  const Icon = gapIcons[type];
  return <span className="feed-gap-badge" style={{ "--gap-color": `var(--${type})` } as CSSProperties}>
    <Icon size={12} aria-hidden="true" />{gapLabels[type]}
  </span>;
}

type Resonance = NonNullable<TopicCluster["resonance"]>;

export function ResonanceBadge({ resonance }: { resonance: Resonance }) {
  const { entity, kind, semanticReason } = resonance;
  const semantic = kind === "semantic";
  const label = semantic ? "语义共振" : "共振";
  const title = semantic
    ? [label, entity, semanticReason].filter(Boolean).join(" · ")
    : `跨平台共振 · ${entity}`;
  return <span className="feed-rank-resonance" data-kind={kind} title={title}>{label}</span>;
}

export function SemanticResonanceNote({ resonance }: { resonance?: Resonance }) {
  if (resonance?.kind !== "semantic" || !resonance.semanticReason) return null;
  return <p className="semantic-resonance-note"><strong>语义共振</strong>{` · ${resonance.semanticReason}`}</p>;
}

function NewBadge() {
  return <span className="feed-new" role="img" aria-label="新上榜" title="新上榜">新</span>;
}

export function WritingStatusBadge({ status }: { status: WritingStatus }) {
  return <span className="writing-status-badge" data-status={status}
    title={`已收入选题库 · ${statusLabels[status]}`}>{statusLabels[status]}</span>;
}

export function Score({ value, increase }: { value: number; increase?: number }) {
  const change = increase === undefined ? "" : `，全站流速较上次快照提升 ${increase} 分`;
  return <span className="feed-score" role="img" title={`流速 ${value} / 100${change}`} aria-label={`流速 ${value} 分${change}`}>
    <Flame aria-hidden="true" size={13} strokeWidth={2.1} />{value}
    {increase !== undefined && <span className="feed-increase">↑ +{increase}</span>}
  </span>;
}

export function Sparkline({ values }: { values: number[] }) {
  const points = values.map((n, i) => [
    2 + i * 92 / Math.max(1, values.length - 1), 26 - Math.max(0, Math.min(100, n)) * 0.24,
  ]);
  const last = points.at(-1);
  const labels = values.map((score, i) => {
    const hours = values.length > 1 ? Math.round(24 * (values.length - 1 - i) / (values.length - 1) * 10) / 10 : 0;
    return (hours ? hours + " 小时前" : "当前") + " · " + score + " 分";
  });
  const label = "24 小时估算流速 · " + (labels.join("，") || "暂无数据");
  return <svg className="feed-sparkline" viewBox="0 0 96 28" preserveAspectRatio="none" role="img"
    aria-label={label}>
    <title>{`${label}`}</title>
    <path d="M2 26H94" stroke="var(--line)" strokeDasharray="2 3" />
    <polyline points={points.map(point => point.join(",")).join(" ")} fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    {last && <circle cx={last[0]} cy={last[1]} r="2" fill="currentColor" />}
    {points.map(([x], index) => {
      const left = index === 0 ? 0 : (points[index - 1][0] + x) / 2;
      const right = index === points.length - 1 ? 96 : (x + points[index + 1][0]) / 2;
      return <rect key={index} x={left} width={right-left} height="28" fill="transparent">
        <title>{`${labels[index]}（估算流速）`}</title>
      </rect>;
    })}
  </svg>;
}

function timeLabel(date: Date) {
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} 小时前`;
  if (minutes < 10080) return `${Math.floor(minutes / 1440)} 天前`;
  return dateFormat.format(date);
}

export function SourceTimestamp({ item }: { item: SourceItem }) {
  const timestamp = item.publishedAt ?? undefined;
  const date = timestamp ? new Date(timestamp) : null;
  const hasDate = date !== null && Number.isFinite(date.getTime());
  if (!hasDate && !isBoardSource(item.source)) return null;
  return <>
    <span className="feed-meta-sep" aria-hidden="true">·</span>
    {hasDate
      ? <time dateTime={timestamp} title={timestamp}>{timeLabel(date)}</time>
      : <span>实时热榜</span>}
  </>;
}

function RelatedDiscussion({ topic }: { topic: TopicCluster }) {
  const { resonance } = topic;
  const semantic = resonance?.kind === "semantic";
  const others = topic.sourceIds.filter(id => id !== topic.primaryItem.source);
  return <details className="feed-related">
    <summary>
      <span>{others.length ? `另外 ${others.length} 个社区也在讨论` : `同社区还有 ${topic.relatedItems.length} 条讨论`}
        {!semantic && resonance && <> {resonance.entity}</>}</span>
      {semantic && <ResonanceBadge resonance={resonance} />}
      <ChevronDown size={13} aria-hidden="true" />
    </summary>
    <SemanticResonanceNote resonance={resonance} />
    <ul>{topic.relatedItems.map(item => <li key={`${item.source}-${item.id}`}>
      <span>{sources[item.source].name}</span>
      <DiscussionLink url={discussionUrl(item)} iconSize={11}>{discussionLabel(item)}</DiscussionLink>
    </li>)}</ul>
  </details>;
}

export function TopicExcerptText({ topic, compact = false, translationInput, translation, highlight }: {
  topic: IdeaTopic;
  compact?: boolean;
  translationInput?: string;
  translation?: string;
  highlight?: (text: string) => ReactNode;
}) {
  const excerpt = topicExcerpt(topic);
  if (!excerpt) return null;

  const primarySource = isArchived(topic) ? topic.sourceIds[0] : topic.primaryItem.source;
  const source = excerpt.kind === "source" ? excerpt.source : undefined;
  const label = excerpt.kind === "highlight" ? "看点："
    : source && source !== primarySource ? `${sources[source].name}摘要：` : undefined;
  const translatedOriginal = excerpt.kind === "source" && translation ? translationInput : undefined;
  const original = translatedOriginal ?? (compact ? clipExcerptText(excerpt.text, 210) : excerpt.text);
  return <p className={compact ? "feed-summary" : "idea-description"} data-excerpt-kind={excerpt.kind}
    data-excerpt-source={source}>
    <BilingualText original={original} translation={translatedOriginal ? translation : undefined} highlight={highlight}
      before={label && <span className="topic-excerpt-label">{label}</span>} />
  </p>;
}

export function HighlightedText({ text, terms }: { text: string; terms: HighlightTerms }) {
  return splitHighlights(text, terms).map((part, index) =>
    part.matched ? <mark className="radar-highlight" key={index}>{part.text}</mark> : part.text);
}

function CardInteractions({ topic }: { topic: TopicCluster }) {
  const { points, comments, heat } = topicInteractions([topic.primaryItem, ...topic.relatedItems]);
  const repliesLabel = topic.sourceIds.includes("zhihu") ? "回答或评论" : "评论";
  return <>
    {heat && !points
      ? <span className="feed-interaction" title={`${sources[heat.source].name} · 平台热度 ${interactionCount.format(heat.value)}`}>
        {heat.source !== topic.primaryItem.source && `${sources[heat.source].name} `}{formatMagnitude(heat.value, "热度")}
      </span>
      : points !== null && <span className="feed-interaction" aria-label={`获赞 ${points}`}
        title="已采集的赞数"><ThumbsUp size={13} />{interactionCount.format(points)}</span>}
    {comments !== null && <span className="feed-interaction" aria-label={`${repliesLabel} ${comments}`}
      title={`已采集的${repliesLabel}数`}><MessageSquare size={13} />{interactionCount.format(comments)}</span>}
  </>;
}

function TopicCard({ topic, delta, status, highlights, focused, editorialValue, onOpen, onSave, onHideLowSignal, cursorRef, translationInput, translation }: {
  topic: TopicCluster; status?: WritingStatus; highlights: HighlightTerms; onOpen: TopicAction; onSave: TopicAction;
  delta?: TopicDelta;
  focused: boolean;
  editorialValue?: number;
  onHideLowSignal?: () => void;
  cursorRef?: RefObject<HTMLButtonElement | null>;
  translationInput?: string;
  translation?: Translation;
}) {
  const primary = topic.primaryItem;
  const saveLabel = saveButtonLabel(status);
  const saveAction = status ? `已收藏 · ${statusLabels[status]}，从选题库移除` : "收藏到选题库";
  const highlight = (value: string) => <HighlightedText text={value} terms={highlights} />;
  const lowSignalReason = topic.lowSignal && onHideLowSignal ? getLowSignalReason(topic) : undefined;
  const lowSignalLabel = lowSignalReason ? `低质 · ${lowSignalReasonLabels[lowSignalReason]}` : "低质";
  function openFromSurface(event: MouseEvent<HTMLElement>) {
    if ((event.target as Element).closest("button, a, details") || window.getSelection()?.toString()) return;
    onOpen(topic);
  }
  return <article className="feed-card" data-topic-id={topic.id} data-cursor={cursorRef ? true : undefined} onClick={openFromSurface}>
    <div className="feed-meta">
      <Score value={topic.velocityScore} increase={delta?.kind === "warming" ? delta.increase : undefined} />
      {delta?.kind === "new" && <NewBadge />}
      <span className="feed-primary-source"><i style={{ backgroundColor: sources[primary.source].color }} />{sources[primary.source].name}</span>
      <SourceTimestamp item={primary} />
      <div className="feed-tags">
        <span className="feed-domain">{categoryLabels[topic.category] ?? topic.category}</span>
        {editorialValue !== undefined && <span className="feed-value" title="规则评分，主攻赛道加分仅用于排序">价值 {editorialValue}</span>}
        {focused && <span className="feed-focus" title="符合主攻赛道">主攻</span>}
        {topic.lowSignal && onHideLowSignal && <button className="feed-low-signal" type="button" data-reason={lowSignalReason}
          title="开启「过滤低质」，隐藏所有低质话题" aria-label={`${lowSignalLabel}，开启「过滤低质」`}
          onClick={onHideLowSignal}>{lowSignalLabel}</button>}
      </div>
    </div>
    <h2 className="feed-title"><button className="feed-open-topic" ref={cursorRef} type="button" aria-current={cursorRef ? true : undefined}
      onClick={() => onOpen(topic)}><BilingualText original={topic.title} translation={translation?.titleZh} highlight={highlight} /></button></h2>
    <TopicExcerptText topic={topic} compact translationInput={translationInput} translation={translation?.summaryZh} highlight={highlight} />
    {topic.gapType && <div className="feed-opportunity" data-priority={topic.gapScore >= 80 ? "high" : undefined}>
      <div className="feed-opportunity-head"><Lightbulb size={14} aria-hidden="true" />
        <strong>选题切入点</strong><GapBadge type={topic.gapType} />
        <span className="feed-gap-score">缺口 {topic.gapScore}</span>
      </div>
      <p>{topic.gapReason}</p>
    </div>}
    {topic.relatedItems.length > 0 && <RelatedDiscussion topic={topic} />}
    <footer className="feed-card-foot">
      <span className="feed-coverage" title="覆盖平台"><SourceDots ids={topic.sourceIds} />{topic.sourceIds.length} 个平台</span>
      <CardInteractions topic={topic} />
      <div className="feed-card-actions">
        <CopyTopic topic={topic} />
        <button className="feed-save" type="button" onClick={() => onSave(topic)} aria-pressed={!!status}
          title={saveAction} aria-label={saveAction}>
          {status ? <Check size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}{saveLabel}
        </button>
      </div>
    </footer>
  </article>;
}

function More({ remaining, onClick }: { remaining: number; onClick: () => void }) {
  return remaining > 0 && <button type="button" className="feed-more" onClick={onClick}>
    加载更多（{remaining}）<ChevronDown size={14} /></button>;
}

function useCursorPage(topics: TopicCluster[], cursor: CursorProps["cursor"], suspendFocus: boolean) {
  const [limit, setLimit] = useState(pageSize);
  const cursorRef = useRef<HTMLButtonElement>(null);
  const index = cursor ? topics.findIndex(topic => topic.id === cursor.id) : -1;
  // Reveal the next page before committing focus to an item beyond the current page.
  if (index >= limit) setLimit((Math.floor(index / pageSize) + 1) * pageSize);

  useEffect(() => {
    const button = cursorRef.current;
    if (!button || suspendFocus || document.querySelector("dialog[open]")) return;
    button.focus({ preventScroll: true });
    button.closest("[data-topic-id]")?.scrollIntoView({
      block: "nearest", inline: "nearest",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }, [cursor, suspendFocus]);

  return { limit, cursorRef, showMore: () => setLimit(size => size + pageSize) };
}

function useVisibleListTranslations(topics: TopicCluster[], limit: number) {
  const entries = useMemo(() => topics.slice(0, limit).map(topic => ({ topic, input: topicTranslationItem(topic) })), [topics, limit]);
  const { list, nearby } = useNearbyTopics(entries.map(({ topic }) => topic.id));
  const items = useMemo(() => entries.filter(({ topic }) => nearby.has(topic.id)).map(({ input }) => input), [entries, nearby]);
  const translations = useBilingualTranslations(items);
  return { list, entries, translations };
}

export function Feed({ topics, deltas, savedStatuses, highlights, focusTopicIds, editorialValues, onHideLowSignal, onOpen, onSave, cursor,
  suspendCursorFocus = false }: TopicList & CursorProps & {
  deltas: TopicDeltas; savedStatuses: SavedStatuses; highlights: HighlightTerms; onSave: TopicAction;
  focusTopicIds?: ReadonlySet<string>;
  editorialValues?: ReadonlyMap<string, number>;
  onHideLowSignal?: () => void;
}) {
  const { limit, cursorRef, showMore } = useCursorPage(topics, cursor, suspendCursorFocus);
  const { list, entries, translations } = useVisibleListTranslations(topics, limit);
  return <div className="feed-stream" ref={list}>
    {entries.map(({ topic, input }) => <TopicCard key={topic.id} topic={topic} delta={deltas.get(topic.id)} status={savedStatuses.get(topic.id)}
      highlights={highlights} onOpen={onOpen} onSave={onSave} cursorRef={topic.id === cursor?.id ? cursorRef : undefined}
      focused={Boolean(!topic.lowSignal && focusTopicIds?.has(topic.id))} editorialValue={editorialValues?.get(topic.id)}
      onHideLowSignal={onHideLowSignal} translationInput={input.summary} translation={translations[input.id]} />)}
    <More remaining={topics.length - limit} onClick={showMore} />
  </div>;
}

export const rankingSortLabels: Record<RankingSortKey, string> = {
  platforms: "覆盖平台", heat: "热度", velocity: "流速",
};
type RankingControls = { sort: RankingSort; onSort: (next: RankingSort) => void };

function SortHeading({ column, sort, onSort }: RankingControls & { column: RankingSortKey }) {
  const active = sort.key === column;
  const next = nextRankingSort(sort, column);
  const Icon = !active ? ArrowUpDown : sort.direction === "desc" ? ArrowDown : ArrowUp;
  return <span role="columnheader" aria-sort={active ? (sort.direction === "desc" ? "descending" : "ascending") : undefined}>
    <button type="button" className="feed-rank-sort" onClick={() => onSort(next)}
      title={`按${rankingSortLabels[column]}${next.direction === "desc" ? "降序" : "升序"}排列`}>
      {rankingSortLabels[column]}<Icon size={12} aria-hidden="true" />
    </button>
  </span>;
}

export function Ranking({ topics, deltas, savedStatuses, highlights, onOpen, cursor, suspendCursorFocus = false, sort, onSort }: TopicList & CursorProps & RankingControls & {
  deltas: TopicDeltas; savedStatuses: SavedStatuses; highlights: HighlightTerms;
}) {
  const { limit, cursorRef, showMore } = useCursorPage(topics, cursor, suspendCursorFocus);
  const { list, entries, translations } = useVisibleListTranslations(topics, limit);
  return <div className="feed-ranking" ref={list}>
    <div role="table" aria-label="飙升榜">
      <div className="feed-rank-columns feed-rank-head" role="row">
        <span role="columnheader" className="feed-rank-heading-label">排名</span>
        <span role="columnheader" className="feed-rank-heading-label">话题</span>
        <SortHeading column="platforms" sort={sort} onSort={onSort} />
        <span role="columnheader" className="feed-rank-heading-label">24h 估算走势</span>
        <SortHeading column="heat" sort={sort} onSort={onSort} />
        <SortHeading column="velocity" sort={sort} onSort={onSort} />
      </div>
      {entries.map(({ topic, input }, index) => {
        const TrendIcon = topic.trendStatus === "cooling" ? ArrowDownRight : topic.trendStatus === "steady" ? Minus : ArrowUpRight;
        const current = topic.id === cursor?.id;
        const delta = deltas.get(topic.id);
        const status = savedStatuses.get(topic.id);
        const translation = translations[input.id];
        const summary = input.summary;
        const highlight = (value: string) => <HighlightedText text={value} terms={highlights} />;
        return <div key={topic.id} role="row" className="feed-rank-columns feed-rank-row"
          data-topic-id={topic.id} data-cursor={current || undefined} onClick={event => {
            event.currentTarget.querySelector("button")?.focus({ preventScroll: true });
            onOpen(topic);
          }}>
          <span role="cell" className="feed-rank-num">{index + 1}</span>
          <span role="cell" className="feed-rank-title">
            <button type="button" className="feed-rank-open" ref={current ? cursorRef : undefined} aria-current={current || undefined}>
              <BilingualText original={topic.title} translation={translation?.titleZh} highlight={highlight}
                before={delta?.kind === "new" && <NewBadge />} after={status && <> <WritingStatusBadge status={status} /></>} />
            </button>
            {summary && needsZhTranslation(summary) && <span className="bilingual-summary bilingual-summary-compact feed-rank-summary">
              <BilingualText original={summary} translation={translation?.summaryZh} highlight={highlight} />
            </span>}
            {(topic.gapType || topic.resonance) && <span className="feed-rank-badges">
              {topic.gapType && <GapBadge type={topic.gapType} />}
              {topic.resonance && <ResonanceBadge resonance={topic.resonance} />}
            </span>}
          </span>
          <span role="cell" className="feed-rank-sources"><SourceDots ids={topic.sourceIds} />{topic.sourceIds.length} 个平台</span>
          <span role="cell" className="feed-rank-trend" data-trend={topic.trendStatus}><Sparkline values={topic.sparkline} />
            <span><TrendIcon size={12} aria-hidden="true" />{trendLabels[topic.trendStatus]}</span></span>
          <span role="cell" className="feed-rank-heat" aria-label={`热度指数 ${topic.heatIndex}`}><span>热度 </span>{topic.heatIndex}</span>
          <span role="cell" className="feed-rank-score">
            <Score value={topic.velocityScore} increase={delta?.kind === "warming" ? delta.increase : undefined} />
          </span>
        </div>;
      })}
    </div>
    <More remaining={topics.length - limit} onClick={showMore} />
  </div>;
}

export function RightRail({ topTopics, savedStatuses, focusTopicId, keywords, keyword, highlights, onOpen, onRank, onKeyword, children }: {
  topTopics: readonly TopicCluster[]; savedStatuses: SavedStatuses; focusTopicId?: string; onOpen: TopicAction;
  keywords: SurgingKeyword[]; keyword: string; onKeyword: (term: string) => void; onRank: () => void;
  highlights?: HighlightTerms; children: ReactNode;
}) {
  const focusRef = useRef<HTMLButtonElement>(null);
  const headlines = topTopics.map(topic => {
    const { id, title } = topicTranslationItem(topic);
    return { id, title };
  });
  const translations = useBilingualTranslations(headlines);
  const highlight = highlights && ((value: string) => <HighlightedText text={value} terms={highlights} />);
  useEffect(() => { focusRef.current?.focus(); }, [focusTopicId]);

  return <aside className="radar-rail" aria-label="热点、飙升词与关注词">
    <section className="feed-rail-panel">
      <div className="feed-rail-head"><h2>{topTopics.length > 0 && <span className="feed-rank-bars" aria-hidden="true">
        {topTopics.map(topic => <i key={topic.id} style={{ height: `${Math.max(2, topic.velocityScore * 0.16)}px` }} />)}
      </span>}当前热点 <small>Top 5</small></h2>
        <button type="button" className="feed-rail-link" onClick={onRank} aria-label="查看完整飙升榜" title="查看完整飙升榜"><ArrowRight size={16} /></button>
      </div>
      {topTopics.length ? <ol className="feed-top-list">{topTopics.map((topic, index) => {
        const status = savedStatuses.get(topic.id);
        const multiPlatform = topic.sourceIds.length >= 2;
        return <li key={topic.id}>
          <button type="button" ref={topic.id === focusTopicId ? focusRef : undefined}
            data-rail-topic-id={topic.id} aria-haspopup="dialog" onClick={() => onOpen(topic)}>
            <span className="feed-top-index">{String(index + 1).padStart(2, "0")}</span>
            <span>
              <span className="feed-top-title"><BilingualText original={topic.title}
                translation={translations[headlines[index].id]?.titleZh} highlight={highlight} /></span>
              {(multiPlatform || status) && <span className="feed-top-meta">
                {multiPlatform && <span title={topic.sourceIds.map(id => sources[id].name).join("、")}>{topic.sourceIds.length} 平台</span>}
                {status && <WritingStatusBadge status={status} />}
              </span>}
            </span>
            <Score value={topic.velocityScore} />
          </button>
        </li>;
      })}</ol> : <p className="feed-rail-empty">当前信源暂无热点。</p>}
    </section>
    <section className="feed-rail-panel">
      <div className="feed-rail-head"><h2><span className="feed-hash" aria-hidden="true">#</span>跨平台飙升词</h2></div>
      {keywords.length ? <div className="feed-word-list">{keywords.map(word => {
        const active = keyword === word.term;
        return <button key={word.term} type="button" className="feed-word" aria-pressed={active}
          title={`${word.term}，出现 ${word.frequency} 次，平均流速 ${word.averageVelocity}`}
          onClick={() => onKeyword(active ? "" : word.term)}>
          <strong>{word.term}</strong><span>{word.frequency} 次 <TrendingUp size={11} /> {word.averageVelocity}</span>
        </button>;
      })}</div> : <p className="feed-rail-empty">当前信源暂无跨平台飙升词。</p>}
    </section>
    {children}
  </aside>;
}
