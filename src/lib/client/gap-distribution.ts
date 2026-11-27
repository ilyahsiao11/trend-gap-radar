import { gapLabels } from "./model";
import type { GapType } from "../types";

export const gapTypes = Object.keys(gapLabels) as GapType[];

export function gapDistribution(types: readonly (GapType | null)[]) {
  const counts: Record<GapType, number> = { tutorial: 0, alternative: 0, pain_point: 0, deep_dive: 0 };
  let total = 0;
  for (const type of types) {
    if (!type) continue;
    counts[type]++;
    total++;
  }

  let offset = 0;
  const segments = gapTypes.map(type => {
    const count = counts[type];
    const share = total ? count / total : 0;
    const start = total ? offset / total : 0;
    offset += count;
    return { type, count, share, start };
  });
  return { total, segments };
}
