"use client";

import { useEffect, useId, useState } from "react";
import { ArrowLeftRight, ChevronDown } from "lucide-react";
import { sources } from "@/config/sources";
import { readInfoGapHighlightsCollapsed, writeInfoGapHighlightsCollapsed } from "@/lib/client/preferences";
import { useCachedTranslationLookup } from "@/lib/client/translations";
import { classifyInfoGap, type InfoGapDirection, type InfoGapKind } from "@/lib/engine/info-gap";
import type { TopicCluster } from "@/lib/types";
import { BilingualText } from "./bilingual-text";
import { SourceDots } from "./feed";
import "./info-gap-highlights.css";

const labels = {
  "overseas-to-cn": "海外已爆 · 国内空白",
  "cn-to-overseas": "国内已爆 · 海外少见",
  "cross-region": "海内外共振",
} satisfies Record<Exclude<InfoGapKind, "none">, string>;

const suggestions: Record<keyof typeof labels, string> = {
  "overseas-to-cn": "适合抢先解读与本土化实测。",
  "cn-to-overseas": "适合补充国内背景，为海外读者整理一手案例。",
  "cross-region": "适合对照两地的关注点，核实共识与分歧。",
};

const coverageHint = "依据当前可见信源的收录情况";

function DirectionLabel({ kind }: { kind: keyof typeof labels }) {
  return <span className="info-gap-direction" data-kind={kind} title={coverageHint}>{labels[kind]}</span>;
}

export function InfoGapDetailHint({ topic }: { topic: TopicCluster }) {
  const kind = classifyInfoGap(topic);
  if (kind === "none") return null;
  return <p className="info-gap-detail-hint"><DirectionLabel kind={kind} /><span>{suggestions[kind]}</span></p>;
}

interface InfoGapHighlightsProps {
  highlights: readonly { topic: TopicCluster; kind: InfoGapDirection }[];
  onOpen: (topic: TopicCluster) => void;
}

export function InfoGapHighlights({ highlights, onOpen }: InfoGapHighlightsProps) {
  const [collapsed, setCollapsed] = useState(false);
  const headingId = useId();
  const listId = useId();
  const lookupTranslation = useCachedTranslationLookup(!collapsed && highlights.length > 0);
  useEffect(() => { setCollapsed(readInfoGapHighlightsCollapsed()); }, []);

  function toggleHighlights() {
    const next = !collapsed;
    setCollapsed(next);
    writeInfoGapHighlightsCollapsed(next);
  }

  if (!highlights.length) return null;
  return <section className="info-gap-highlights" aria-labelledby={headingId}>
    <header className="info-gap-highlights-head">
      <h2 id={headingId}><ArrowLeftRight size={15} aria-hidden="true" />跨区信息差亮点</h2>
      <button type="button" className="info-gap-highlights-toggle" aria-expanded={!collapsed} aria-controls={listId}
        aria-label={collapsed ? "展开跨区信息差亮点" : "收起跨区信息差亮点"}
        onClick={toggleHighlights}>
        {collapsed ? "展开" : "收起"}<ChevronDown size={14} aria-hidden="true" />
      </button>
    </header>
    <ul className="info-gap-highlights-grid" id={listId} hidden={collapsed}>
      {!collapsed && highlights.map(({ topic, kind }) => <li key={topic.id} data-topic-id={topic.id}>
        <button type="button" className="info-gap-highlight" aria-haspopup="dialog" data-reader-trigger onClick={() => onOpen(topic)}>
          <DirectionLabel kind={kind} />
          <span className="info-gap-highlight-title"><BilingualText original={topic.title} translation={lookupTranslation(topic)?.titleZh} /></span>
          <span className="info-gap-highlight-meta">
            <span className="info-gap-highlight-source">
              <span aria-hidden="true"><SourceDots ids={[topic.primaryItem.source]} /></span>{sources[topic.primaryItem.source].name}
            </span>
            <span>热度 {topic.heatIndex}</span><span>缺口 {topic.gapScore}</span>
          </span>
        </button>
      </li>)}
    </ul>
  </section>;
}
