"use client";

import { useEffect, useState } from "react";
import { Check, Rss } from "lucide-react";
import { copyText } from "@/lib/client/clipboard";
import { gapLabels } from "@/lib/client/model";
import { rssSubscriptionPath, type RssFilters } from "@/lib/rss-subscription";

export function RssSubscription({ filters = {} }: { filters?: RssFilters }) {
  const [feedback, setFeedback] = useState<{ copied: true } | { copied: false; url: string } | null>(null);
  useEffect(() => {
    if (!feedback?.copied) return;
    const timer = window.setTimeout(() => setFeedback(null), 2200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const word = filters.q;
  const subject = word ?? (filters.gap && gapLabels[filters.gap]);
  const disabled = filters.sources?.length === 0;
  const title = disabled ? "请先在侧栏选择信源" : subject ? `复制「${subject}」的 RSS 订阅地址` : "复制 RSS 订阅地址";
  async function copyAddress(path: string) {
    const url = new URL(path, window.location.origin).href;
    try {
      await copyText(url);
      setFeedback({ copied: true });
    } catch {
      setFeedback({ copied: false, url });
    }
  }

  const copied = feedback?.copied === true;
  return <>
    <button type="button" className={word ? "watchword-copy-rss" : "digest-copy"} title={title}
      aria-label={word ? "复制此词 RSS" : undefined} disabled={disabled} value={disabled ? undefined : rssSubscriptionPath(filters)}
      onClick={event => copyAddress(event.currentTarget.value)}>
      {copied ? <Check size={15} aria-hidden="true" /> : <Rss size={15} aria-hidden="true" />}
      <span role="status" className={word && !copied ? "sr-only" : undefined}>
        {disabled ? "先选择信源" : copied ? (word ? "已复制" : "已复制地址") : (word ? "" : "RSS 订阅")}
      </span>
    </button>
    {feedback?.copied === false && <label className="rss-manual">手动复制订阅地址
      <input type="url" readOnly value={feedback.url} onFocus={event => event.target.select()} />
    </label>}
  </>;
}
