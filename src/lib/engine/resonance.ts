import type { SourceItem } from '../types';
import { stripRssFooter } from '../rss-summary';
import { entities, newsEntities, newsSpellings } from './aliases';
import { extractKeywords } from './keywords';

type Alias = readonly [id: string, names: RegExp];

const nonProductUses: Record<string, RegExp> = {
  gemini: /\b(?:constellation|horoscope|zodiac|gemini (?:telescope|observatory|exchange))\b|星座|双子座/iu,
  codex: /\b(?:manuscript|medieval|ancient codex)\b|手抄本|古抄本/iu,
  cursor: /\b(?:mouse|database|sql|css) cursor\b|鼠标指针|数据库游标/iu,
};

const features: Alias[] = [
  ['price', /\b(?:pricing|prices?|costs?|bills?|fees?)\b|定价|价格|售价|[涨降]价|费用|成本/giu],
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

// News about different products from one company frequently shares verbs such as
// "launch" or "recall". Pair the angle with a named product or process node.
const newsProducts: Alias[] = [
  ['blade-battery', /\bblade batter(?:y|ies)\b|刀片电池/iu],
  ['solid-state-battery', /\bsolid[ -]state batter(?:y|ies)\b|固态电池/iu],
  ['fsd', /\b(?:fsd|full self[ -]driving)\b|完全自动驾驶/iu],
  ['robotaxi', /\brobotaxis?\b|无人驾驶出租车/iu],
  ['nand', /\bnand\b|堆叠闪存/iu],
  ['azure', /\bazure\b|微软云/iu],
  ['eks', /\beks\b|弹性\s*kubernetes\s*服务/iu],
  ['doubao', /\bdoubao\b|豆包/iu],
  ['qwen', /\bqwen\b|通义千问/iu],
  ['wechat', /\bwechat\b|微信/iu],
  ['blackwell', /\bblackwell\b|布莱克韦尔/iu],
  ['worlds', /\bworlds\b|全球总决赛|世界赛/iu],
];
const newsFacets: Alias[] = [
  ['case', /\b(?:phone cases?|protective cases?|cases)\b|保护壳|手机壳/iu],
  ['controller', /\bcontrollers?\b|手柄/iu],
  ['voice', /\b(?:voice|speech)\b|语音/iu],
  ['image', /\b(?:image|image generation)\b|图像|生图/iu],
  ['tickets', /\btickets?\b|门票/iu],
  ['documentary', /\bdocumentar(?:y|ies)\b|纪录片/iu],
];
const newsAngles: Alias[] = [
  ...features,
  ['recall', /\brecall(?:s|ed|ing)?\b|召回/iu],
  ['production', /\b(?:mass production|volume production)\b|量产/iu],
  ['deliveries', /\bdeliver(?:y|ies)\b|交付/iu],
  ['sales', /\b(?:unit sales|units sold)\b|销量/iu],
  ['range', /\bdriving range\b|续航/iu],
  ['champion', /\b(?:wins?|won|champions?)\b|夺冠|斩获冠军/iu],
];

function newsModels(text: string): Set<string> {
  const models = new Set<string>();
  for (const [, family, number, variant] of text.matchAll(/\b(model|pixel|galaxy|rtx|switch|playstation|ps)[ -]?(\d+[a-z]*|s\d+|[sxy])(?:[ -](pro max|pro|ultra|plus|max|lite))?\b/giu)) {
    models.add([family === 'ps' ? 'playstation' : family, number, variant].filter(Boolean).join('-'));
  }
  for (const [, size] of text.matchAll(/(\d+(?:\.\d+)?)\s*(?:nm\b|纳米)/gu)) models.add(size + 'nm');
  return models;
}

function newsContext(text: string, models: Set<string>, facets: string[]): Set<string> {
  const evidence = new Set<string>();
  // 摘牌 also means acquiring a parcel of land. Look for securities language.
  if (/\bdelist(?:ing|ed|s)?\b|退市|取消.{0,8}上市地位|上市地位.{0,4}取消/iu.test(text)
    || (/摘牌/u.test(text) && /交易所|联交所|停牌|股票|证券|上市/u.test(text) && !/用地|土地|地块/u.test(text))) {
    evidence.add('delisting');
  }
  const subjects = models.size ? models : newsProducts.filter(([, names]) => names.test(text)).map(([id]) => id);
  const angles = newsAngles.filter(([, names]) => text.search(names) !== -1).map(([id]) => id);
  for (const subject of subjects) {
    for (const angle of angles) evidence.add([subject, ...facets, angle].join('/'));
  }
  return evidence;
}

export const broadTerms = new Set([
  'ai', 'tech', 'app', 'api', 'model', 'llm', 'ml', 'data', 'software', 'opensource', 'code',
  'coding', 'developer', 'architecture', 'deploy', 'local', 'system', 'performance', 'database', '2d', '3d',
  'agent', 'platform', 'service', 'server', 'community', 'development', 'release', 'version', 'cloud',
  '互联网', '技术', '产品', '应用', '平台', '系统', '开源', '软件', '代码', '模型', '功能',
  '用户', '版本', '服务', '开发', '支持', '教程', '工具',
]);

// General company-news verbs and product-family labels cannot by themselves
// substantiate a fuzzy headline match between two reports about the same issuer.
const genericNewsTerms = new Set([...newsAngles.map(([id]) => id), ...broadTerms,
  ...'pixel galaxy switch playstation ps recall recalls launch launches news plans pricing price prices 发布 计划 降价 上市 价格 售价 新品'.split(' '),
]);
export const isDistinctiveNewsTerm = (term: string) => !genericNewsTerms.has(term);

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
  const newsAnchors = new Set<string>();
  for (const entity of newsEntities) {
    for (const names of newsSpellings(text, entity)) {
      if (!text.matchAll(names).next().value) continue;
      newsAnchors.add(entity.id);
      anchors.add(entity.id);
      remaining = remaining.replace(names, ' ');
    }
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
  const models = newsAnchors.size ? newsModels(text) : new Set<string>();
  const facets = newsAnchors.size ? newsFacets.filter(([, names]) => names.test(text)).map(([id]) => id) : [];
  return { anchors, fine, context, newsAnchors, models, facet: facets.join('/'),
    newsContext: newsAnchors.size === 1 ? newsContext(text, models, facets) : new Set<string>() };
}

const labels = new Map(entities.map(([id, label]) => [id, label]));
for (const entity of newsEntities) labels.set(entity.id, entity.label);
export const resonanceLabel = (id: string) => labels.get(id) ?? id;
