"use client";

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { bubbleLabel, layoutBubbles } from "@/lib/client/bubbles";
import type { SurgingKeyword } from "@/lib/engine/reports";
import "./bubbles.css";

interface BubbleCloudProps {
  words: SurgingKeyword[];
  keyword: string;
  onKeyword: (term: string) => void;
}

export function BubbleCloud({ words, keyword, onKeyword }: BubbleCloudProps) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState("");
  const [focused, setFocused] = useState("");
  const titleId = useId();
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const measure = () => setWidth(Math.floor(element.getBoundingClientRect().width));
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { bubbles, height } = useMemo(() => layoutBubbles(words, width), [words, width]);
  const active = bubbles.find(bubble => bubble.word.term === (hovered || focused));
  const tipWidth = Math.min(width, 180);
  const tipLeft = active ? Math.max(0, Math.min(width - tipWidth, active.x - tipWidth / 2)) : 0;

  return <section className="word-cloud" aria-labelledby={titleId}>
    <header className="word-cloud-header">
      <h3 id={titleId}>跨平台飙升词</h3>
      <span>大小表示词频，色阶表示平均流速</span>
    </header>
    <div className="word-cloud-plot" ref={host}>
      {!words.length ? <p className="word-cloud-empty">当前条件下暂无跨平台飙升词。</p> : bubbles.length > 0 && (
        <svg className="word-cloud-svg" viewBox={`0 0 ${width} ${height}`} width="100%" height={height}
          role="group" aria-label="飙升词气泡，选择关键词筛选话题">
          {bubbles.map(({ word, x, y, radius }) => {
            const selected = word.term === keyword;
            const velocity = Math.min(100, Math.max(0, word.averageVelocity));
            const { fontSize, lines } = bubbleLabel(word.term, radius);
            function toggle() { onKeyword(selected ? "" : word.term); }
            return <g key={word.term} className="word-cloud-bubble" transform={`translate(${x} ${y})`}
              role="button" tabIndex={0} aria-pressed={selected}
              aria-label={`${word.term}，词频 ${word.frequency} 次，平均流速 ${word.averageVelocity}`}
              style={{ "--bubble-fill": `${12 + velocity * 0.36}%` } as CSSProperties}
              onMouseEnter={() => setHovered(word.term)} onMouseLeave={() => setHovered("")}
              onFocus={() => setFocused(word.term)} onBlur={() => setFocused("")}
              onClick={toggle} onKeyDown={event => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  if (!event.repeat) toggle();
                } else if (event.key === "Escape") {
                  setHovered("");
                  setFocused("");
                }
              }}>
              <circle className="word-cloud-disc" r={radius}/>
              <circle className="word-cloud-ring" r={Math.max(0, radius - 3)}/>
              <text fontSize={fontSize} textAnchor="middle" dominantBaseline="central">
                {lines.map((line, index) => <tspan key={index} x={0}
                  y={(index - (lines.length - 1) / 2) * fontSize * 1.12}
                  textLength={line.width} lengthAdjust="spacingAndGlyphs">{line.text}</tspan>)}
              </text>
            </g>;
          })}
        </svg>
      )}
      {active && <div className="word-cloud-tip" role="tooltip"
        style={{ width: tipWidth, left: tipLeft, top: active.y >= 68 ? active.y - 8 : active.y + 8,
          transform: active.y >= 68 ? "translateY(-100%)" : undefined }}>
        <strong>{active.word.term}</strong>
        <span>词频 {active.word.frequency} 次</span><span>平均流速 {active.word.averageVelocity}</span>
      </div>}
    </div>
  </section>;
}
