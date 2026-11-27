"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { copyText } from "@/lib/client/clipboard";
import { topicBriefMarkdown } from "@/lib/client/library";
import type { IdeaTopic } from "@/lib/client/model";

export function CopyTopic({ topic }: { topic: IdeaTopic }) {
  const [feedback, setFeedback] = useState<{ copied: boolean } | null>(null);
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 2200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await copyText(topicBriefMarkdown(topic));
      setFeedback({ copied: true });
    } catch {
      setFeedback({ copied: false });
    }
  }

  const label = feedback ? (feedback.copied ? "已复制" : "复制失败") : "复制";
  return <button type="button" className="topic-copy" onClick={copy}
    aria-label={feedback ? label : "复制选题"}
    title={feedback?.copied === false ? "请允许浏览器访问剪贴板后重试" : "复制 Markdown 选题简报"}>
    {feedback?.copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
    <span role="status">{label}</span>
  </button>;
}
