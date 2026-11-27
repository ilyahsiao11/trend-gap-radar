import type { SourceItem, TopicCluster } from "../types";
import { classifyGap } from "./gaps";
import { categorizeKeywords, extractKeywords } from "./keywords";
import { calculateVelocity } from "./velocity";

// The server and browser use the same scoring rules for a set of visible discussions.
export function summarizeTopic(id: string, members: SourceItem[], now: number,
  keywords = [...new Set(members.flatMap(item => extractKeywords(item.title)))],
): TopicCluster {
  const [primaryItem, ...relatedItems] = members;
  const tagKeywords = members.flatMap(item => item.tags.flatMap(extractKeywords));
  return {
    id, title: primaryItem.title, primaryItem, relatedItems,
    sourceIds: [...new Set(members.map(item => item.source))],
    category: categorizeKeywords([...keywords, ...tagKeywords]),
    keywords,
    ...calculateVelocity(members, now),
    ...classifyGap(members),
  };
}
