import type { SourceItem, TopicCluster } from "../types";
import { classifyGap } from "./gaps";
import { categorizeKeywords, contextKeywords, extractKeywords } from "./keywords";
import { restoreTopicQuality } from "./quality";
import { calculateVelocity } from "./velocity";

export function summarizeTopicKeywords(members: SourceItem[],
  titleTerms = [...new Set(members.flatMap(item => extractKeywords(item.title)))],
): Pick<TopicCluster, "category" | "keywords"> {
  const tagTerms = members.map(item => item.tags.flatMap(extractKeywords));
  const contexts = members.map((item, index) => contextKeywords(item, tagTerms[index]));
  const category = categorizeKeywords(titleTerms, tagTerms.flat());
  // A Product Hunt title can consist of a name. Look for its stack in the tagline.
  const taglineTerms = members.flatMap((item, index) => item.source === "producthunt" ? contexts[index] : []);
  return {
    category: category === "general" && categorizeKeywords(taglineTerms) === "development" ? "development" : category,
    keywords: [...new Set([...titleTerms, ...contexts.flat()])],
  };
}

// The server and browser use the same scoring rules for a set of visible discussions.
export function summarizeTopic(id: string, members: SourceItem[], now: number, titleTerms?: string[], primaryGapOnly = false): TopicCluster {
  const [primaryItem, ...relatedItems] = members;
  return restoreTopicQuality({
    id, title: primaryItem.title, primaryItem, relatedItems,
    sourceIds: [...new Set(members.map(item => item.source))],
    ...summarizeTopicKeywords(members, titleTerms),
    ...calculateVelocity(members, now),
    // Related discussions of one product can have different editorial intent.
    ...classifyGap(members, primaryGapOnly),
  });
}

// Cached topics retain the source text needed to apply the expanded development vocabulary.
export function restoreDevelopmentCategory(topic: TopicCluster): TopicCluster {
  if (topic.category === "development") return topic;
  const labels = summarizeTopicKeywords([topic.primaryItem, ...topic.relatedItems]);
  return labels.category === "development" ? { ...topic, ...labels } : topic;
}
