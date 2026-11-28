"use client";

import { useState, type ReactNode } from "react";
import { Copy, Plus, Sparkles } from "lucide-react";
import { topicBriefInput, type AiBrief, type AiContentProvider } from "@/lib/ai-content";
import { addAiBriefToNote, aiBriefMarkdown } from "@/lib/client/ai-writing";
import { copyText } from "@/lib/client/clipboard";
import type { IdeaTopic } from "@/lib/client/model";
import { aiProviderLabels, readAiBrief, useAiWriting } from "./use-ai-writing";
import "./ai-writing.css";

type BriefProps = {
  topic: IdeaTopic;
  note: string;
  onNote: (topic: IdeaTopic, note: string) => void;
};

export function AiBriefCard({ brief, provider, topic, note, onNote }: BriefProps & {
  brief: AiBrief; provider: Exclude<AiContentProvider, "none">;
}) {
  const [feedback, setFeedback] = useState("");
  const markdown = aiBriefMarkdown(brief);
  const added = note.includes(markdown);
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
      <h4>AI 深度拆解</h4>
      <span className="ai-writing-source">{aiProviderLabels[provider]}</span>
    </header>
    <div className="ai-brief-content">
      <section><h5>标题备选</h5><ul>{brief.titles.map((line, index) => <li key={index}>{line}</li>)}</ul></section>
      <section><h5>差异化切入角度</h5><p>{brief.angle}</p></section>
      <section><h5>写作大纲</h5><ol>{brief.outline.map((line, index) => <li key={index}>{line}</li>)}</ol></section>
      <section><h5>事实核查清单</h5><ul>{brief.factChecks.map((line, index) => <li key={index}>{line}</li>)}</ul></section>
    </div>
    <footer className="ai-writing-actions">
      <button type="button" className="ai-writing-button" onClick={() => void copy()}>
        <Copy size={14} aria-hidden="true" />复制 Markdown
      </button>
      <button type="button" className="ai-writing-button" disabled={added} onClick={() => {
        if (addAiBriefToNote(topic, note, markdown, onNote)) setFeedback("已添加到灵感备注");
      }}>
        <Plus size={14} aria-hidden="true" />{added ? "已写入备注" : "追加到灵感备注"}
      </button>
      {feedback && <p role="status" className="ai-writing-status">{feedback}</p>}
    </footer>
  </div>;
}

export function AiBriefPanel({ topic, note, onNote, children }: BriefProps & { children?: ReactNode }) {
  const { state, generate } = useAiWriting("/api/ai/brief", new URLSearchParams({ id: topic.id }).toString(), readAiBrief);
  return <section className="idea-outline ai-brief" aria-labelledby="idea-outline-title">
    <header className="ai-writing-head">
      <h3 id="idea-outline-title">{children ? "建议内容大纲" : "创作建议"}</h3>
      {state.phase !== "ready" && <button type="button" className="ai-writing-button ai-brief-generate"
        disabled={state.phase === "pending"} onClick={() => void generate(topicBriefInput(topic))}>
        <Sparkles size={14} aria-hidden="true" />{state.phase === "pending" ? "正在拆解…" : "AI 深度拆解"}
      </button>}
    </header>
    {state.phase === "ready" && <AiBriefCard brief={state.result.value} provider={state.result.provider} {...{ topic, note, onNote }} />}
    {state.phase === "unavailable" && <p role="status" className="ai-writing-status">
      {children ? "未配置或模型暂不可用，已保留下方基础大纲。" : "未配置或模型暂不可用，你仍可查看原帖和关联讨论。"}
    </p>}
    {state.phase === "ready" && children && <h4 className="ai-brief-base">基础大纲</h4>}
    {children}
  </section>;
}
