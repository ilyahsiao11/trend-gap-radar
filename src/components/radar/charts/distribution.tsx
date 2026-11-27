"use client";

import { useId } from "react";
import { gapLabels } from "@/lib/client/model";
import { gapDistribution } from "@/lib/client/gap-distribution";
import type { GapType } from "@/lib/types";
import "./distribution.css";

const percentage = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 });

interface DistributionProps {
  types: readonly (GapType | null)[];
  selected: GapType | null;
  onSelect: (value: GapType | null) => void;
  title?: string;
}

export function GapDistribution({ types, selected, onSelect, title = "缺口类型分布" }: DistributionProps) {
  const id = useId();
  const { total, segments } = gapDistribution(types);
  const toggle = (type: GapType) => onSelect(type === selected ? null : type);
  return (
    <section className="gap-distribution" aria-labelledby={id}>
      <div className="gap-distribution-head">
        <h3 id={id}>{title}</h3><span>{total} 条缺口</span>
      </div>
      {total ? <>
        <svg className="gap-distribution-track" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
          {segments.filter(segment => segment.count > 0).map(({ type, count, share, start }) =>
            <rect key={type} data-gap={type} x={start * 100} y={0} width={share * 100} height={10}
              fill={`var(--${type})`} onClick={() => toggle(type)}
              data-muted={!!selected && selected !== type}
              stroke="var(--card)" strokeWidth={1} vectorEffect="non-scaling-stroke">
              <title>{`${gapLabels[type]} · ${count} 条 · ${percentage.format(share)}`}</title>
            </rect>
          )}
        </svg>
        <div className="gap-distribution-legend" role="group" aria-label={title}>
          {segments.map(({ type, count, share }) =>
            <button key={type} type="button" aria-pressed={selected === type} disabled={!count && selected !== type}
              onClick={() => toggle(type)}>
              <i aria-hidden="true" style={{ background: `var(--${type})` }}/>
              <span>{gapLabels[type]}</span>
              <span className="gap-distribution-value">{count} 条 · {percentage.format(share)}</span>
            </button>
          )}
        </div>
      </> : <p className="gap-distribution-empty">当前范围内没有已分类的内容缺口。
        {selected && <button type="button" onClick={() => onSelect(null)}>清除缺口筛选</button>}
      </p>}
    </section>
  );
}
