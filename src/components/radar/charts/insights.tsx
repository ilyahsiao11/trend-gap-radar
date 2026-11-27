"use client";

import dynamic from "next/dynamic";
import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { ChartNoAxesCombined, ChevronDown } from "lucide-react";
import type { GoldenFilterProps } from "./opportunity";
import type { GapType, TopicCluster } from "@/lib/types";
import type { SurgingKeyword } from "@/lib/engine/reports";
import type { insightSlices } from "@/lib/client/insights";
import { BubbleCloud } from "./bubbles";
import { GapDistribution } from "./distribution";
import { Heatmap } from "./heatmap";
import "./insights.css";

const OpportunityChart = dynamic(
  () => import("./opportunity").then(module => module.OpportunityChart),
  { ssr: false, loading: () => <p className="insight-loading" role="status">正在绘制选题机会图…</p> },
);
const desktopQuery = "(min-width: 821px)";
function listenViewport(update: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

interface InsightsProps extends GoldenFilterProps {
  ranking: boolean;
  slices: ReturnType<typeof insightSlices>;
  words: SurgingKeyword[];
  keyword: string;
  category: string | null;
  gap: GapType | null;
  selectedId: string | null;
  onKeyword: (value: string) => void;
  onCategory: (value: string | null) => void;
  onGap: (value: GapType | null) => void;
  onOpen: (topic: TopicCluster) => void;
}

export function Insights({ ranking, slices, words, keyword, category, gap, selectedId,
  goldenCount, goldenSelected, onToggleGolden, onKeyword, onCategory, onGap, onOpen }: InsightsProps) {
  const desktop = useSyncExternalStore(listenViewport, () => matchMedia(desktopQuery).matches, () => false);
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const [pane, setPane] = useState<"matrix" | "words">("matrix");
  const open = expanded ?? desktop;
  const showWords = ranking || pane === "words";
  const sectionId = useId();
  const types = useMemo(() => slices.distribution.map(topic => topic.gapType), [slices.distribution]);
  return (
    <section className="visualization-slots insights" aria-label="情报洞察">
      <header className="insights-header">
        <h2><ChartNoAxesCombined size={17} aria-hidden="true" />情报洞察</h2>
        {open && !ranking && (
          <div className="insight-switch" role="group" aria-label="洞察视图">
            <button aria-pressed={!showWords} onClick={() => setPane("matrix")}>机会与温差</button>
            <button aria-pressed={showWords} onClick={() => setPane("words")}>飙升词云</button>
          </div>
        )}
        <button className="insights-toggle" aria-expanded={open} aria-controls={sectionId}
          aria-label={open ? "收起情报洞察" : "展开情报洞察"} onClick={() => setExpanded(!open)}>
          {open ? "收起" : "展开"}<ChevronDown size={14} aria-hidden="true" />
        </button>
      </header>
      <div id={sectionId} hidden={!open}>
        {open && <>
          {showWords ? (
            <div className="insight-panel" data-visualization-slot="keywords">
              <BubbleCloud words={words} keyword={keyword} onKeyword={onKeyword} />
            </div>
          ) : (
            <div className="insight-pair">
              <div className="insight-panel" data-visualization-slot="opportunity">
                <OpportunityChart topics={slices.shown} selectedId={selectedId} onOpen={onOpen}
                  goldenCount={goldenCount} goldenSelected={goldenSelected} onToggleGolden={onToggleGolden} />
              </div>
              <div className="insight-panel" data-visualization-slot="heatmap">
                <Heatmap topics={slices.heatmap} selected={category} onSelect={onCategory} />
              </div>
            </div>
          )}
          {!ranking && <div className="insight-distribution" data-visualization-slot="distribution">
            <GapDistribution types={types} selected={gap} onSelect={onGap} />
          </div>}
        </>}
      </div>
    </section>
  );
}
