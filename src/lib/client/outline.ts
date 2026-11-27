import type { IdeaTopic } from "./model";

export function contentOutline(topic: IdeaTopic): readonly string[] {
  if (!topic.gapType) return [];

  const title = topic.title.trim().replace(/^(?:ask|show|tell) HN:\s*/iu, "").replace(/\s+/gu, " ");
  const characters = Array.from(title);
  const subject = characters.length > 76 ? characters.slice(0, 75).join("").trimEnd() + "…" : title;
  const communityCount = new Set(topic.sourceIds).size;
  const threads = communityCount > 1 ? `这 ${communityCount} 个社区的原帖` : "原帖";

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
