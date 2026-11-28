"use client";

import { useId, useMemo, useState, type CSSProperties } from "react";
import { buildHeatmap } from "@/lib/engine/reports";
import { heatmapCells, heatmapReading } from "@/lib/client/heatmap";
import { categoryLabels } from "@/lib/client/model";
import type { TopicCluster } from "@/lib/types";
import "./heatmap.css";

interface HeatmapProps {
  topics: TopicCluster[];
  selected: string | null;
  onSelect: (category: string | null) => void;
}

function thermalTint(cell: ReturnType<typeof heatmapCells>["difference"]): CSSProperties | undefined {
  if (!cell.tint) return;
  return { background: `color-mix(in srgb, var(--heat-${cell.tone}) ${cell.tint}%, var(--card))` };
}

export function Heatmap({ topics, selected, onSelect }: HeatmapProps) {
  const id = useId();
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const rows = useMemo(() => buildHeatmap(topics), [topics]);
  const readingRow = rows.find(row => row.category === hovered)
    ?? rows.find(row => row.category === focused)
    ?? rows.find(row => row.category === selected);
  const missingRegion = rows.length > 0 && rows[0].tempDiff === null
    ? (rows[0].cnHeat === null ? "中文社区" : "海外社区") : "";
  return (
    <section className="region-heatmap" aria-labelledby={id}>
      <h3 id={id}>跨平台信息差</h3>
      <p className="region-heatmap-note">热度为地区内占比，温差为海外减中文（百分点）。</p>
      {rows.length ? <>
        <table aria-label="跨平台信息差热力图">
          <thead><tr><th scope="col">领域</th><th scope="col">海外热度</th><th scope="col">中文热度</th><th scope="col">温差</th></tr></thead>
          <tbody>{rows.map(row => {
            const cells = heatmapCells(row);
            const reading = heatmapReading(row);
            const label = categoryLabels[row.category] ?? row.category;
            return (
              <tr key={row.category} data-selected={row.category === selected}
                onMouseEnter={() => setHovered(row.category)} onMouseLeave={() => setHovered(null)}>
                <th scope="row"><button type="button" aria-pressed={row.category === selected}
                  aria-label={`筛选领域：${label}`} aria-description={reading}
                  onFocus={() => setFocused(row.category)} onBlur={() => setFocused(null)}
                  onClick={() => onSelect(selected === row.category ? null : row.category)}>
                  {label}
                </button></th>
                <td style={thermalTint(cells.overseas)} aria-description={`海外讨论 ${row.overseasItemCount} 条`}>
                  {cells.overseas.text}
                </td>
                <td style={thermalTint(cells.cn)} aria-description={`中文讨论 ${row.cnItemCount} 条`}>
                  {cells.cn.text}
                </td>
                <td className="region-difference" style={thermalTint(cells.difference)}>
                  {cells.difference.text}
                </td>
              </tr>
            );
          })}</tbody>
        </table>
        {readingRow && <p className="region-heatmap-reading">
          {categoryLabels[readingRow.category] ?? readingRow.category} · {heatmapReading(readingRow)}
          <span className="region-heatmap-counts">海外讨论 {readingRow.overseasItemCount} 条 · 中文讨论 {readingRow.cnItemCount} 条</span>
        </p>}
        {missingRegion && !readingRow && <p className="region-heatmap-missing">单侧暂无数据 · {missingRegion}缺少观测</p>}
      </> : <p className="region-heatmap-empty">当前筛选下暂无领域热度数据。</p>}
    </section>
  );
}
