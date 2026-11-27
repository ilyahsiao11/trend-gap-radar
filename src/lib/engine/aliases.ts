import type { SourceItem } from '../types';
import { stripRssFooter } from '../rss-summary';
import { extractKeywords } from './keywords';

type Alias = readonly [id: string, names: RegExp];

// Company and product families require additional context. A short list of
// narrowly named products can also anchor a cross-community discussion alone.
const entities: ReadonlyArray<readonly [id: string, label: string, names: RegExp, standalone?: boolean]> = [
  ['claude-code', 'Claude Code', /\bclaude[\s-]*code\b|克劳德代码/giu, true],
  ['claude', 'Claude / Anthropic', /\b(?:claude|anthropic)\b|克劳德/giu],
  ['chatgpt', 'ChatGPT / OpenAI', /\b(?:chat[ -]?gpt|open[ -]?ai|gpt(?:[ -]?\d+(?:\.\d+)?[a-z]?)?)\b/giu],
  ['gemini', 'Gemini', /\bgemini\b|谷歌双子星/giu, true],
  ['deepseek', 'DeepSeek', /\bdeep[ -]?seek\b|深度求索/giu],
  ['mcp', 'MCP', /\b(?:mcp|model context protocol)\b|模型(?:上下文|情境)协议/giu, true],
  ['codex', 'Codex', /\bcodex\b/giu, true],
  ['cursor', 'Cursor', /\bcursor\b/giu],
  ['antigravity', 'Antigravity', /\bantigravity\b/giu],
  ['self-hosting', '自托管', /\b(?:self[ -]?host(?:ed|ing)?|homelab|nas)\b|自托管|家庭服务器|私有部署/giu],
  ['docker', 'Docker', /\bdocker\b/giu],
  ['kubernetes', 'Kubernetes', /\b(?:kubernetes|k8s)\b/giu],
  ['postgres', 'PostgreSQL', /\b(?:postgresql|postgres)\b/giu],
  ['rust', 'Rust', /\b(?:rust|rustlang)\b/giu],
  ['linux', 'Linux', /\blinux\b/giu],
  ['ios', 'iOS', /\bios\b|苹果手机系统/giu],
  ['android', 'Android', /\bandroid\b|安卓/giu],
  ['youtube', 'YouTube', /\byou[ -]?tube\b|油管/giu],
  ['browser', '浏览器', /\b(?:web browsers?|browsers?)\b|浏览器/giu],
  ['local-llm', '本地模型', /\b(?:local (?:llms?|language models?)|on-device llms?)\b|本地(?:大语言|语言|大)?模型|端侧大模型/giu],
  ['openrouter', 'OpenRouter', /\bopenrouter\b/giu],
];

const nonProductUses: Record<string, RegExp> = {
  gemini: /\b(?:constellation|horoscope|zodiac|gemini (?:telescope|observatory|exchange))\b|星座|双子座/iu,
  codex: /\b(?:manuscript|medieval|ancient codex)\b|手抄本|古抄本/iu,
  cursor: /\b(?:mouse|database|sql|css) cursor\b|鼠标指针|数据库游标/iu,
};

const features: Alias[] = [
  ['price', /\b(?:pricing|prices?|costs?|bills?|fees?)\b|定价|价格|涨价|费用|成本/giu],
  ['quota', /\b(?:quota|rate limits?|usage limits?)\b|配额|限流|额度/giu],
  ['cache', /\bcach(?:e[sd]?|ing)\b|缓存/giu],
  ['session', /\b(?:sessions?|resume|persistence)\b|会话|持久化/giu],
  ['sync', /\bsync(?:hroni[sz](?:e|ation)|ing)?\b|同步/giu],
  ['backup', /\b(?:backups?|backing up)\b|备份/giu],
  ['deploy', /\bdeploy(?:s|ing|ed|ments?)?\b|部署/giu],
  ['migration', /\b(?:migrat(?:e|ion|ing)|switching from)\b|迁移|迁出|迁入/giu],
  ['memory', /\b(?:memory|ram|vram)\b|显存|内存/giu],
  ['inference', /\binference\b|推理/giu],
  ['quantization', /\bquanti[sz](?:ation|ed|e)\b|量化/giu],
  ['kernel', /\bkernels?\b|内核/giu],
  ['extension', /\b(?:extensions?|plugins?|plug-ins?)\b|扩展|插件/giu],
  ['security', /\b(?:security|vulnerabilit(?:y|ies))\b|安全|漏洞/giu],
  ['privacy', /\bprivacy\b|隐私/giu],
  ['advertising', /\b(?:ads?|advertis(?:ing|ements?))\b|广告/giu],
  ['translation', /\btranslat(?:e|ing|ion|or)\b|翻译/giu],
  ['workflow', /\bworkflows?\b|工作流/giu],
];

export const broadTerms = new Set([
  'ai', 'tech', 'app', 'api', 'model', 'llm', 'ml', 'data', 'software', 'opensource', 'code',
  'coding', 'developer', 'architecture', 'deploy', 'local', 'system', 'performance', 'database',
  'agent', 'platform', 'service', 'server', 'community', 'development', 'release', 'version', 'cloud',
  '互联网', '技术', '产品', '应用', '平台', '系统', '开源', '软件', '代码', '模型', '功能',
  '用户', '版本', '服务', '开发', '支持', '教程', '工具',
]);

export function resonanceSignals(item: SourceItem) {
  // Product Hunt usually publishes only a name in the title. Its tagline is
  // editorial evidence too. Other feeds' prose and tags often list incidental tools.
  const headline = item.source === 'producthunt'
    ? item.title + ' ' + stripRssFooter(item.description).slice(0, 180)
    : item.title;
  const text = headline.normalize('NFKC').toLowerCase().replace(/[‐‑‒–—]/gu, '-')
    .replace(/https?:\/\/\S+/gu, ' ');
  const anchors = new Set<string>();
  const fine = new Set<string>();
  let remaining = text;
  for (const [id, , names, standalone] of entities) {
    const match = text.matchAll(names).next().value;
    if (!match || nonProductUses[id]?.test(text)) continue;
    anchors.add(id);
    // A product merely appended as an integration badge needs contextual support.
    const prefix = text.slice(0, match.index);
    if (standalone && !/(?:\+|powered by|compatible with|兼容|支持)\s*$/u.test(prefix)) fine.add(id);
    remaining = remaining.replace(names, ' ');
  }
  const context = new Set<string>();
  for (const [id, names] of features) {
    remaining = remaining.replace(names, () => {
      context.add(id);
      return ' ';
    });
  }
  for (const token of extractKeywords(remaining)) {
    if (!broadTerms.has(token)) context.add(token);
  }
  return { anchors, fine, context };
}

const labels = new Map(entities.map(([id, label]) => [id, label]));
export const resonanceLabel = (id: string) => labels.get(id) ?? id;
