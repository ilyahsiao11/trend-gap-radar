import type { TopicTranslationLookup } from "../translation-shared";
import type { TopicCluster } from "../types";
import { normalizeSearchText } from "./literal-match";
import { itemDescription } from "./model";

export const verticalFocuses = ["all", "ai", "dev", "biz", "tech"] as const;
export type VerticalFocus = typeof verticalFocuses[number];

export const verticalFocusLabels: Record<VerticalFocus, string> = {
  all: "全部均衡",
  ai: "AI 与大模型",
  dev: "开发与开源",
  biz: "商业与财经",
  tech: "硬核科技",
};

export const verticalFocusBoost = 18;

const focusCategories: Record<string, VerticalFocus> = {
  ai: "ai", development: "dev", business: "biz", technology: "tech", science: "tech",
};

// Prefer specific terms so everyday mentions of models, stock, or chips alone don't establish a focus.
const focusTerms: Record<Exclude<VerticalFocus, "all">, RegExp> = {
  ai: /\b(?:ai(?!\s+wei\s?wei)|llms?|chatgpt|gpt|claude|deepseek|anthropic|openai|ollama|codex|generative ai|artificial intelligence|machine learning|neural networks?|(?:large )?language models?|(?:foundation|diffusion|reasoning) models?|model inference)\b|大模型|大语言模型|人工智能|机器学习|神经网络|智能体|多模态|模型(?:推理|微调|蒸馏)|生成式\s*(?:ai|人工智能)/u,
  dev: /\b(?:open[ -]source|source code|software engineering|programming|compilers?|developer tooling|backend|frontend|front[ -]end|back[ -]end|debuggers?|kubernetes|k8s|docker|linux|git(?:hub|lab)?|node\.?js|typescript|javascript|python|rust(?:lang)?|sqlite|postgres(?:ql)?|redis)\b|开源|编程|源码|源代码|程序员|编译器|代码库|软件工程|数据库|容器编排|云原生|版本控制/u,
  biz: /\b(?:stock markets?|earnings reports?|financial statements?|venture capital|fundraising|startups?|saas|valuation|interest rates?|central banks?|monetary policy|fiscal policy|gross margins?|pricing strategy|private equity|wall street)\b|商业模式|财报|财经|财务报表|股市|融资|估值|市值|股价|现金流|净利润|营收|利率|货币政策|央行|宏观经济|消费市场|供应链|a\s*股/u,
  tech: /\b(?:semiconductors?|microchips?|wafer fabrication|lithography|hardware|graphics cards?|gpus?|ssds?|ddr[345]|sodium[ -]ion|solid[ -]state batter(?:y|ies)|renewable energy|electric vehicles?|solar cells?|quantum|particle physics|spaceflight|telescopes?|clinical trials?|fusion energy|consumer electronics|smartphones?)\b|半导体|芯片|晶圆|光刻|硬件|显卡|新能源|固态电池|锂电池|钠离子电池|硬盘|数码|路由器|传感器|手机|机器人|航天|卫星|火箭|天文|量子|物理|科学实验|地震|核聚变|临床试验|疫苗/u,
};

export function parseVerticalFocus(value: unknown): VerticalFocus {
  return verticalFocuses.find(focus => focus === value) ?? "all";
}

export function matchesVerticalFocus(topic: TopicCluster, focus: VerticalFocus, lookupTranslation?: TopicTranslationLookup): boolean {
  if (focus === "all" || topic.lowSignal) return false;
  if (Object.hasOwn(focusCategories, topic.category) && focusCategories[topic.category] === focus) return true;

  const pattern = focusTerms[focus];
  const matches = (text?: string) => Boolean(text && pattern.test(normalizeSearchText(text).replace(/https?:\/\/\S+/gu, " ")));
  if (matches(topic.title) || matches(itemDescription(topic.primaryItem))) return true;

  const translation = lookupTranslation?.(topic);
  return matches(translation?.titleZh) || matches(translation?.summaryZh);
}
