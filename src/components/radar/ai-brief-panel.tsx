"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Bookmark, Copy, Plus, Sparkles } from "lucide-react";
import { aiBriefStyleLabels, aiBriefStyles, defaultAiBriefStyle, type AiBriefStyle } from "@/lib/ai-brief-style";
import { topicBriefInput, type AiBrief, type AiContentProvider } from "@/lib/ai-content";
import { addAiBriefToNote, aiBriefMarkdown, aiBriefQuery, hasAiBriefInNote, readAiBriefStyle, writeAiBriefStyle } from "@/lib/client/ai-writing";
import { copyText } from "@/lib/client/clipboard";
import type { LibraryEntry } from "@/lib/client/library";
import type { IdeaTopic } from "@/lib/client/model";
import { AiBriefContent } from "./ai-brief-content";
import { aiProviderLabels, readAiBrief, useAiWriting } from "./use-ai-writing";
import "./ai-writing.css";

export type AiBriefArchiveProps = {
  savedBriefs?: LibraryEntry["savedBriefs"];
  onSaveBrief?: (topic: IdeaTopic, style: AiBriefStyle, brief: AiBrief) => { updated: boolean; persisted: boolean };
};

type BriefProps = AiBriefArchiveProps & {
  topic: IdeaTopic;
  note: string;
  onNote: (topic: IdeaTopic, note: string) => void;
};

export function AiBriefCard({ brief, provider, style = defaultAiBriefStyle, topic, note, onNote, savedBriefs, onSaveBrief }: BriefProps & {
  brief: AiBrief; provider: Exclude<AiContentProvider, "none">; style?: AiBriefStyle;
}) {
  const [feedback, setFeedback] = useState("");
  const markdown = aiBriefMarkdown(brief, style);
  const added = hasAiBriefInNote(note, markdown, style);
  async function copy() {
    try {
      await copyText(markdown);
      setFeedback("已复制拆解");
    } catch {
      setFeedback("复制失败，请允许浏览器访问剪贴板后重试。");
    }
  }
  return <div className="ai-writing-card ai-brief-card">
    <header className="ai-writing-head">
      <h4>{`AI 深度拆解（${aiBriefStyleLabels[style]}）`}</h4>
      <span className="ai-writing-source">{aiProviderLabels[provider]}</span>
    </header>
    <AiBriefContent brief={brief} />
    <footer className="ai-writing-actions">
      <button type="button" className="ai-writing-button" onClick={() => void copy()}>
        <Copy size={14} aria-hidden="true" />复制 Markdown
      </button>
      <button type="button" className="ai-writing-button" disabled={added} onClick={() => {
        if (addAiBriefToNote(topic, note, markdown, onNote, style)) setFeedback("已添加到灵感备注");
      }}>
        <Plus size={14} aria-hidden="true" />{added ? "已写入备注" : "追加到灵感备注"}
      </button>
      {onSaveBrief && <button type="button" className="ai-writing-button ai-brief-save" onClick={() => {
        const { updated, persisted } = onSaveBrief(topic, style, brief);
        const result = updated ? "已更新选题库拆解" : "已存入选题库";
        setFeedback(persisted ? result : `${result}，仅在当前页面保留。可导出备份留存。`);
      }}>
        <Bookmark size={14} aria-hidden="true" />{savedBriefs?.[style] ? "更新选题库拆解" : "存入选题库"}
      </button>}
      {feedback && <p role="status" className="ai-writing-status">{feedback}</p>}
    </footer>
  </div>;
}

export function AiBriefPanel({ topic, note, onNote, savedBriefs, onSaveBrief, children }: BriefProps & { children?: ReactNode }) {
  const [selectedStyle, setSelectedStyle] = useState<AiBriefStyle | null>(null);
  useEffect(() => { setSelectedStyle(readAiBriefStyle()); }, []);
  const style = selectedStyle ?? defaultAiBriefStyle;
  const query = selectedStyle === null ? null : aiBriefQuery(topic.id, style);
  const { state, generate } = useAiWriting("/api/ai/brief", query, readAiBrief);
  const checking = state.phase === "checking";
  const pending = state.phase === "pending";
  const generateLabel = `生成「${aiBriefStyleLabels[style]}」拆解`;
  return <section className="idea-outline ai-brief" aria-labelledby="idea-outline-title">
    <header className="ai-writing-head">
      <h3 id="idea-outline-title">AI 深度拆解</h3>
    </header>
    <div className="ai-brief-styles" role="group" aria-label="发布平台风格">
      {aiBriefStyles.map(option => <button key={option} type="button" className="ai-brief-style" aria-pressed={style === option}
        onClick={() => { setSelectedStyle(option); writeAiBriefStyle(option); }}>{aiBriefStyleLabels[option]}</button>)}
    </div>
    {state.phase !== "ready" && <button type="button" className="ai-writing-button ai-brief-generate"
      disabled={selectedStyle === null || checking || pending} aria-label={generateLabel}
      onClick={() => void generate({ ...topicBriefInput(topic), style })}>
      <Sparkles size={14} aria-hidden="true" />{checking ? "正在查询缓存…" : pending ? "正在拆解…" : generateLabel}
    </button>}
    {state.phase === "ready" && <AiBriefCard key={style} brief={state.result.value} provider={state.result.provider}
      {...{ style, topic, note, onNote, savedBriefs, onSaveBrief }} />}
    {state.rateLimitMessage && <p role="status" className="ai-writing-status">{state.rateLimitMessage}</p>}
    {state.phase === "unavailable" && !state.rateLimitMessage && <p role="status" className="ai-writing-status">
      {children ? "未配置或模型暂不可用，已保留下方基础大纲。" : "未配置或模型暂不可用，你仍可查看原帖和关联讨论。"}
    </p>}
    {children && <h4 className="ai-brief-base">{state.phase === "ready" ? "基础大纲" : "建议内容大纲"}</h4>}
    {children}
  </section>;
}
