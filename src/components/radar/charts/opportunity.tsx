"use client";

import { createContext, memo, useContext, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { CartesianGrid, ReferenceArea, ReferenceLine, Scatter, ScatterChart, XAxis, YAxis, type ScatterShapeProps } from "recharts";
import { sources } from "@/config/sources";
import { gapLabels } from "@/lib/client/model";
import { opportunityPoints, opportunityThresholds, type OpportunityPoint } from "@/lib/client/opportunity";
import { useCachedTranslationLookup } from "@/lib/client/translations";
import type { GapType, TopicCluster } from "@/lib/types";
import { BilingualText } from "../bilingual-text";
import "./opportunity.css";

const kinds = ["tutorial", "alternative", "pain_point", "deep_dive", "ordinary"] as const;
type Kind = GapType | "ordinary";
const kindLabels = { ...gapLabels, ordinary: "普通热点" };
const chartHeight = 178;
const ticks = [0, 25, 50, 75, 100];
const tickStyle = { fill: "var(--muted)", fontSize: 11 };

function Mark({ kind }: { kind: Kind }) {
  switch (kind) {
    case "alternative": return <path d="M0 -5 5 0 0 5 -5 0Z" />;
    case "pain_point": return <path d="m0 -5 5 9h-10Z" />;
    case "deep_dive": return <rect x="-4" y="-4" width="8" height="8" rx=".5" />;
    case "tutorial": return <circle r="4.5" />;
    case "ordinary": return <circle r="3" fill="var(--card)" stroke="var(--muted)" strokeWidth="1.3" />;
  }
}

function platformNames(topic: TopicCluster) {
  return topic.sourceIds.map(id => sources[id].name).join("、");
}

export interface GoldenFilterProps {
  goldenCount: number;
  goldenSelected: boolean;
  onToggleGolden: () => void;
}

interface OpportunityChartProps extends GoldenFilterProps {
  topics: TopicCluster[];
  selectedId: string | null;
  onOpen: (topic: TopicCluster) => void;
}


interface Inspection {
  id: string;
  cx: number;
  cy: number;
}

interface ChartControls {
  selectedId: string | null;
  inspectedId?: string;
  tabStop?: string;
  tipId: string;
  inspect: (value: Inspection | null) => void;
  focusPoint: (id: string) => void;
  keyDown: (event: KeyboardEvent<SVGGElement>, index: number, topic: TopicCluster) => void;
  open: (topic: TopicCluster) => void;
}

const Controls = createContext<ChartControls | null>(null);

function InteractiveMark({ cx, cy, payload, index }: ScatterShapeProps) {
  const controls = useContext(Controls);
  if (!controls || cx === undefined || cy === undefined) return null;
  const { topic, x, y } = payload as OpportunityPoint;
  const kind = topic.gapType ?? "ordinary";
  const inspect = () => controls.inspect({ id: topic.id, cx, cy });
  return <g transform={`translate(${cx},${cy})`} className="opportunity-point" data-kind={kind}
    data-opportunity-index={index} role="button" tabIndex={topic.id === controls.tabStop ? 0 : -1}
    aria-label={`${topic.title}，${kindLabels[kind]}，流速 ${x}，缺口分 ${y}，${platformNames(topic)}`}
    aria-describedby={controls.inspectedId === topic.id ? controls.tipId : undefined}
    onPointerEnter={inspect} onPointerLeave={() => controls.inspect(null)}
    onFocus={() => { controls.focusPoint(topic.id); inspect(); }} onBlur={() => controls.inspect(null)}
    onKeyDown={event => controls.keyDown(event, index, topic)}
    onClick={event => { event.currentTarget.focus(); controls.open(topic); }}>
    <circle r="7" fill="transparent" stroke="none" />
    {controls.selectedId === topic.id && <circle r="7" fill="none" stroke="var(--text)" strokeWidth="1.6" />}
    <Mark kind={kind} />
  </g>;
}

// Keep the shape renderer stable across tooltip, focus and drawer changes.
// Recharts can replace SVG nodes when a new shape function is supplied.
function renderMark(props: ScatterShapeProps) {
  return <InteractiveMark {...props} />;
}

function removeEmptySurfaceTitle(surface: SVGSVGElement | null) {
  // Recharts always inserts an SVG title node, even when the chart has no title prop.
  surface?.querySelector(":scope > title:empty")?.remove();
}

export function OpportunityPlot({ width, points }: { width: number; points: OpportunityPoint[] }) {
  return <ScatterChart ref={removeEmptySurfaceTitle} width={width} height={chartHeight}
          margin={{ top: 7, right: 16, left: 1, bottom: 0 }}
          accessibilityLayer={false} role="group" aria-label="流速与缺口密度散点图">
          <CartesianGrid stroke="var(--line)" strokeDasharray="2 4" />
          <XAxis type="number" dataKey="x" domain={[0, 100]} ticks={ticks} interval={0} height={24} tick={tickStyle}
            tickLine={false} axisLine={{ stroke: "var(--muted)" }} />
          <YAxis type="number" dataKey="y" domain={[0, 100]} ticks={ticks} interval={0} width={30} tick={tickStyle}
            tickLine={false} axisLine={{ stroke: "var(--muted)" }} />
          <ReferenceArea x1={opportunityThresholds.velocity} x2={100} y1={opportunityThresholds.gap} y2={100}
            fill="var(--accent-soft)" fillOpacity={0.8} stroke="none" pointerEvents="none" zIndex={1}
            label={{ value: "黄金选题区", position: "insideTopRight", offset: 7, fill: "var(--alternative)", fontSize: 12, pointerEvents: "none" }} />
          <ReferenceLine x={opportunityThresholds.velocity} stroke="var(--muted)" strokeDasharray="4 4" pointerEvents="none" />
          <ReferenceLine y={opportunityThresholds.gap} stroke="var(--muted)" strokeDasharray="4 4" pointerEvents="none" />
          <Scatter data={points} shape={renderMark} isAnimationActive={false} />
        </ScatterChart>;
}

const ChartCanvas = memo(OpportunityPlot);

export function OpportunityTooltip({ id, point: { topic, x, y }, position, titleZh }: {
  id: string;
  point: OpportunityPoint;
  position: CSSProperties;
  titleZh?: string;
}) {
  return <div role="tooltip" id={id} className="opportunity-tooltip" style={position}>
    <strong><BilingualText original={topic.title} translation={titleZh} /></strong>
    <span>流速 {x} · 缺口分 {y} · {kindLabels[topic.gapType ?? "ordinary"]}</span>
    <span>{platformNames(topic)}</span>
  </div>;
}

export function OpportunityChart({ topics, selectedId, onOpen, goldenCount, goldenSelected, onToggleGolden }: OpportunityChartProps) {
  const titleId = useId();
  const tipId = useId();
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [inspected, setInspected] = useState<Inspection | null>(null);
  const [keyboardId, setKeyboardId] = useState<string | null>(null);
  const points = useMemo(() => opportunityPoints(topics), [topics]);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => setWidth(Math.floor(element.getBoundingClientRect().width));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const active = inspected ? points.find(point => point.topic.id === inspected.id) : undefined;
  const lookupTranslation = useCachedTranslationLookup(Boolean(active));
  const tabStop = points.find(point => point.topic.id === keyboardId)?.topic.id ?? points[0]?.topic.id;

  function keyDown(event: KeyboardEvent<SVGGElement>, index: number, topic: TopicCluster) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen(topic);
      return;
    }
    const direction = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (direction === undefined) return;
    event.preventDefault();
    const next = (index + direction + points.length) % points.length;
    frame.current?.querySelector<SVGGElement>(`[data-opportunity-index="${next}"]`)?.focus();
  }


  return <section className="opportunity-chart" aria-labelledby={titleId}>
    <header className="opportunity-head">
      <h3 id={titleId}>选题机会</h3>
      <button type="button" className="opportunity-golden" aria-pressed={goldenSelected}
        aria-description={`筛选黄金选题（流速 ≥ ${opportunityThresholds.velocity} 且缺口分 ≥ ${opportunityThresholds.gap}）`}
        onClick={onToggleGolden}>{goldenCount} 个黄金选题</button>
    </header>
    <div className="opportunity-axis">缺口密度（分）</div>
    <div ref={frame} className="opportunity-frame" style={{ height: chartHeight }}>
      {points.length === 0 ? <p className="opportunity-empty">当前筛选下暂无话题。</p> :
        width > 0 && <Controls.Provider value={{
          selectedId, inspectedId: active?.topic.id, tabStop, tipId,
          inspect: setInspected, focusPoint: setKeyboardId, keyDown, open: onOpen,
        }}>
          <ChartCanvas width={width} points={points} />
        </Controls.Provider>}
      {active && inspected && <OpportunityTooltip id={tipId} point={active} titleZh={lookupTranslation(active.topic)?.titleZh}
        position={{
          left: Math.max(0, Math.min(inspected.cx + 10, width - 224)),
          ...(inspected.cy > chartHeight / 2 ? { bottom: chartHeight - inspected.cy + 8 } : { top: inspected.cy + 8 }),
        }} />}
    </div>
    <div className="opportunity-axis opportunity-x">流速（分）</div>
    <footer className="opportunity-foot">
      <ul className="opportunity-legend" aria-label="散点图例">
        {kinds.map(kind => <li key={kind}><svg viewBox="-6 -6 12 12" data-kind={kind} aria-hidden="true"><Mark kind={kind} /></svg>{kindLabels[kind]}</li>)}
      </ul>
      {points.length > 0 && <select className="opportunity-select" aria-label="按标题选择散点话题" value="" onChange={event => {
        const point = points.find(candidate => candidate.topic.id === event.target.value);
        if (point) onOpen(point.topic);
      }}>
        <option value="" disabled>话题明细</option>
        {points.map(({ topic, x, y }) => <option key={topic.id} value={topic.id}>
          {topic.title} · {kindLabels[topic.gapType ?? "ordinary"]} · 流速 {x} · 缺口 {y} · {platformNames(topic)}
        </option>)}
      </select>}
    </footer>
  </section>;
}
