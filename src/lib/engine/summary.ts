import type { SourceItem, TopicCluster } from "../types";
import { classifyGap } from "./gaps";
import { categorizeKeywords, contextKeywords, extractKeywords } from "./keywords";
import { calculateVelocity } from "./velocity";

// The server and browser use the same scoring rules for a set of visible discussions.
export function summarizeTopic(id: string, members: SourceItem[], now: number,
  titleTerms = [...new Set(members.flatMap(item => extractKeywords(item.title)))],
  primaryGapOnly = false,
): TopicCluster {
  const [primaryItem, ...relatedItems] = members;
  const tagTerms = members.map(item => item.tags.flatMap(extractKeywords));
  const context = members.flatMap((item, index) => contextKeywords(item, tagTerms[index]));
  return {
    id, title: primaryItem.title, primaryItem, relatedItems,
    sourceIds: [...new Set(members.map(item => item.source))],
    category: categorizeKeywords([...titleTerms, ...tagTerms.flat()]),
    keywords: [...new Set([...titleTerms, ...context])],
    ...calculateVelocity(members, now),
    // Related discussions of one product can have different editorial intent.
    ...classifyGap(primaryGapOnly ? [primaryItem] : members),
  };
}
