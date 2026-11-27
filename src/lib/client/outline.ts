import { isArchived, type IdeaTopic } from "./model";
import { painScenario } from "../engine/gaps";
import { discussionSubject } from "../engine/discussion-question";

function outlineSubject(raw: string) {
  const title = raw.trim().replace(/^(?:ask|show|tell) HN:\s*/iu, "").replace(/\s+/gu, " ");
  const characters = Array.from(title);
  return characters.length > 76 ? characters.slice(0, 75).join("").trimEnd() + "…" : title;
}

export function contentOutline(topic: IdeaTopic): readonly string[] {
  if (!topic.gapType) return [];

  const archived = isArchived(topic);
  const primary = archived ? topic : topic.primaryItem;
  const pain = topic.gapType === "pain_point"
    ? painScenario(primary, archived ? [] : topic.relatedItems)
      ?? (topic.title !== primary.title ? painScenario({ title: topic.title }) : undefined)
    : undefined;
  const title = pain?.title ?? topic.title;
  const subject = outlineSubject(title);
  const communityCount = new Set(topic.sourceIds).size;
  const threads = communityCount > 1 ? `这 ${communityCount} 个社区的原帖` : "原帖";
  const discussion = discussionSubject(title);
  if (discussion && pain?.kind === "incident") return [
    `围绕「${discussion}」列一条时间线，注明最早的反馈与随后公开的回应。`,
    `对照${threads}与一手材料，逐项区分已核实的事实、当事方说法和未决问题。`,
    "说明哪些人可能受到影响，并列出还需追踪的证据或处理进展。",
  ];
  if (discussion && topic.gapType === "deep_dive") return [
    `从「${discussion}」中的一个具体问题讲起，交代读者理解它所需的背景。`,
    `从${threads}选取有代表性的观点，回查各自引用的资料和判断标准。`,
    "用一个具体例子解释不同判断为何出现，指出现有证据能支持的结论。",
  ];

  if (pain?.kind === "reliability") return [
    `根据${pain.title === primary.title || pain.title === topic.title ? "主帖" : "关联帖"}记录的改动，梳理变更前后的关键路径，把正常输入、异常和边界用例列成对照表。`,
    "用同一组输入回放新旧实现，对照返回值与副作用。结合静态检查和回归测试，找出断言漏掉的行为变化。",
    "列出上线前仍需验证的风险、上线后的观察指标，以及触发回滚的条件和步骤。",
  ];
  if (pain?.kind === "limit" || pain?.kind === "capability") return [
    `从「${subject}」提取用户遇到问题时的任务、账号条件与预期结果。`,
    pain.kind === "limit"
      ? `回查${threads}，在不同账号和用量下核实问题能否复现，记录触发限制的阈值和恢复时间。`
      : `回查${threads}，固定输入与配置，核实问题能否复现，比较更新前后的完成率与失败样例。`,
    "区分已经复现的现象与仍待验证的反馈，给出读者可以复查的方法。",
  ];

  switch (topic.gapType) {
    case "tutorial": return [
      `写清「${subject}」要完成的任务、所需环境和验收标准。`,
      "用一个最小样例逐步操作，每一步都给出可核对的结果。",
      `回查${threads}，挑一个容易卡住的环节，演示如何排查。`,
    ];
    case "alternative": return [
      `围绕「${subject}」，列出候选方案和读者最在意的取舍。`,
      `参考${threads}选定同一项任务，对比各方案的成本、耗时和限制。`,
      "按使用场景给出选择建议，写清什么条件会改变结论。",
    ];
    case "pain_point": return [
      `还原「${subject}」里的使用场景，分别记录用户的预期和实际反馈。`,
      `回查${threads}，逐一改变测试条件，核实问题能否复现以及影响范围。`,
      "用同一任务测试替代做法，比较结果与成本，注明适用条件。",
    ];
    case "deep_dive": return [
      `从「${subject}」选一个可观察的现象，界定需要解释的概念。`,
      "用一个具体例子串起机制，标出输入、关键过程和输出。",
      `参考${threads}选一个边界情形，只改变一个条件，检验解释是否成立。`,
    ];
  }
}
