import type { HeatmapRow } from "../engine/reports";

const signed = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1, signDisplay: "exceptZero" });

export function heatmapReading({ overseasHeat, cnHeat, tempDiff }: HeatmapRow) {
  if (tempDiff === null) {
    if (cnHeat === null && overseasHeat !== null) return "中文社区暂无数据，暂无法比较温差。";
    if (overseasHeat === null && cnHeat !== null) return "海外社区暂无数据，暂无法比较温差。";
    return "暂无可比数据。";
  }
  if (tempDiff > 0) return `海外热度占比高出中文社区 ${tempDiff} 个百分点，可面向中文读者做科普或实测。`;
  if (tempDiff < 0) return `中文热度占比高出海外社区 ${Math.abs(tempDiff)} 个百分点，可深挖本土用户的痛点。`;
  return "两个地区的热度占比持平，可对照两地用户的具体讨论。";
}

function heatCell(value: number | null, tone: "warm" | "cool", difference = false) {
  const text = value === null ? "—" : difference ? signed.format(value) : value + "%";
  // Tint intensity uses the same [0, 100] domain for all rows and both regions.
  const tint = value === null ? 0 : 0.32 * Math.min(100, Math.abs(value));
  return { text, tone, tint };
}

export function heatmapCells(row: HeatmapRow) {
  return {
    overseas: heatCell(row.overseasHeat, "warm"),
    cn: heatCell(row.cnHeat, "cool"),
    difference: heatCell(row.tempDiff, (row.tempDiff ?? 0) < 0 ? "cool" : "warm", true),
  };
}
