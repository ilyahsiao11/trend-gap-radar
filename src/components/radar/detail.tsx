"use client";

import { useEffect, useRef } from "react";
import { Bookmark, BookmarkCheck, ExternalLink, Flame, MessageSquare, PencilLine, ThumbsUp, X } from "lucide-react";
import { sources } from "@/config/sources";
import { statusLabels, writingStatuses, type WritingStatus } from "@/lib/client/library";
import { discussionLabel, discussionUrl, gapLabels, isArchived, trendLabels, type IdeaTopic } from "@/lib/client/model";
import { contentOutline } from "@/lib/client/outline";
import type { GapType } from "@/lib/types";
import { categoryLabels, GapBadge, SourceDots, Sparkline } from "./feed";
import { CopyTopic } from "./copy-topic";
import "./library.css";

interface DetailProps {
  topic: IdeaTopic;
  status?: WritingStatus;
  note: string;
  onClose: () => void;
  onSave: (topic: IdeaTopic) => void;
  onNote: (topic: IdeaTopic, note: string) => void;
  onStatus: (topic: IdeaTopic, status: WritingStatus) => void;
  onGap?: (value: GapType) => void;
  onCategory?: (value: string) => void;
  onKeyword?: (value: string) => void;
  keywordChoices?: string[];
}

const count = new Intl.NumberFormat("zh-CN");

export function DetailDrawer({ topic, status, note, onClose, onSave, onNote, onStatus,
  onGap, onCategory, onKeyword, keywordChoices = [] }: DetailProps) {
  const dialog = useRef<HTMLDialogElement>(null);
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

  const archived = isArchived(topic);
  const items = archived ? [] : [topic.primaryItem, ...topic.relatedItems];
  const points = items.reduce((total, item) => total + item.points, 0);
  const comments = items.reduce((total, item) => total + item.comments, 0);
  const saved = status !== undefined;
  const SaveIcon = saved ? BookmarkCheck : Bookmark;
  const type = topic.gapType;
  const outline = contentOutline(topic);
  const category = archived ? null : topic.category;

  return <dialog ref={dialog} className="idea-dialog" aria-labelledby="idea-detail-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="idea-dialog-body">
      <header className="idea-dialog-header">
        <span>话题详情</span>
        <div className="idea-header-actions">
          <CopyTopic topic={topic} />
          <button type="button" autoFocus className="idea-close" onClick={onClose} aria-label="关闭详情"><X size={19} /></button>
        </div>
      </header>
      <div className="idea-dialog-content">
        <div className="idea-byline"><SourceDots ids={topic.sourceIds} /><span>{topic.sourceIds.map(id => sources[id].name).join("、")}</span>
          {archived && <time dateTime={topic.date}>{topic.date} 归档</time>}
        </div>
        <h2 id="idea-detail-title">{topic.title}</h2>
        {((category && onCategory) || (type && onGap) || keywordChoices.length > 0) &&
          <div className="detail-chart-links" role="group" aria-label="筛选相关话题">
            {category && onCategory && <button onClick={() => onCategory(category)}>筛选领域 · {categoryLabels[category] ?? category}</button>}
            {type && onGap && <button onClick={() => onGap(type)}>筛选缺口 · {gapLabels[type]}</button>}
            {onKeyword && keywordChoices.map(term => <button key={term} onClick={() => onKeyword(term)}>#{term}</button>)}
          </div>}
        {!archived && topic.primaryItem.description && <p className="idea-description">{topic.primaryItem.description}</p>}
        <section className="idea-breakdown" aria-label="增速拆解">
          <h3>增速拆解</h3>
          <dl className="idea-metrics">
            <div><dt>流速分</dt><dd className="idea-velocity"><Flame size={18} />{topic.velocityScore}<small>/100</small></dd></div>
            <div><dt>热度指数</dt><dd>{topic.heatIndex}<small>/100</small></dd></div>
            <div><dt><ThumbsUp size={13} />累计赞数</dt><dd>{archived ? "—" : count.format(points)}</dd></div>
            <div><dt><MessageSquare size={13} />累计评论</dt><dd>{archived ? "—" : count.format(comments)}</dd></div>
          </dl>
          {!archived ? <div className="idea-chart">
            <div><span>24 小时走势估算</span><b>{trendLabels[topic.trendStatus]}</b></div>
            <Sparkline values={topic.sparkline} />
            <p>−24 h <span>现在</span></p>
          </div> : <p className="idea-context">此归档仅保留当日评分，互动明细与走势未收录。</p>}
        </section>
        {topic.gapType && <section className="idea-angle" style={{ borderInlineStartColor: `var(--${topic.gapType})` }}>
          <h3>选题切入角度</h3>
          <div><GapBadge type={topic.gapType} /><span>缺口分 {topic.gapScore}/100</span></div>
          <p>{topic.gapReason}</p>
        </section>}
        {outline.length > 0 && <section className="idea-outline" aria-labelledby="idea-outline-title">
          <h3 id="idea-outline-title">建议内容大纲</h3>
          <ol>{outline.map(step => <li key={step}>{step}</li>)}</ol>
        </section>}
        <section className="idea-discussions">
          <h3>{archived ? "归档来源" : topic.resonance ? `关于 ${topic.resonance.entity} 的讨论` : "关联讨论"}<span>{archived ? "" : items.length}</span></h3>
          {archived ? <a href={topic.url} target="_blank" rel="noopener noreferrer">{topic.title}<ExternalLink size={14} /></a>
            : items.map(item => <a key={item.source + item.id} href={discussionUrl(item)} target="_blank" rel="noopener noreferrer">
              <span><small>{sources[item.source].name}</small>{discussionLabel(item)}</span><ExternalLink size={14} />
            </a>)}
        </section>
        <section className="idea-drawer-library">
          <div className="idea-library-heading"><h3>我的选题</h3>
            <button type="button" className="idea-action" aria-pressed={saved} onClick={() => onSave(topic)}>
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
  </dialog>;
}
