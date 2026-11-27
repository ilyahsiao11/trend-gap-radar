import type { GapType, TopicCluster } from "../types";

export interface ChartSelection {
  category: string | null;
  gap: GapType | null;
  keyword: string;
}

// Each selector keeps its own alternatives visible. All other selections
// apply to its values, and the list and scatter use the full intersection.
export function insightSlices(topics: TopicCluster[], selection: ChartSelection) {
  const { category, gap, keyword } = selection;
  if (!category && !gap && !keyword) {
    return { shown: topics, heatmap: topics, distribution: topics, keywords: topics };
  }
  const shown: TopicCluster[] = [];
  const heatmap: TopicCluster[] = [];
  const distribution: TopicCluster[] = [];
  const keywords: TopicCluster[] = [];
  for (const topic of topics) {
    const inCategory = !category || topic.category === category;
    const inGap = !gap || topic.gapType === gap;
    const hasWord = !keyword || topic.keywords.includes(keyword);
    if (inCategory && inGap && hasWord) shown.push(topic);
    if (inGap && hasWord) heatmap.push(topic);
    if (inCategory && hasWord) distribution.push(topic);
    if (inCategory && inGap) keywords.push(topic);
  }
  return { shown, heatmap, distribution, keywords };
}
