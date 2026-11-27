// These questions ask for an interpretation or judgment, even when the
// subject of that judgment happens to be a tutorial or a workflow.
export const discussionPrompt = /(?:如何|怎么|怎样)\s*(?:评价|看待|理解)/u;

export function discussionQuestion(title: string) {
  const match = discussionPrompt.exec(title);
  if (!match) return null;
  // A how-to can quote another question, e.g. filtering posts titled “如何评价”.
  const before = title.slice(0, match.index);
  if (/[《「“][^》」”]*$/u.test(before) || /(?:如何|怎样|怎么|手把手)[^？?。！!]*$/u.test(before)) return null;
  return match;
}

export function discussionSubject(title: string): string | undefined {
  const match = discussionQuestion(title);
  if (!match) return undefined;
  const prefix = title.slice(0, match.index).trim();
  const before = prefix.replace(/[，,。！？?!：:]+$/u, '');
  const after = title.slice(match.index + match[0].length).trim().split(/[？?！!：:]/u)[0];
  // “怎样看待这份榜单？” can follow the actual headline after a comma.
  const refersBack = /[，,。！？?!：:]$/u.test(prefix)
    && /^(?:这(?:件事|份榜单|种现象|个问题|份财报)|此事|它)$/u.test(after);
  const subject = refersBack ? before : after || before;
  const event = subject.match(/[“「]([^”」]+)[”」](?:一事|事件|事故|争议)/u)?.[1];
  const words = Array.from((event ?? subject).trim().replace(/[，,。；;吗呢\s]+$/u, ''));
  return words.length > 68 ? words.slice(0, 67).join('').trimEnd() + '…' : words.join('');
}
