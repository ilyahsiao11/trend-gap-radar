"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { Bookmark, BookmarkCheck, CalendarDays, Check, ChevronRight, Copy, Download, FileText, Newspaper, Sparkles, TrendingUp } from "lucide-react";
import type { DailyDigest, DigestEditorial, DigestTopic } from "@/lib/engine/reports";
import { copyText } from "@/lib/client/clipboard";
import { countSavedDigestTopics, digestDetailTopic, digestExport, digestGroupAction, digestOverview, digestReadingSequence, digestSocialBrief } from "@/lib/client/digest";
import { downloadMarkdown } from "@/lib/client/download";
import { projectDigest } from "@/lib/client/filters";
import { sources } from "@/config/sources";
import { gapTypes } from "@/lib/client/gap-distribution";
import { statusLabels, type LibraryEntry } from "@/lib/client/library";
import { gapLabels, isArchived, type IdeaTopic } from "@/lib/client/model";
import { useBilingualTranslations } from "@/lib/client/translations";
import { needsZhTranslation, topicTranslationItem, type Translation } from "@/lib/translation-shared";
import type { GapType, SourceId, TopicCluster } from "@/lib/types";
import { BilingualText } from "./bilingual-text";
import { GapBadge, ResonanceBadge, Score, SemanticResonanceNote, TopicSources } from "./feed";
import { CopyTopic } from "./copy-topic";
import { GapDistribution } from "./charts/distribution";
import { RssSubscription } from "./rss-subscription";
import { aiProviderLabels, useDigestIntro } from "./use-ai-writing";
import "./ai-writing.css";
import "./digest.css";

const monthDay = new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", timeZone: "Asia/Shanghai" });
const weekday = new Intl.DateTimeFormat("zh-CN", { weekday: "short", timeZone: "Asia/Shanghai" });

interface DigestProps {
  digests: DailyDigest[];
  visibleTopics?: TopicCluster[];
  fetchedAt?: string;
  enabled: SourceId[];
  savedEntries: readonly LibraryEntry[];
  onOpen: (topic: IdeaTopic, sequence: IdeaTopic[]) => void;
  onSave: (topic: IdeaTopic) => void;
  onReset: () => void;
  selectedGap: GapType | null;
  onGapChange: (type: GapType | null) => void;
}

function DigestCard({ entry, topic, lead = false, saved, onOpen, onSave, summary, translation }: {
  entry: DigestTopic; topic: IdeaTopic; lead?: boolean; saved?: LibraryEntry;
  summary?: string; translation?: Translation;
  onOpen: (topic: IdeaTopic) => void;
} & Pick<DigestProps, "onSave">) {
  const resonance = isArchived(topic) ? undefined : topic.resonance;
  const status = saved?.status;
  const SaveIcon = status ? BookmarkCheck : Bookmark;
  const saveLabel = status ? statusLabels[status] : "收藏";
  return <article className="digest-entry" data-topic-id={entry.id} data-lead={lead || undefined}
    onClick={event => {
      if (!(event.target as Element).closest("button") && !window.getSelection()?.toString()) onOpen(topic);
    }}>
    <button type="button" className={lead ? "digest-lead" : "digest-pick"} data-reader-trigger onClick={() => onOpen(topic)}>
      {lead && <span className="digest-lead-label"><TrendingUp size={16} aria-hidden="true" />当日头号趋势</span>}
      <strong><BilingualText original={entry.title} translation={translation?.titleZh} /></strong>
      {summary && needsZhTranslation(summary) && <span className="bilingual-summary bilingual-summary-compact">
        <BilingualText original={summary} translation={translation?.summaryZh} />
      </span>}
      {!lead && <span className="digest-pitch">{entry.gapReason}</span>}
    </button>
    <SemanticResonanceNote resonance={resonance} />
    <footer className="digest-entry-footer">
      <span className={lead ? "digest-lead-meta" : "digest-entry-meta"}>
        <span className="digest-sources">
          <TopicSources topic={topic} />
        </span>
        {resonance && <ResonanceBadge resonance={resonance} />}
        <span className="digest-metric">
          {lead ? <>流速 <Score value={entry.velocityScore} /></> : <>缺口分 <b>{entry.gapScore}</b></>}
        </span>
      </span>
      <div className="digest-entry-actions" role="group" aria-label={entry.title}>
        <CopyTopic topic={topic} writing={saved} />
        <button type="button" className="digest-save" aria-pressed={Boolean(status)}
          aria-label={status ? `取消收藏：${entry.title}（${saveLabel}）` : `收藏：${entry.title}`}
          title={status ? `已收藏 · ${saveLabel}，点击取消收藏` : "收藏到选题库"}
          onClick={() => onSave(topic)}><SaveIcon size={14} aria-hidden="true" />{saveLabel}</button>
      </div>
    </footer>
  </article>;
}

type CopyFormat = "brief" | "markdown";

function EditorialSummary({ editorial, filtered }: { editorial: DigestEditorial; filtered: boolean }) {
  const overseas = editorial.infoGapCounts["overseas-to-cn"];
  const domestic = editorial.infoGapCounts["cn-to-overseas"];
  const consensus = editorial.semanticResonance.count;
  if (!overseas && !domestic && !consensus) return null;
  return <details className="digest-editorial">
    <summary>
      <span className="digest-editorial-title"><ChevronRight size={14} aria-hidden="true" />{filtered ? "全站跨区观察" : "跨区观察"}</span>
      <span className="digest-editorial-counts">
        <span>海外→国内 <b>{overseas}</b></span><span>国内→海外 <b>{domestic}</b></span><span>语义共振 <b>{consensus}</b></span>
      </span>
    </summary>
    <ul>
      {editorial.infoGapHighlights.map(({ direction, topic }) => <li key={topic.id}>
        <span>{direction === "overseas-to-cn" ? "海外→国内" : "国内→海外"}</span>{topic.title}
      </li>)}
      {editorial.semanticResonance.topics.map(topic => <li key={topic.id}><span>语义共振</span>{topic.title}</li>)}
    </ul>
  </details>;
}

function DigestDay({ report, filtered, latest, subscription, savedById, onOpen, onSave, onReset, selectedGap, onGapChange }: {
  report: DailyDigest; filtered: boolean; latest: boolean; subscription: ReactNode;
  savedById: ReadonlyMap<string, LibraryEntry>;
} & Pick<DigestProps, "onOpen" | "onSave" | "onReset" | "selectedGap" | "onGapChange">) {
  const [lastCopy, setLastCopy] = useState<{ format: CopyFormat; text: string; state: "copied" | "manual" } | null>(null);
  const copyAttempt = useRef(0);
  const [collapsed, setCollapsed] = useState<GapType[]>([]);
  const introRequest = useDigestIntro(report.date);
  const introState = introRequest.state;
  const intro = introState.phase === "ready" ? introState.result.value : null;
  const visibleTypes = selectedGap ? [selectedGap] : gapTypes;
  const groupAction = digestGroupAction(visibleTypes, collapsed);
  const { filename, markdown } = digestExport(report, selectedGap, intro);
  const brief = useMemo(() => digestSocialBrief(report, selectedGap, intro), [report, selectedGap, intro]);
  const overview = digestOverview(report);
  const feedback = lastCopy && lastCopy.text === (lastCopy.format === "brief" ? brief : markdown) ? lastCopy : null;
  const copied = feedback?.state === "copied" ? feedback.format : null;
  const briefLabel = copied === "brief" ? "已复制速报" : "复制速报";
  const markdownLabel = copied === "markdown" ? "已复制 Markdown" : "复制 Markdown";
  async function copy(format: CopyFormat) {
    const attempt = ++copyAttempt.current;
    const text = format === "brief" ? brief : markdown;
    try {
      await copyText(text);
      if (attempt === copyAttempt.current) setLastCopy({ format, text, state: "copied" });
    } catch {
      if (attempt === copyAttempt.current) setLastCopy({ format, text, state: "manual" });
    }
  }

  function readingEntry(entry: DigestTopic, group?: GapType) {
    const topic = digestDetailTopic(report, entry, group);
    // A lead and a gap pick may have the same topic ID but come from different observations.
    const input = { ...topicTranslationItem(topic), id: `digest:${group ?? "lead"}:${entry.id}` };
    return { entry, topic, input };
  }
  const top = report.topTrend && readingEntry(report.topTrend);
  const groups = visibleTypes.map(type => ({
    type,
    expanded: !collapsed.includes(type),
    cards: report.topGaps[type].map(entry => readingEntry(entry, type)),
  }));
  const translations = useBilingualTranslations([
    ...(top ? [top.input] : []),
    ...groups.flatMap(group => group.expanded ? group.cards.map(card => card.input) : []),
  ]);
  function openCard(topic: IdeaTopic) {
    const expandedGroups = visibleTypes.filter(type => !collapsed.includes(type));
    onOpen(topic, digestReadingSequence(report, expandedGroups, topic));
  }
  return (
    <>
      <div className="digest-day-head">
        <p><CalendarDays size={16} aria-hidden="true" /><time dateTime={report.date}>{report.date}</time></p>
        <div className="digest-actions">
          <button type="button" className="digest-copy" aria-label={briefLabel}
            title="复制头号趋势和当前筛选下的前三条缺口" onClick={() => copy("brief")}>
            {copied === "brief" ? <Check size={15} aria-hidden="true" /> : <Newspaper size={15} aria-hidden="true" />}
            <span role="status">{briefLabel}</span>
          </button>
          <button type="button" className="digest-copy" aria-label={markdownLabel} onClick={() => copy("markdown")}>
            {copied === "markdown" ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
            <span role="status">{markdownLabel}</span>
          </button>
          <button type="button" className="digest-copy" aria-label="下载日报 .md" title={filename}
            onClick={() => downloadMarkdown(filename, markdown)}>
            <Download size={15} aria-hidden="true" />下载 .md
          </button>
          {subscription}
        </div>
      </div>
      <dl className="digest-overview" aria-label="所选日报收录概览">
        <div><dt>收录缺口</dt><dd>{overview.gaps}</dd></div>
        <div><dt>黄金选题</dt><dd>{overview.golden}</dd></div>
        <div><dt>涉及平台</dt><dd>{overview.platforms}</dd></div>
      </dl>
      {report.editorial && <EditorialSummary editorial={report.editorial} filtered={filtered || Boolean(selectedGap)} />}
      <div className="ai-digest">
        {introState.phase === "ready" ? <section className="ai-writing-card ai-digest-card" aria-labelledby="digest-intro-title"
          aria-busy={introState.refreshing || undefined}>
          <header className="ai-writing-head">
            <h2 id="digest-intro-title">主编导语</h2>
            <div className="ai-digest-controls">
              <span className="ai-writing-source">{filtered || selectedGap ? "全站 · " : ""}{aiProviderLabels[introState.result.provider]}</span>
              <button type="button" className="ai-writing-button ai-digest-regenerate" disabled={introState.refreshing}
                onClick={() => void introRequest.generate({ date: report.date, force: true }, true)}>
                {introState.refreshing ? "正在重新生成…" : "重新生成"}
              </button>
            </div>
          </header>
          <p>{introState.result.value}</p>
          {(introState.refreshFailed || introState.rateLimitMessage) && <p role="status" className="ai-writing-status">
            {introState.rateLimitMessage ?? "重新生成暂不可用，当前仍显示上次导语。"}
          </p>}
        </section> : <button type="button" className="ai-writing-button ai-digest-generate"
          disabled={introState.phase === "pending"} onClick={() => void introRequest.generate({ date: report.date })}>
          <Sparkles size={14} aria-hidden="true" />
          {introState.phase === "pending" ? "正在生成导语…" : latest ? "生成今日主编导语" : "生成当日主编导语"}
        </button>}
        {introState.phase === "unavailable" && <p role="status" className="ai-writing-status">
          {introState.rateLimitMessage ?? "未配置或模型暂不可用，仍可浏览并复制原有日报。"}
        </p>}
      </div>
      {feedback?.state === "manual" && <label className="digest-manual">
        {feedback.format === "brief" ? "请选择并复制速报" : "请选择并复制日报 Markdown"}
        <textarea readOnly value={feedback.text} rows={6} onFocus={event => event.target.select()} />
      </label>}
      <div data-visualization-slot="distribution" className="digest-distribution">
        <GapDistribution title="当日入选缺口分布"
          types={gapTypes.flatMap(type => report.topGaps[type].map(() => type))}
          selected={selectedGap} onSelect={type => {
            if (type) setCollapsed(current => current.filter(gap => gap !== type));
            onGapChange(type);
          }} />
      </div>
      {top ? (
        <DigestCard entry={top.entry} topic={top.topic} lead saved={savedById.get(top.entry.id)}
          summary={top.input.summary} translation={translations[top.input.id]}
          onOpen={openCard} onSave={onSave} />
      ) : <p className="digest-unavailable">当前信源下没有当日头号趋势。</p>}
      {!top && !overview.gaps && filtered && <button className="digest-reset" onClick={onReset}>重置筛选</button>}
      <div className="digest-groups-head">
        <h2>分类选题</h2>
        {groupAction && <button type="button" className="digest-toggle-all"
          aria-controls={visibleTypes.map(type => `digest-group-${type}`).join(" ")}
          onClick={() => setCollapsed(groupAction.nextCollapsed)}>{groupAction.label}</button>}
      </div>
      <div className="digest-groups">
        {groups.map(({ type, expanded, cards }) => {
          const savedCount = countSavedDigestTopics(report.topGaps[type], savedById);
          const panelId = `digest-group-${type}`;
          return <section key={type} className="digest-group" aria-label={gapLabels[type]}>
            <h3><button type="button" className="digest-group-toggle" aria-expanded={expanded} aria-controls={panelId}
              onClick={() => setCollapsed(current => current.includes(type) ? current.filter(gap => gap !== type) : [...current, type])}>
              <GapBadge type={type} /><span className="digest-group-count">{cards.length} 条{savedCount > 0 && ` · ${savedCount} 条已收藏`}</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button></h3>
            <div id={panelId} hidden={!expanded}>
              {cards.length ? cards.map(({ entry, topic, input }) => (
                <DigestCard key={entry.id} entry={entry} topic={topic} saved={savedById.get(entry.id)}
                  summary={input.summary} translation={translations[input.id]}
                  onOpen={openCard} onSave={onSave} />
              )) : <p className="digest-group-empty">当日暂无此类选题。</p>}
            </div>
          </section>;
        })}
      </div>
    </>
  );
}

export function Digest({ digests, visibleTopics, fetchedAt, enabled, savedEntries, onOpen, onSave, onReset, selectedGap, onGapChange }: DigestProps) {
  const [selectedDate, setSelectedDate] = useState("");
  const savedById = useMemo(() => new Map(savedEntries.map(entry => [entry.topic.id, entry])), [savedEntries]);
  const days = useMemo(() => [...digests].sort((a, b) => b.date.localeCompare(a.date)), [digests]);
  const selected = days.find(day => day.date === selectedDate) ?? days[0];
  const filtered = enabled.length < Object.keys(sources).length;
  const report = useMemo(() => {
    if (!selected || !filtered) return selected;
    return projectDigest(selected, enabled, visibleTopics && fetchedAt ? { visibleTopics, observedAt: Date.parse(fetchedAt) } : undefined);
  }, [enabled, selected, filtered, visibleTopics, fetchedAt]);
  const subscription = <RssSubscription key={[selectedGap, ...enabled].join(",")}
    filters={{ gap: selectedGap ?? undefined, sources: enabled }} />;
  if (!report) return <div className="digest-no-days"><FileText size={22} /><p>尚无日报归档。抓取到话题后，这里会显示当日选题。</p>{subscription}</div>;
  return (
    <div className="digest-view">
      <nav className="digest-dates" aria-label="日报日期">
        {days.map(day => {
          const date = new Date(day.date + "T12:00:00+08:00");
          return <button type="button" key={day.date} onClick={() => {
            if (day.date !== report.date) {
              setSelectedDate(day.date);
              onGapChange(null);
            }
          }}
            aria-label={day.date} aria-current={day.date === report.date ? "date" : undefined}>
            <time dateTime={day.date}>{monthDay.format(date)}</time><span>{weekday.format(date)}</span>
          </button>;
        })}
      </nav>
      <DigestDay key={report.date} report={report} subscription={subscription} savedById={savedById}
        filtered={filtered} latest={report.date === days[0]?.date} onOpen={onOpen} onSave={onSave} onReset={onReset}
        selectedGap={selectedGap} onGapChange={onGapChange} />
    </div>
  );
}
