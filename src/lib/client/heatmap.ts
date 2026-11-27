import type { HeatmapRow } from "../engine/reports";

const signed = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1, signDisplay: "exceptZero" });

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
