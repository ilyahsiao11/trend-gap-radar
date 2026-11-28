"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { copyText } from "@/lib/client/clipboard";
import { libraryEntryMarkdown, topicBriefMarkdown, type LibraryEntry } from "@/lib/client/library";
import type { IdeaTopic } from "@/lib/client/model";
import { useCachedTranslationReader } from "@/lib/client/translations";

export function CopyTopic(props: ({ topic: IdeaTopic; writing?: Pick<LibraryEntry, "status" | "note"> } | { entry: LibraryEntry }) & { shortcut?: string }) {
  const readTranslation = useCachedTranslationReader();
  const [feedback, setFeedback] = useState<{ copied: boolean } | null>(null);
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 2200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      const text = "entry" in props ? libraryEntryMarkdown(props.entry, readTranslation(props.entry.topic))
        : topicBriefMarkdown(props.topic, props.writing, readTranslation(props.topic));
      await copyText(text);
      setFeedback({ copied: true });
    } catch {
      setFeedback({ copied: false });
    }
  }

  const label = feedback ? (feedback.copied ? "已复制" : "复制失败") : "复制";
  const action = feedback ? label : "复制选题";
  return <button type="button" className="topic-copy" onClick={copy}
    onPointerDown={"entry" in props ? event => {
      // A note blur can reorder the list before the pointer's click reaches this card.
      if (event.button === 0 && document.activeElement instanceof HTMLTextAreaElement) event.preventDefault();
    } : undefined}
    aria-keyshortcuts={props.shortcut} aria-label={"entry" in props ? `${action}：${props.entry.topic.title}` : action}
    title={feedback?.copied === false ? "请允许浏览器访问剪贴板后重试"
      : "entry" in props || props.writing ? "复制选题简报、创作状态与备注" : "复制 Markdown 选题简报"}>
    {feedback?.copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
    <span role="status">{label}</span>
  </button>;
}
