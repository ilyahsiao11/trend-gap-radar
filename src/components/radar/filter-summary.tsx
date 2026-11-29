"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Link2, ListFilter, Plus, X } from "lucide-react";
import { copyText } from "@/lib/client/clipboard";
import { urlForState, type RadarUrlState } from "@/lib/client/url-state";
import { addWatchword } from "@/lib/client/watchwords";

export interface SearchWatchwords {
  words: string[];
  add: (query: string) => void;
}

export interface NoiseSummary {
  lowSignal?: { count: number; clear: () => void };
  muted?: { count: number; manage: () => void };
}

interface FilterSummaryProps {
  labels: string[];
  chips: { label: string; clear: () => void }[];
  total: number;
  shareState: RadarUrlState;
  watch?: SearchWatchwords;
  noise?: NoiseSummary;
  onClear: () => void;
}

type CopyResult = { state: RadarUrlState; copied: true } | { state: RadarUrlState; copied: false; url: string };

export async function copyFilterLink(current: URL, state: RadarUrlState): Promise<CopyResult> {
  const url = urlForState(current, state, "share").href;
  try {
    await copyText(url);
    return { state, copied: true };
  } catch {
    return { state, copied: false, url };
  }
}

export function FilterSummary({ labels, chips, total, shareState, watch, noise, onClear }: FilterSummaryProps) {
  const [result, setResult] = useState<CopyResult | null>(null);
  const attempt = useRef(0);
  useEffect(() => {
    if (!result?.copied) return;
    const timer = window.setTimeout(() => setResult(null), 2200);
    return () => window.clearTimeout(timer);
  }, [result]);

  async function copyLink() {
    const currentAttempt = ++attempt.current;
    const next = await copyFilterLink(new URL(window.location.href), shareState);
    if (currentAttempt === attempt.current) setResult(next);
  }

  const shareable = labels.length > 0 || chips.length > 0;
  if (!shareable && !noise?.lowSignal && !noise?.muted) return null;
  const feedback = shareable && result?.state === shareState ? result : null;
  const canWatch = watch && !addWatchword(watch.words, shareState.q).error;
  return <div className="filter-summary">
    <div className="filter-summary-terms">
      <ListFilter size={13} aria-hidden="true" />
      {labels.length > 0 && <span>{labels.join(" / ")}</span>}
      {chips.map(chip => <button type="button" className="remove-chart-filter" key={chip.label}
        aria-label={"移除筛选 " + chip.label} onClick={chip.clear}><span>{chip.label}</span><X size={11} aria-hidden="true" /></button>)}
      {noise?.lowSignal && <button type="button" className="filter-noise" title="关闭低质过滤" onClick={noise.lowSignal.clear}>
        已过滤低质 {noise.lowSignal.count} 条<X size={11} aria-hidden="true" />
      </button>}
      {noise?.muted && <button type="button" className="filter-noise" title="管理屏蔽词" onClick={noise.muted.manage}>
        已屏蔽 {noise.muted.count} 条<ArrowUpRight size={11} aria-hidden="true" />
      </button>}
      <span className="filter-summary-count" aria-live="polite">{total} 条</span>
    </div>
    {shareable && <div className="filter-summary-actions">
      {canWatch && <button type="button" className="filter-watchword" onClick={() => watch.add(shareState.q)}>
        <Plus size={13} aria-hidden="true" />设为关注词
      </button>}
      <button type="button" className="filter-copy-link" title="复制当前筛选链接" onClick={copyLink}>
        {feedback?.copied ? <Check size={13} aria-hidden="true" /> : <Link2 size={13} aria-hidden="true" />}
        <span role="status">{feedback?.copied ? "已复制" : "复制链接"}</span>
      </button>
      <button type="button" onClick={onClear}><X size={12} aria-hidden="true" />清除筛选</button>
    </div>}
    {feedback?.copied === false && <label className="filter-link-fallback">
      <span role="status">复制失败，请手动复制链接</span>
      <input type="url" readOnly value={feedback.url} onFocus={event => event.target.select()} />
    </label>}
  </div>;
}
