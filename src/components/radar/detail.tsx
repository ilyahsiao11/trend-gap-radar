"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, ExternalLink, Flame, MessageSquare, PencilLine, ThumbsUp, X } from "lucide-react";
import { sources } from "@/config/sources";
import { statusLabels, writingStatuses, type WritingStatus } from "@/lib/client/library";
import { discussionLabel, discussionUrl, gapLabels, isArchived, originalPostUrl, trendLabels, type IdeaTopic } from "@/lib/client/model";
import { contentOutline } from "@/lib/client/outline";
import { formatMagnitude, interactionCount, topicInteractions } from "@/lib/client/interactions";
import { useBilingualTranslations } from "@/lib/client/translations";
import { editorialRatingLabels, evaluateEditorialValue } from "@/lib/engine/editorial-value";
import { topicTranslationItem } from "@/lib/translation-shared";
import type { GapType } from "@/lib/types";
import { categoryLabels, GapBadge, SemanticResonanceNote, SourceDots, SourceTimestamp, Sparkline, TopicExcerptText } from "./feed";
import { BilingualText } from "./bilingual-text";
import { AiBriefPanel, type AiBriefArchiveProps } from "./ai-brief-panel";
import { CopyTopic } from "./copy-topic";
import { DiscussionLink } from "./discussion-link";
import { InfoGapDetailHint } from "./info-gap-highlights";
import "./library.css";

interface DetailProps extends AiBriefArchiveProps {
  topic: IdeaTopic;
  navigation?: { index: number; total: number; onStep: (direction: -1 | 1) => void };
  status?: WritingStatus;
  note: string;
  shortcutNotice?: string;
  onClose: () => void;
  onSave: (topic: IdeaTopic) => void;
  onNote: (topic: IdeaTopic, note: string) => void;
  onStatus: (topic: IdeaTopic, status: WritingStatus) => void;
  onGap?: (value: GapType) => void;
  onCategory?: (value: string) => void;
  onKeyword?: (value: string) => void;
  keywordChoices?: string[];
  mutedKeywords?: ReadonlySet<string>;
  onToggleMuteKeyword?: (term: string) => void;
  keywordMuteFeedback?: { term: string; text: string; error?: boolean };
}

function EditorialValuePanel({ topic }: { topic: IdeaTopic }) {
  const { score, rating, dimensions, penalty, capped } = evaluateEditorialValue(topic);
  return <section className="editorial-value" aria-labelledby="idea-editorial-value-title" data-rating={rating}>
    <header className="editorial-value-header">
      <h3 id="idea-editorial-value-title">创作价值评估</h3>
      <p className="editorial-value-score"><strong>{score}</strong> / 100 <span>· {editorialRatingLabels[rating]}</span></p>
    </header>
    <dl className="editorial-value-dimensions">
      {dimensions.map(({ key, label, score, max, reason }) => <div className="editorial-value-dimension" key={key}>
        <dt id={`idea-value-${key}`}>{label}</dt>
        <dd className="editorial-value-points" aria-hidden="true">{score} / {max}</dd>
        <dd className="editorial-value-meter">
          <meter min={0} max={max} value={score} aria-labelledby={`idea-value-${key}`}
            aria-valuetext={`${score} 分，满分 ${max} 分`} />
        </dd>
        <dd className="editorial-value-reason">{reason}</dd>
      </div>)}
    </dl>
    {penalty > 0 && <p className="editorial-value-penalty">低质内容扣 {penalty} 分{capped ? "，综合分按观察参考档上限计" : ""}。</p>}
  </section>;
}

export function DetailDrawer({ topic, navigation, status, note, shortcutNotice, onClose, onSave, onNote, onStatus,
  onGap, onCategory, onKeyword, keywordChoices = [], mutedKeywords, onToggleMuteKeyword, keywordMuteFeedback,
  savedBriefs, onSaveBrief }: DetailProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const trigger = document.activeElement;
    const overflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      if ((trigger instanceof HTMLElement || trigger instanceof SVGElement) && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, []);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element?.open) return;
    element.scrollTop = 0;
    // A paging button can become disabled, or a focused link can leave with the previous topic.
    const active = document.activeElement;
    if (!active?.closest(".idea-dialog-header") || active.matches(":disabled")) {
      title.current?.focus({ preventScroll: true });
    }
  }, [topic.id]);
  useLayoutEffect(() => {
    // Unsaving can remove the focused writing-status radio from the dialog.
    if (!status && dialog.current?.open && document.activeElement === document.body) {
      saveButton.current?.focus({ preventScroll: true });
    }
  }, [status]);

  const archived = isArchived(topic);
  const originalUrl = originalPostUrl(topic);
  const input = topicTranslationItem(topic);
  const translation = useBilingualTranslations([input])[input.id];
  const items = archived ? [] : [topic.primaryItem, ...topic.relatedItems];
  const { points, comments, heat } = topicInteractions(items);
  const saved = status !== undefined;
  const SaveIcon = saved ? BookmarkCheck : Bookmark;
  const type = topic.gapType;
  const outline = contentOutline(topic);
  const category = archived ? null : topic.category;
  const hasKeywordActions = keywordChoices.length > 0 && Boolean(onKeyword || onToggleMuteKeyword);

  return <dialog ref={dialog} className="idea-dialog" aria-labelledby="idea-detail-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="idea-dialog-body">
      <header className="idea-dialog-header">
        <div className="idea-header-location">
          <span>话题详情</span>
          {navigation && navigation.total > 1 && navigation.index >= 0 && navigation.index < navigation.total &&
            <div className="idea-pager" role="group" aria-label="连续浏览话题">
              <button type="button" aria-label="上一条" aria-keyshortcuts="[" title="上一条（[）"
                disabled={navigation.index === 0} onClick={() => navigation.onStep(-1)}>
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <span className="idea-pager-position" role="status" aria-atomic="true">{navigation.index + 1} / {navigation.total}</span>
              <button type="button" aria-label="下一条" aria-keyshortcuts="]" title="下一条（]）"
                disabled={navigation.index === navigation.total - 1} onClick={() => navigation.onStep(1)}>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>}
        </div>
        <div className="idea-header-actions">
          {originalUrl && <a className="idea-original-post" href={originalUrl} target="_blank" rel="noopener noreferrer"
            aria-keyshortcuts="o" title="在新标签页打开原帖（o）">
            <ExternalLink size={14} aria-hidden="true" />原帖
          </a>}
          <CopyTopic key={topic.id} topic={topic} writing={status ? { status, note } : undefined} shortcut="c" />
          <button type="button" autoFocus className="idea-close" onClick={onClose} aria-label="关闭详情"><X size={19} /></button>
        </div>
      </header>
      <div className="idea-dialog-content" key={topic.id}>
        <div className="idea-byline"><SourceDots ids={topic.sourceIds} /><span>{topic.sourceIds.map(id => sources[id].name).join("、")}</span>
          {archived ? <time dateTime={topic.date}>{topic.date} 归档</time> : <SourceTimestamp item={topic.primaryItem} />}
        </div>
        <h2 id="idea-detail-title" ref={title} tabIndex={-1}><BilingualText original={topic.title} translation={translation?.titleZh} /></h2>
        {!archived && <InfoGapDetailHint topic={topic} />}
        {((category && onCategory) || (type && onGap) || hasKeywordActions) &&
          <div className="detail-chart-links" role="group" aria-label={onToggleMuteKeyword ? "话题筛选与屏蔽" : "筛选相关话题"}>
            {category && onCategory && <button type="button" onClick={() => onCategory(category)}>筛选领域 · {categoryLabels[category] ?? category}</button>}
            {type && onGap && <button type="button" onClick={() => onGap(type)}>筛选缺口 · {gapLabels[type]}</button>}
            {hasKeywordActions && keywordChoices.map(term => {
              const filter = onKeyword
                ? <button type="button" className="detail-keyword-filter" title={`按 ${term} 筛选`} onClick={() => onKeyword(term)}>#{term}</button>
                : <span className="detail-keyword-filter">#{term}</span>;
              if (!onToggleMuteKeyword) return <span className="detail-topic-keyword" data-keyword={term} key={term}>{filter}</span>;
              const muted = mutedKeywords?.has(term) ?? false;
              return <span className="detail-topic-keyword" data-keyword={term} key={term}>
                {filter}
                <button type="button" className="detail-keyword-mute" aria-label={`屏蔽主题词 ${term}`} aria-pressed={muted}
                  aria-describedby={keywordMuteFeedback?.term === term ? "detail-keyword-feedback" : undefined}
                  title={muted ? "取消屏蔽此词" : "屏蔽此词"} onClick={() => onToggleMuteKeyword(term)}>
                  {muted ? "已屏蔽" : "屏蔽"}
                </button>
              </span>;
            })}
          </div>}
        {hasKeywordActions && onToggleMuteKeyword && <p id="detail-keyword-feedback" className="detail-keyword-feedback" role="status"
          data-error={keywordMuteFeedback?.error || undefined}>{keywordMuteFeedback?.text}</p>}
        <TopicExcerptText topic={topic} translationInput={input.summary} translation={translation?.summaryZh} />
        {!archived && <SemanticResonanceNote resonance={topic.resonance} />}
        <section className="idea-breakdown" aria-label="增速拆解">
          <h3>增速拆解</h3>
          <dl className="idea-metrics">
            <div><dt>流速分</dt><dd className="idea-velocity"><Flame size={18} />{topic.velocityScore}<small>/100</small></dd></div>
            <div><dt>热度指数</dt><dd>{topic.heatIndex}<small>/100</small></dd></div>
            {heat && <div><dt>平台热度</dt>
              <dd className="idea-platform-heat" title={interactionCount.format(heat.value)}>
                {formatMagnitude(heat.value)}<small>{sources[heat.source].name}</small>
              </dd></div>}
            {points !== null && <div><dt><ThumbsUp size={13} />累计赞数</dt>
              <dd title={interactionCount.format(points)}>{formatMagnitude(points)}</dd></div>}
            {comments !== null && <div><dt><MessageSquare size={13} />
              {topic.sourceIds.length === 1 && topic.sourceIds[0] === "zhihu" ? "回答/评论" : "累计评论"}</dt>
              <dd title={interactionCount.format(comments)}>{formatMagnitude(comments)}</dd></div>}
          </dl>
          {!archived ? <div className="idea-chart">
            <div><span>24 小时走势估算</span><b>{trendLabels[topic.trendStatus]}</b></div>
            <Sparkline values={topic.sparkline} />
            <p>−24 h <span>现在</span></p>
          </div> : <p className="idea-context">此归档仅保留当日评分，互动明细与走势未收录。</p>}
        </section>
        <EditorialValuePanel topic={topic} />
        {topic.gapType && <section className="idea-angle" style={{ borderInlineStartColor: `var(--${topic.gapType})` }}>
          <h3>选题切入角度</h3>
          <div><GapBadge type={topic.gapType} /><span>缺口分 {topic.gapScore}/100</span></div>
          <p>{topic.gapReason}</p>
        </section>}
        <AiBriefPanel topic={topic} note={note} onNote={onNote} savedBriefs={savedBriefs} onSaveBrief={onSaveBrief}>
          {outline.length > 0 && <ol>{outline.map(step => <li key={step}>{step}</li>)}</ol>}
        </AiBriefPanel>
        <section className="idea-discussions">
          <h3>{archived ? "归档来源" : topic.resonance ? `关于 ${topic.resonance.entity} 的讨论` : "关联讨论"}<span>{archived ? "" : items.length}</span></h3>
          {archived ? <DiscussionLink url={topic.url}>{topic.title}</DiscussionLink>
            : items.map(item => <DiscussionLink key={item.source + item.id} url={discussionUrl(item)}>
              <span><small>{sources[item.source].name}</small>{discussionLabel(item)}</span>
            </DiscussionLink>)}
        </section>
        <section className="idea-drawer-library">
          <div className="idea-library-heading"><h3>我的选题</h3>
            <button ref={saveButton} type="button" className="idea-action" aria-keyshortcuts="s" aria-pressed={saved} onClick={() => onSave(topic)}>
              <SaveIcon size={16} />{saved ? "已收藏" : "收藏到选题库"}
            </button></div>
          <label className="idea-notes">
            <span><PencilLine size={14} />灵感备注</span>
            <textarea rows={3} value={note} onChange={event => onNote(topic, event.target.value)}
              placeholder={saved ? "记下切入角度或待核实的问题…" : "写下备注会同时收藏这条选题…"} />
          </label>
          {saved && <div className="idea-writing-status" role="radiogroup" aria-labelledby="idea-status-label">
            <span id="idea-status-label">创作状态</span>
            <div className="idea-status-options">
              {writingStatuses.map(value => <label key={value}>
                <input type="radio" name="idea-writing-status" value={value} checked={value === status}
                  onChange={() => onStatus(topic, value)} />
                <span>{statusLabels[value]}</span>
              </label>)}
            </div>
          </div>}
        </section>
      </div>
    </div>
    <div className="shortcut-notice" role="status">{shortcutNotice}</div>
  </dialog>;
}
