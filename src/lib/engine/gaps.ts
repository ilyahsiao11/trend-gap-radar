import type { GapType, SourceItem, TopicCluster } from '../types';
import { discussionPrompt, discussionQuestion, discussionSubject } from './discussion-question';

export const HIGH_GAP_SCORE = 60;

type Rule = readonly [pattern: RegExp | ((text: string, headline: string) => RegExpMatchArray | null), strength: number, titleOnly?: boolean];
type GapAssessment = { gapType: GapType | null; gapScore: number; gapReason: string };

const qualityLoss = /\b(?:nerf(?:s|ed|ing)?|degrad(?:e[sd]?|ing|ation)|downgrad(?:e[sd]?|ing)|regress(?:ed|ing|ions?))\b|降智|阉割|变慢/iu;
const accessLimit = /\b(?:rate[ -]limit(?:s|ed|ing)?|throttl(?:e[sd]?|ing)|paywall(?:s|ed)?|restrict(?:ed|ing)|lock[ -]?outs?|locked out)\b|限流|付费墙/iu;
const informationalFraming = /^(?:how[ -]to|how (?:do|can|should) (?:i|we|you)|how does|what (?:is|are)|understanding|introducing|announcing)\b|\b(?:guide|tutorial|overview|explained)\b|教程|原理|入门|如何(?:实现|设置|配置)|推出.{0,10}(?:限流|降级)功能/iu;
const sentimentStrength = 15;
const frustration = /\b(?:got(?:ten)? (?:so |really )?bad|(?<!or )worse|sucks|annoying|bloated|frustrat(?:ed|ing|ion)|hate|struggl(?:e[ds]?|ing)|unusable|dumbed down)\b|吐槽|难用|不好用|痛点|劝退|失望|越来越差/iu;
const recommendation = /好用|易用|推荐|值得买/u;
const reportedIncident = /(?<!岩石|地层|地壳|板块)断裂(?!力学|韧性|构造|带|面)|翻车(?!鱼|机)|维权|暴跌|故障(?!率|树|模型)|崩了|难用|踩坑|被坑|坑人|坑钱|(?:很|真|太|有点|是个|这么)坑|(?:产品|收费|条款|套餐)的坑|[“「]坑[”」]/u;

function proceduralQuestion(text: string) {
  return text.split(discussionPrompt).join(' ').match(/\b(?:how[ -]to|how (?:do|can|should) (?:i|we|you)|step[ -]by[ -]step)\b|怎么(?:用|做|学|写|装|修|调|改|搭建|配置|部署|解决|设置|实现|安装|使用|操作|处理)|如何(?=\s*[\p{L}\d])/iu);
}

function sentiment(text: string) {
  // “不会让你失望” is an endorsement. Keep any separate complaint in the same sentence.
  return text.replace(/(?:不会|没有|从未|没|不)(?:让|令|使)?(?:读者|用户|大家|[人你我](?:们)?)?(?:感到)?失望/gu, '').match(frustration);
}

function switchingProduct(text: string) {
  const match = text.match(/给舍不得\s*([^，。！？、：:,!?]{1,40}?)\s*的你|(?:告别|(?<!无可|不可|无法|不能)取代)\s*([^，。！？、：:,!?]{1,40})/u);
  if (!match) return null;
  const target = match[1] ?? match[2];
  const tool = /软件|工具|客户端|浏览器|编辑器|平台|系统|应用|插件|工作流|网盘|输入法/u;
  if (tool.test(target) || /[a-z]|微信|飞书|钉钉/iu.test(target)) return match;
  // Migration or a proposed replacement can identify an unfamiliar Chinese product name.
  // A benefit such as “告别拖延” alone does not imply switching products.
  if (/(?:迁移|切换|转移)(?:到|至)|改用|换用|换成|转用/u.test(text)) return match;
  return (match[1] || match[0].startsWith('取代')) && tool.test(text) ? match : null;
}

function productFriction(text: string) {
  // A mechanism can be taught, announced, or reported as an obstacle.
  const headline = cleanTitle(text);
  if (informationalFraming.test(headline)) return null;
  const candidate = headline
    // Reliability reports often enumerate rate limits among simulated test cases.
    .replace(/(?:模拟|覆盖)(?:成功|失败|异常|服务|请求|超时|限流|场景|情况|的|和|及|等|[、，,\s]){0,36}限流/gu, '')
    .replace(/\bNeRFs?\b/gu, '')
    .replace(/\b(?:(?:linear|logistic|polynomial|ridge|lasso|bayesian|quantile) regressions?|regression (?:analysis|tests?|testing|models?|suites?|coefficients?|to predict)|graceful degradation|nerf (?:guns?|blasters?|darts?))\b/giu, '')
    .replace(/\b(?:rais(?:e[sd]?|ing)|increas(?:e[sd]?|ing)|doubl(?:e[sd]?|ing)|lift(?:ed|ing)?|remov(?:e[sd]?|ing))\s+(?:(?:its|our|the|all|api)\s+)*(?:rate[ -]limits?|paywalls?)\b|(?:取消|解除|放宽)(?:了)?限流/giu, '');
  return candidate.match(qualityLoss) ?? candidate.match(accessLimit);
}

const codeChange = /重构|代码质量|\b(?:refactor(?:s|ed|ing)?|code quality)\b/iu;
const verification = /测试|回归验证|边界用例|回滚|静态检查|\b(?:tests?|testing|coverage|edge cases?|rollbacks?|static analysis)\b/iu;
const releaseRisk = /生产环境|上线|边界用例|回滚|测试覆盖|\b(?:in production|deploy(?:ment)?|rollbacks?|test (?:suites?|coverage)|edge cases?)\b/iu;
const uncertainty = /不(?:太|大|怎么)?放心|不敢(?:上线|合并|发布)|没(?:有)?把握|还没(?:有)?验证|担心|\b(?:worried|uneasy|nervous|not (?:sure|confident)|can (?:i|we) trust|afraid to (?:ship|deploy)|can we (?:safely )?(?:ship|deploy))\b/iu;

function reliabilitySignal(text: string) {
  return codeChange.test(text) && (verification.test(text) || uncertainty.test(text))
    || releaseRisk.test(text) && verification.test(text) && uncertainty.test(text);
}

function engineeringConcern(text: string, headline: string) {
  return reliabilitySignal(headline + ' ' + text) ? text.match(uncertainty) : null;
}

type PainTopic = { title: string; description?: string };
type PainScenario = { kind: 'reliability' | 'limit' | 'capability' | 'price' | 'failure' | 'incident'; title: string };

function painAngle(text: string): PainScenario['kind'] | undefined {
  const friction = productFriction(text)?.[0];
  if (friction) {
    return accessLimit.test(friction) || (/downgrad/iu.test(friction) && /plan|subscription|tier|套餐/iu.test(text)) ? 'limit' : 'capability';
  }
  if (reliabilitySignal(text)) return 'reliability';
  if (/\b(?:prices?|pricing|costs?|expensive|overpriced|unaffordable)\b|太贵|涨价|买不起|用不起/iu.test(text)) return 'price';
  if (/\b(?:crash(?:es|ed|ing)?|fail(?:s|ed|ures?)?|broken|doesn['’]?t work)\b|踩坑|报错|崩了|崩溃/iu.test(text)) return 'failure';
}

export function painScenario(primary: PainTopic, related: readonly PainTopic[] = []): PainScenario | undefined {
  for (const item of [primary, ...related]) {
    const discussion = discussionSubject(item.title);
    if (discussion && reportedIncident.test(item.title)) return { kind: 'incident', title: item.title };
    const excerpt = item.description?.slice(0, 500) ?? '';
    const kind = painAngle(item.title) ?? painAngle(excerpt)
      ?? (reliabilitySignal(item.title + ' ' + excerpt) ? 'reliability' : undefined)
      ?? (discussion ? 'incident' : undefined);
    if (kind) return { kind, title: item.title };
  }
}

const versus = /\b(?:vs|versus)\b(?!\.?\s+code\b)\.?/iu;
const quotedWork = /《[^《》]*》|〈[^〈〉]*〉|<[^<>]*>|＜[^＜＞]*＞|«[^«»]*»|‹[^‹›]*›|「[^「」]*」|『[^『』]*』|“[^“”]*”|‘[^‘’]*’|"[^"\n]*"|(?<![a-z0-9])'[^'\n]+'(?![a-z0-9])/giu;
const sportingEvent = /\b(?:nba|wnba|cba|lpl|lck|fifa|uefa|playoffs?|semifinals?|quarterfinals?|regular season|world cup|champions league|esports|basketball|football|soccer|overtime)\b|总决赛|半决赛|季后赛|常规赛|世界杯|欧冠|中超|英超|战队|球队|足球|篮球|比分(?!析)|(?<!添|增|追|叠)加时(?!间|长|区)|晋级|电竞|(?:强强|焦点|巅峰|赛场)对决|(?:今[晚夜晨日天]|明[晚日天]|周末|两队|双方)(?:将|的)?(?:上演|迎来|展开)?(?:一场)?对决|对决(?:前瞻|战报|赛果|赛程|实况|直播)/iu;

function withoutQuotedNames(text: string) {
  // Remove innermost pairs first, keeping offsets into the original headline.
  let previous: string;
  do {
    previous = text;
    text = text.replace(quotedWork, name => ' '.repeat(name.length));
  } while (text !== previous);
  return text;
}

function productVersus(text: string, headline = text) {
  if (!versus.test(text)) return null;
  const unquoted = withoutQuotedNames(text);
  if (sportingEvent.test(unquoted) || (text !== headline && sportingEvent.test(withoutQuotedNames(headline)))) return null;
  return unquoted.match(versus);
}

function comparisonCue(text: string, headline: string) {
  return text.match(/\b(?:compar(?:e|ing|ison)|compared(?=\s*(?:$|[:：])))\b|对比|(?:和|与|跟)[^，。！？]{1,20}(?:的比较|做个比较)|从.{1,30}(?:换成|换到|转到)/iu)
    ?? productVersus(text, headline);
}

const gapRules: Record<GapType, Rule[]> = {
  alternative: [
    [/\b(?:alternatives?|replacements?|instead of|switch(?:ing)? from)\b|平替|替代(?:品|方案)?/iu, 15],
    [switchingProduct, 16, true],
    [comparisonCue, 14],
    [/(?:比较一下|帮我比较)\s*[^，。！？]{1,24}(?:和|与|跟)[^，。！？]{1,24}|比较\s*[a-z][\w .+-]{0,24}(?:和|与|跟)\s*[a-z]|比较(?:这|那)?两(?:款|种|个|台)/iu, 14],
    [/选(?:哪[个款种台]|型)/u, 13, true],
    [eitherOr, 12, true],
  ],
  pain_point: [
    [text => discussionQuestion(text) ? text.match(reportedIncident) : null, 22, true],
    [productFriction, 16],
    [engineeringConcern, 16],
    [/\b(?:too (?:expensive|costly)|overpriced|unaffordable|(?:pric(?:e|es|ing)|costs?) (?:hikes?|surges?|increases?|went up|keeps? (?:rising|going up)|(?:is |are )?(?:excessive|unreasonable|too high)|(?:has |have )?(?:doubled|skyrocketed)))\b|太贵|贵得离谱|涨价|买不起|用不起/iu, 17],
    [sentiment, sentimentStrength],
    [/\b(?:broken|failed|fails? to|keeps? (?:crashing|failing)|doesn['’]?t work)\b|踩坑|崩(?:了|溃)|用不了|(?:一直|总是|反复)报错/iu, 16],
  ],
  deep_dive: [
    [discussionQuestion, 14, true],
    [/\b(?:explain(?:ed|er)?|eli5|how (?:does|do|did).{1,75}?work(?=\s*(?:[?？.!]|$)))\b|原理|科普/iu, 15],
    [/\bwhy\b(?!\s+do you (?:like|love|enjoy)\b)|为什么|为何/iu, 11],
    [/\b(?:architectur(?:e|al)|deep[ -]dive|internals|under the hood)\b|架构|深度(?:解析|解读|剖析|分析)|拆解/iu, 13],
  ],
  tutorial: [
    [/不求人|(?:免费|轻松)搞定|手把手|保姆级|一文搞懂/u, 16],
    [proceduralQuestion, 13],
    [/\b(?:guides?|tutorials?|walkthrough|getting started)\b|教程|实战|入门|指南/iu, 12],
    [/\bworkflows?\b|工作流/iu, 9],
  ],
};

function cleanTitle(title: string): string {
  return title.trim().replace(/^(?:(?:show|ask|tell) hn|eli5)\s*[:：]\s*/iu, '')
    .replace(/^(?:请问|求问|求推荐)[，,：:\s]*/u, '')
    .replace(/(?:[.!?。？！~～\s]|[吗呢嘛]|的没)+$/u, '').trim();
}

function subjectFromTitle(title: string): string {
  const cleaned = cleanTitle(title);
  const topic = cleaned.match(/^under the hood of ([^:：]+)/iu)?.[1]
    ?? cleaned.match(/^people who use ([^,]+),\s*what workflows/iu)?.[1]
    ?? cleaned;
  const subject = topic
    .replace(/^(?:how[ -]to|how (?:do|can|should) (?:i|we|you)|(?:a |the )?(?:guide|introduction) to|why(?! (?:can|do|does|did|is|are|would)\b)|explain|(?:i(?:'m| am) )?frustrated (?:with|by))\s+/iu, '')
    .replace(/^(?:为什么|为何|如何|怎么|深度拆解|吐槽一下|吐槽)\s*/u, '')
    .replace(/(?:的?(?:原理|教程|指南)|踩坑了|太贵了?)$/u, '')
    .replace(/\s+(?:(?:is |are )?(?:too expensive|overpriced)|pric(?:es?|ing) (?:has |have )?got(?:ten)? bad)$/iu, '').trim() || cleaned;
  return subject.length > 70 ? subject.slice(0, 69).replace(/\s+[\w'-]+$/u, '') + '…' : subject;
}

function comparisonText(title: string): string {
  return cleanTitle(title).replace(/^(?:(?:我?想(?:知道|问(?:一下)?)|到底|究竟)[，,\s]*)+/u, '');
}

// A clause such as “iPad 还是坏了” reports a state rather than naming a second option.
function eitherOr(title: string): RegExpMatchArray | null {
  const pair = comparisonText(title).match(/^(?:应该选|该选|选|买)?([^，。！？?]{1,30}?)\s*还是\s*(?:选|买)?([^，。！？?]{1,30}?)(?:\s*(?:(?:更|比较)?适合(?:用来)?(.{0,30})|(?:更|比较)好))?$/u);
  if (!pair || /(?:我|你|他|它|她|们|仍|最终|最后|今天|现在|结果)$/u.test(pair[1].trim())) return null;
  if (/^(?:觉得|认为|希望|想|要|得|不|很|挺|比较|一样|可以|会|能|太|没|有点|决定|建议|倾向|说|跟|坏|喜欢)|[了过着]$/u.test(pair[2].trim())) return null;
  return pair;
}

function comparisonHeadline(title: string): string | undefined {
  const text = comparisonText(title);
  const separator = productVersus(text);
  const start = separator?.index;
  const left = start === undefined ? '' : text.slice(0, start).trim();
  const right = separator && start !== undefined && left.length > 0 && left.length <= 45
    ? text.slice(start + separator[0].length).trim().match(/^(.{1,45}?)(?:\s+for\s+(.{1,45}))?(?:$|[:：])/iu) : null;
  const pair = (right ? [text, left, right[1], right[2]] : null)
    ?? text.match(/^(.{1,45}?)(?:和|与|跟)(.{1,45}?)(?:的?(?:对比|比较)|做个比较|(?:该|应该)?选哪[个种款台](?:比较好|好)?)$/u)
    ?? eitherOr(text)
    ?? text.match(/^compar(?:e|ing)\s+(.{1,45}?)\s+(?:and|with)\s+(.{1,45}?)$/iu);
  if (!pair) return undefined;
  // Use the statement-style pitch when either capture still reads like a clause.
  if (pair.slice(1, 3).some(option => /怎么|选哪|是否|适合|比较|应该|我想|[做在].{1,18}(?:用|买|选)|\b(?:should|which|what|how)\b/iu.test(option))) return undefined;
  const headline = `${pair[1].trim()} 和 ${pair[2].trim()} 怎么选？`.replace(/(?<=\p{Script=Han}) (?=\p{Script=Han})/gu, '');
  const scenario = pair[3]?.trim();
  if (!scenario) return headline;
  return /\p{Script=Han}/u.test(scenario) ? `${scenario}场景下，${headline}` : `用在「${scenario}」时，${headline}`;
}

export function painReason(scenario: PainScenario): string {
  const title = cleanTitle(scenario.title);
  const subject = subjectFromTitle(title);
  switch (scenario.kind) {
    case 'reliability': {
      const change = /重构|\brefactor/iu.test(title) ? '重构' : '代码变更';
      return `复盘这次${change}的验收过程。用相同输入运行新旧实现，核对返回值、异常和副作用，再列出测试尚未覆盖的边界用例，以及上线和回滚的条件。`;
    }
    case 'incident':
      return `从「${discussionSubject(title)}」切入，按时间核对当事人的反馈与公开回应，梳理哪些影响已有证据、哪些细节仍待证实。`;
    case 'limit':
    case 'capability': {
      const product = title.match(/^(?:is|are|has|have|did|does)\s+(.+?)\s+(?:(?:getting|being|been|really|now)\s+)*(?:nerf|degrad|downgrad|regress|throttl|restrict)\w*\b/iu)?.[1] ?? subject;
      return scenario.kind === 'limit'
        ? `可围绕「${product}」做一次使用限制实测。记录触发限制的操作、受影响的功能和恢复条件，再验证不同账户或套餐能否完成同一任务。`
        : `可围绕「${product}」做一次能力变化实测。固定输入与配置，对照更新前后的任务完成率、耗时和失败样例，标出哪些用户反馈能够复现。`;
    }
    case 'price': {
      const plan = /\b(?:hdd|ssd|hard drives?)\b|硬盘|固态盘/iu.test(title)
        ? '选几款同容量硬盘，核对近期报价与保修条件，算出每 TB 成本，给不同容量需求的读者一个购买依据'
        : '按实际用量拆算费用，标出支出增加的环节，再验证哪种调整最省钱';
      return `围绕「${subject}」，可写一份成本实测。${plan}。`;
    }
    case 'failure':
      return `从「${subject}」入手，可写一份故障排查记录。复现触发条件，逐项检验可能原因，并给出确认修复的办法。`;
  }
}

function proposeTopic(type: GapType, item: SourceItem, clue: string, items: SourceItem[]): string {
  const title = cleanTitle(item.title);
  const discussion = discussionSubject(title);
  if (type === 'pain_point') {
    const [primary, ...related] = items;
    const scenario = painScenario(primary, related);
    return scenario ? painReason(scenario)
      : `以「${subjectFromTitle(primary.title)}」为例，可写一次使用体验复盘。记录操作卡在哪一步，用相同任务验证绕行办法能省多少时间。`;
  }
  if (discussion && type === 'deep_dive') {
    return `围绕「${discussion}」写一篇背景解读。挑出讨论中一个具体判断，回到原始材料，讲清这个判断的依据和成立条件。`;
  }
  const subject = subjectFromTitle(title);
  if (type === 'alternative') {
    const migration = title.match(/从\s*(.+?)\s*(?:弃坑)?(?:转到|换到|换成)\s*(.+)$/u)
      ?? title.match(/\bswitch(?:ing)? from (.+?) to (.+)$/iu);
    if (migration) {
      return `可做一次从「${migration[1]}」到「${migration[2]}」的迁移实测。挑一项每天都会用到的任务，记录配置要改几处、历史数据能否带走。`;
    }
    const pair = comparisonHeadline(title);
    if (pair) return `可写《${pair}》。让两种方案完成同一个任务，列出各自的成本、限制和适合的人群。`;
    const target = title.match(/\b(?:alternatives?|replacements?) to (.+)$/iu)?.[1]
      ?? title.match(/^(?:best |top |\w+: )?([^:（(]{1,35}?)\s+(?:alternatives?|replacement)\b/iu)?.[1]
      ?? switchingProduct(title)?.[1]
      ?? title.replace(/^(?:有(?:没有|什么)|求推荐|求)?\s*(?:自托管的?)?\s*/u, '')
        .match(/^(.+?)(?:\s*(?:有(?:没有|什么)|的))?\s*(?:自托管的?)?\s*(?:平替|替代品)$/u)?.[1];
    if (target && !/有没有|什么|怎么|是否|哪[个种款台]/u.test(target)) {
      const headline = /self[ -]hosted|自托管/iu.test(title)
        ? `想替换 ${target.trim()}，哪些工具可以自托管？` : `${target.trim()} 有哪些替代方案值得试？`;
      const useCase = title.match(/\balternatives? for (.+?)(?: in \d{4})?$/iu)?.[1];
      const trial = /spam filter/iu.test(title) ? '用同一批正常邮件和垃圾邮件测试过滤效果，比较漏判和误判'
        : useCase ? `拿「${useCase}」作为测试任务，逐项核实功能覆盖和切换成本`
        : '用一份真实项目做迁移实测，标出常用功能中哪些能保留、哪些需要重做';
      return `可写《${headline}》。${trial}。`;
    }
    return `从「${subject}」切入，可写一篇选型实测。给候选方案设定相同的预算和任务，指出哪些差异会改变最终选择。`;
  }
  if (type === 'deep_dive') {
    const angle = /architecture|internals|under the hood|架构|拆解/iu.test(title + ' ' + clue)
      ? '选一次真实请求，沿着数据经过的组件画出路径，解释每一步如何影响结果'
      : '挑一个读者能观察到的现象，改变一个条件，对照结果讲清背后的机制';
    return `围绕「${subject}」做一期原理拆解。${angle}。`;
  }
  const action = /deploy|部署/iu.test(title) ? '从环境准备演示到上线，用一次健康检查验证部署结果'
    : /workflow|工作流/iu.test(title) ? '用同一份输入演示每个环节，让读者对照最终输出'
    : '准备一份最小样例，把每一步的操作和预期结果并排列出，让读者能自己验证';
  return `把「${subject}」整理成上手教程。${action}。`;
}

function evidence(rules: Rule[], text: string, headline: string, inTitle: boolean) {
  let strongest = 0;
  let count = 0;
  let clue = '';
  for (const [pattern, strength, titleOnly] of rules) {
    if (titleOnly && !inTitle) continue;
    const match = typeof pattern === 'function' ? pattern(text, headline) : text.match(pattern);
    if (!match) continue;
    count++;
    if (strength <= strongest) continue;
    strongest = strength;
    clue = match[0];
  }
  return { strength: strongest, count, clue };
}

function discussionBonus(item: SourceItem): number {
  const count = (value: number) => Number.isFinite(value) ? Math.max(0, value) : 0;
  // A reply is stronger evidence of an unresolved need than a vote.
  return Math.min(17, 3.2 * Math.log1p(count(item.comments)))
    + Math.min(5, 0.9 * Math.log1p(count(item.points)));
}

function questionBonus(item: SourceItem): number {
  const title = item.title.trim();
  const hasQuestionEnding = /[?？吗呢]\s*$/u.test(title);
  const ask = item.source === 'hackernews' && /^ask hn\s*[:：]\s*/iu.exec(title);
  if (ask && (hasQuestionEnding || /^(?:how|why|what|which|can|does|do|did|has|have|is|are|anyone)\b/iu.test(title.slice(ask[0].length)))) return 8;
  return hasQuestionEnding ? 4 : 0;
}

export function classifyGap(items: SourceItem[], primaryGapOnly = false): GapAssessment {
  const evidenceItems = primaryGapOnly ? items.slice(0, 1) : items;
  let result: GapAssessment = { gapType: null, gapScore: 0, gapReason: '' };
  let bestEvidence = 0;
  for (const type of Object.keys(gapRules) as GapType[]) {
    const platforms = new Set<string>();
    let strongest = 0;
    let bestItem: SourceItem | undefined;
    let clue = '';
    let primaryClue = '';
    for (const item of evidenceItems) {
      if ((type === 'tutorial' || type === 'alternative') && discussionQuestion(item.title)) continue;
      const rules = gapRules[type];
      const title = evidence(rules, item.title, item.title, true);
      const excerpt = item.description.slice(0, 500).replace(item.title, '');
      const body = evidence(rules, excerpt, item.title, false);
      if (!title.count && !body.count) continue;
      // A recommendation may mention the frustration the tool solves in passing.
      if (type === 'pain_point' && !title.count && body.count === 1 && body.strength === sentimentStrength
        && recommendation.test(item.title) && !/[?？]|求推荐|不推荐|不值得买/u.test(item.title)) continue;
      if (item === items[0]) primaryClue = title.clue || body.clue;
      platforms.add(item.source);
      const discussion = discussionBonus(item);
      const score = title.count
        ? 46 + title.strength + Math.min(8, (title.count - 1) * 4) + discussion
          + (body.count ? 3 : 0) + questionBonus(item)
        : 27 + body.strength + Math.min(6, body.count * 2) + discussion * 0.35;
      if (score <= strongest) continue;
      strongest = score;
      bestItem = item;
      clue = title.clue || body.clue;
    }
    if (!bestItem) continue;
    const score = strongest + Math.min(8, 4 * (platforms.size - 1));
    if (score <= bestEvidence) continue;
    bestEvidence = score;
    const support = platforms.size > 1 ? ` ${platforms.size} 个平台有相近的讨论。` : '';
    result = { gapType: type, gapScore: Math.min(92, Math.round(score)), gapReason: proposeTopic(type, primaryClue ? items[0] : bestItem, primaryClue || clue, items) + support };
  }
  return result;
}

// Repair previously generated copy without overwriting editorial text in imported briefs.
export function restorePainPitch<T extends { title: string; gapReason: string }>(topic: T, primary: PainTopic = topic, related: readonly PainTopic[] = []): T {
  if (!/^(?:可围绕|围绕|从|以)「/u.test(topic.gapReason)) return topic;
  const support = topic.gapReason.match(/ \d+ 个平台有相近的讨论。$/u)?.[0] ?? '';
  const original = topic.gapReason.slice(0, topic.gapReason.length - support.length);
  if (!/(?:能否完成同一任务|哪些用户反馈能够复现|读者一个购买依据|哪种调整最省钱|给出确认修复的办法|绕行办法能省多少时间|哪些细节仍待证实)。$/u.test(original)) return topic;
  const scene = painScenario(primary, related);
  if (!scene) return topic;
  const gapReason = painReason(scene) + support;
  return gapReason === topic.gapReason ? topic : { ...topic, gapReason };
}

export function refreshStoredGap(topic: TopicCluster): TopicCluster {
  if (topic.gapType === 'pain_point') return restorePainPitch(topic, topic.primaryItem, topic.relatedItems);
  if (topic.gapType !== 'alternative') return topic;
  const items = topic.resonance ? [topic.primaryItem] : [topic.primaryItem, ...topic.relatedItems];
  if (!items.some(item => [item.title, item.description.slice(0, 500)].some(text =>
    versus.test(text) && !productVersus(text, item.title)))) return topic;
  const gap = classifyGap(items);
  return gap.gapType === topic.gapType && gap.gapScore === topic.gapScore && gap.gapReason === topic.gapReason
    ? topic : { ...topic, ...gap };
}
