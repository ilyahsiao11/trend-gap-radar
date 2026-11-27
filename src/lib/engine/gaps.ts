import type { GapType, SourceItem } from '../types';

export const HIGH_GAP_SCORE = 60;

const gapRules: Record<GapType, RegExp[]> = {
  alternative: [
    /\b(?:alternatives?|replacements?|instead of)\b|平替|替代(?:品|方案)?/iu,
    /\b(?:vs\.?|versus|compar(?:e|ed|ing|ison)|switch(?:ing)? from)\b|对比|比较|该选哪个/iu,
  ],
  pain_point: [
    /\b(?:frustrat(?:ed|ing|ion)|broken|hate|struggl(?:e|ing)|unusable)\b|吐槽|踩坑|难用|痛点|崩溃/iu,
    /\b(?:too expensive|overpriced|keeps? crashing|doesn.t work|fails? to)\b|太贵|用不了|一直报错/iu,
  ],
  deep_dive: [
    /\b(?:explain(?:ed|er)?|eli5|why|how (?:does|do|did).{1,75}?work)\b|为什么|原理|科普/iu,
    /\b(?:architectur(?:e|al)|deep[ -]dive|internals|under the hood)\b|架构|深度|拆解/iu,
  ],
  tutorial: [
    /\b(?:how[ -]to|how (?:do|can|should) (?:i|we)|step[ -]by[ -]step)\b|怎么(?:用|做|搭建|配置)?|如何/iu,
    /\b(?:guides?|tutorials?|workflows?|walkthrough|getting started)\b|教程|实战|入门|指南|工作流/iu,
  ],
};

function subjectFromTitle(title: string): string {
  const cleaned = title.replace(/^(?:(?:show|ask|tell) hn|eli5)\s*[:：]\s*/iu, '')
    .replace(/[.!?。？！]+$/u, '').trim();
  const subject = cleaned
    .replace(/^(?:how[ -]to|how (?:do|can|should) (?:i|we)|(?:a |the )?(?:guide|introduction) to|why|explain|(?:i(?:'m| am) )?frustrated (?:with|by))\s+/iu, '')
    .replace(/^(?:请问|为什么|如何|怎么|深度拆解|吐槽一下|吐槽)\s*/u, '')
    .replace(/(?:的?(?:原理|教程|指南|平替)|踩坑了|太贵了?)$/u, '')
    .replace(/\s+(?:is |are )?(?:too expensive|overpriced)$/iu, '').trim() || cleaned;
  return subject.length > 70 ? subject.slice(0, 69) + '…' : subject;
}

function comparisonHeadline(title: string): string | undefined {
  const text = title.replace(/^(?:(?:ask|show) hn\s*[:：]\s*|comparing |compare |对比一下|对比)/iu, '')
    .replace(/[?？!！.。]+$/u, '');
  const pair = text.match(/^(.{1,45}?)\s+(?:vs\.?|versus)\s+(.{1,45}?)(?:\s+for\s+(.{1,45}))?(?:$|[:：])/iu)
    ?? text.match(/^(.{1,45}?)(?:和|与|跟)(.{1,45}?)(?:的?对比|的?比较|该选哪个)/u)
    ?? title.match(/^compar(?:e|ing)\s+(.{1,45}?)\s+(?:and|with)\s+(.{1,45}?)[?.!]*$/iu);
  if (!pair) return undefined;
  const [left, right] = [pair[1].trim(), pair[2].trim()];
  const headline = `${left} 和 ${right} 怎么选？`.replace(/(?<=\p{Script=Han}) (?=\p{Script=Han})/gu, '');
  return pair[3] ? `用在「${pair[3].trim()}」时，${headline}` : headline;
}

function proposeTopic(type: GapType, title: string, clue: string): string {
  const subject = subjectFromTitle(title);
  if (type === 'alternative') {
    const pair = comparisonHeadline(title);
    if (pair) return `可写《${pair}》，让两个方案完成同一个任务，记录各自的设置时间、限制和成本。`;
    if (/compar|对比|比较/iu.test(clue)) {
      return `可写《${subject}时该看哪些指标？》，用同一组样例说明差异会怎样影响选择。`;
    }
    const target = title.match(/\b(?:alternatives?|replacements?) (?:to|for) (.+?)[?.!]*$/iu)?.[1] ?? subject;
    const requirement = /self[ -]hosted|自托管/iu.test(title) ? '自托管' : '替代';
    return `可写《${target} 有哪些${requirement}方案值得试？》，逐项核实原有功能能否替换，以及迁移需要多少工作。`;
  }
  if (type === 'pain_point') {
    if (/expensive|overpriced|太贵/iu.test(clue + ' ' + title)) {
      return `可写《「${subject}」的成本到底花在哪？》，按实际用量拆算费用，比较降低开销的办法。`;
    }
    return `可写《遇到「${subject}」该从哪里查起？》，复现触发条件，把排查步骤和修复后的验证结果放在一起。`;
  }
  if (type === 'deep_dive') {
    if (/architecture|internals|架构|拆解/iu.test(title)) {
      return `可写《看懂「${subject}」的内部结构》，追踪一条请求经过哪些组件，以及每一步如何改变结果。`;
    }
    return `可写《用一个例子讲清「${subject}」》，从读者能观察到的现象推回背后的机制。`;
  }
  const action = /deploy|部署/iu.test(title) ? '从环境准备写到上线，用一次健康检查验证部署结果'
    : /workflow|工作流/iu.test(title) ? '用同一份输入逐步演示每个环节，对照最后的输出'
    : '给出可复现的起点、操作步骤和完成后的检查方法';
  return `可写《一步步完成「${subject}」》，${action}。`;
}

type GapAssessment = { gapType: GapType | null; gapScore: number; gapReason: string };

export function classifyGap(items: SourceItem[]): GapAssessment {
  let result: GapAssessment = { gapType: null, gapScore: 0, gapReason: '' };
  for (const type of Object.keys(gapRules) as GapType[]) {
    const rules = gapRules[type];
    const platforms = new Set<string>();
    let strongest = 0;
    let topic = '';
    let clue = '';
    for (const item of items) {
      const titleMatches = rules.map(pattern => item.title.match(pattern)?.[0]).filter(Boolean);
      const bodyMatches = rules.map(pattern => item.description.slice(0, 500).match(pattern)?.[0]).filter(Boolean);
      if (!titleMatches.length && !bodyMatches.length) continue;
      platforms.add(item.source);
      const score = (titleMatches.length ? 65 : 40)
        + 9 * Math.max(0, titleMatches.length - 1)
        + 4 * Math.min(2, bodyMatches.length)
        + (titleMatches.length && /[?？]/u.test(item.title) ? 5 : 0);
      if (score > strongest) {
        strongest = score;
        topic = item.title;
        clue = String(titleMatches[0] ?? bodyMatches[0]);
      }
    }
    const gapScore = Math.min(100, strongest + 7 * Math.max(0, platforms.size - 1));
    if (gapScore > result.gapScore) {
      const evidence = platforms.size > 1 ? `，${platforms.size} 个平台出现了同类线索` : '';
      result = {
        gapType: type,
        gapScore,
        gapReason: `讨论中提到“${clue}”${evidence}。${proposeTopic(type, topic, clue)}`,
      };
    }
  }
  return result;
}

