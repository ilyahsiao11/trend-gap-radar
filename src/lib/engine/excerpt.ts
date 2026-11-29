import { isBoardSource, sources } from "../../config/sources";
import { formatMagnitude, topicInteractions } from "../client/interactions";
import { gapLabels, isArchived, itemDescription, type IdeaTopic } from "../client/model";
import type { GapType, SourceId, SourceItem, TopicCluster } from "../types";
import { HIGH_GAP_SCORE } from "./gaps";
import { classifyInfoGap } from "./info-gap";

export interface SourceExcerpt {
  kind: "source";
  text: string;
  source: SourceId;
}

export type TopicExcerpt = SourceExcerpt | { kind: "highlight"; text: string };

const boardPlaceholder = /^(?:(?:百度|抖音)(?:实时)?(?:热搜|热榜)\s*第\s*[\d零一二三四五六七八九十百]+\s*(?:位|名)|收录于\s*(?:百度热搜(?:实时榜)?|抖音(?:实时)?热榜))(?:\s*[,，。]\s*点击查看(?:相关讨论与资讯|相关视频与讨论))?[。.!！]*$/iu;
const originPlaceholder = /^来自\s+(?:https?:\/\/)?[\p{L}\p{N}._-]+\s*[,，]\s*(?:收录于|主题涉及)(?:[^。.!！？?]|\.(?=[\p{L}\p{N}]))+[。.!！]*$/iu;
const navigationOnly = /^(?:(?:暂无|未提供|无)(?:可用|内容)?(?:摘要|简介|正文|描述)|摘要|简介|详情见(?:链接|原文)|(?:点击)?查看(?:原文|全文|原帖|链接|相关(?:讨论与资讯|视频与讨论))|阅读全文|read more|click here|(?:read (?:the )?)?full article|view (?:article|original)|link|comments|no (?:description|summary))(?:[：:。.!！…\s]*)$/iu;
const linkOnly = /^(?:<?(?:https?:\/\/|\/\/|www\.)[^\s<>]+>?|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|(?:[\p{L}\p{N}-]+\.)+(?:com|org|net|io|dev|ai|cn|app|edu|co|me|tech|rs|uk|de|jp|info|news|tv|site|xyz)(?:[/?#]\S*)?)[。.!！]*$/iu;
const linkSuffix = /\s*(?:[:：]|\bat\b)?\s*(?:https?:\/\/|www\.)\S+$/iu;
const imageOnly = /^(?:\s*[\[【](?:\d+\s*张\s*)?图片[\]】][\s。.!！]*)+$/u;
const datePrefix = /^时间为\s*\d{4}年\s*\d{1,2}月\s*\d{1,2}日\s*[,，:：]\s*/u;
const matrixIntro = /^Matrix\s*首页推荐\s*Matrix\s*是少数派的写作社区[\s\S]+?文章代表作者个人观点[。.…\s]*/iu;
const biliFiller = /^(?:点个关注再走[啊吧]?|([\p{Script=Han}]{1,3})\1{4,})[。.!！…]*$/u;

function compact(text: string) {
  return text.replace(/[\s\u200b\ufeff]+/gu, " ").trim();
}

function comparable(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, "");
}

export function isPlaceholderExcerpt(text: string, title = "") {
  const normalized = compact(text.normalize("NFKC"));
  const content = comparable(normalized);
  const heading = comparable(title.normalize("NFKC"));
  return !/[\p{L}\p{N}]/u.test(content) || content === heading
    || (heading !== "" && datePrefix.test(normalized) && comparable(normalized.replace(datePrefix, "")) === heading)
    || boardPlaceholder.test(normalized) || originPlaceholder.test(normalized)
    || navigationOnly.test(normalized.replace(linkSuffix, "")) || linkOnly.test(normalized) || imageOnly.test(normalized);
}

export function isSubstantiveExcerpt(text: string, title = "") {
  if (isPlaceholderExcerpt(text, title)) return false;
  const han = text.match(/\p{Script=Han}/gu)?.length ?? 0;
  const words = text.replace(/\S*\/\/\S+/gu, "").match(/[\p{Script=Latin}\p{N}]+/gu) ?? [];
  const letterCount = words.join("").length;
  return han >= 6 || (han >= 3 && letterCount >= 4) || (words.length >= 3 && letterCount >= 10);
}

function sourceExcerptText(item: SourceItem): string {
  let text = compact(itemDescription(item));
  if (item.source === "sspai") text = text.replace(matrixIntro, "");
  if (item.source === "bilibili" && biliFiller.test(text)) return "";

  // Some listings prepend their own full title to the actual teaser.
  const title = compact(item.title);
  if (title.length >= 12 && text.startsWith(title)) {
    const remainder = text.slice(title.length);
    const separator = remainder.match(/^\s*[:：|｜—]\s*|^\s*[。！？.!?]\s*/u);
    const explicitBoundary = separator || (/[。！？.!?]$/u.test(title) && /^[\s\p{Script=Han}]/u.test(remainder));
    const devToTitle = item.source === "devto" && /^\s+[A-Z]/u.test(remainder);
    if (explicitBoundary || devToTitle) {
      text = remainder.slice(separator?.[0].length ?? 0).trimStart();
      if (!isSubstantiveExcerpt(text)) return "";
    }
  }
  return text;
}

export function selectSourceExcerpt(topic: Pick<TopicCluster, "title" | "primaryItem" | "relatedItems">): SourceExcerpt | undefined {
  const { title, primaryItem, relatedItems } = topic;
  for (const item of [primaryItem, ...relatedItems]) {
    const text = sourceExcerptText(item);
    if (item === primaryItem ? isPlaceholderExcerpt(text, item.title) : !isSubstantiveExcerpt(text, item.title)) continue;
    if (title !== item.title && isPlaceholderExcerpt(text, title)) continue;
    return { kind: "source", text, source: item.source };
  }
}

const gapAngles: Record<GapType, string> = {
  tutorial: "整理复现步骤与常见问题",
  alternative: "对照替代方案的成本与适用场景",
  pain_point: "核实问题成因及可行的应对方法",
  deep_dive: "梳理背景、原理与可核查证据",
};

function highlightText(topic: TopicCluster) {
  const platforms = new Set(topic.sourceIds).size;
  const lead = topic.primaryItem;
  const sourceName = sources[lead.source].name;
  const { points, comments, heat } = topicInteractions([lead, ...topic.relatedItems]);
  const engagement: string[] = [];
  if (points && points > 0) engagement.push(formatMagnitude(points, "赞"));
  if (comments && comments > 0) {
    const label = topic.sourceIds.includes("zhihu") ? "条评论或回答" : "条评论";
    engagement.push(formatMagnitude(comments, label));
  }
  let activity = "";
  if (engagement.length) activity = `收到 ${engagement.join("、")}`;
  else if (heat) activity = platforms > 1
    ? `${sources[heat.source].name}记录 ${formatMagnitude(heat.value, "热度")}`
    : `热度 ${formatMagnitude(heat.value)}`;

  const direction = classifyInfoGap(topic);
  let coverage: string;
  if (direction === "cross-region") coverage = `海内外共 ${platforms} 个平台收录`;
  else if (platforms > 1) coverage = `${platforms} 个${direction === "overseas-to-cn" ? "海外" : direction === "cn-to-overseas" ? "中文" : ""}平台收录`;
  else if (isBoardSource(lead.source) && lead.feedRank && Number.isSafeInteger(lead.feedRank) && lead.feedRank > 0) coverage = `${sourceName}列第 ${lead.feedRank} 位`;
  else coverage = `${sourceName}收录`;

  const region = direction === "overseas-to-cn" ? "海外" : direction === "cn-to-overseas" ? "中文" : "";
  const regionalScope = region && platforms <= 1 ? `该话题当前仅收录${region}信源` : "";
  const knownSignals = [coverage, activity, regionalScope].filter(Boolean).join("，");
  if (topic.lowSignal) return `${knownSignals}${activity ? "" : "，暂无可用摘录"}。`;

  if (topic.gapType && topic.gapScore >= HIGH_GAP_SCORE) {
    return `${knownSignals}。「${gapLabels[topic.gapType]}」信号较强，适合${gapAngles[topic.gapType]}。`;
  }
  return `${knownSignals}${activity || platforms > 1 || regionalScope ? "" : "，暂无可用摘录"}。`;
}

export function topicExcerpt(topic: IdeaTopic): TopicExcerpt | undefined {
  if (isArchived(topic)) return undefined;
  return selectSourceExcerpt(topic) ?? { kind: "highlight", text: highlightText(topic) };
}
