import { useRef, useState, type ReactNode } from "react";
import { ChevronDown, Copy, Trash2 } from "lucide-react";
import { aiBriefStyleLabels, aiBriefStyles, type AiBriefStyle } from "@/lib/ai-brief-style";
import { aiBriefMarkdown } from "@/lib/client/ai-writing";
import { copyText } from "@/lib/client/clipboard";
import type { LibraryEntry } from "@/lib/client/library";
import { AiBriefContent } from "./ai-brief-content";

const archiveDate = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai",
});

export function SavedAiBriefs({ briefs, highlight, onRemove }: {
  briefs: LibraryEntry["savedBriefs"];
  highlight?: (text: string) => ReactNode;
  onRemove?: (style: AiBriefStyle) => boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<AiBriefStyle>();
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean }>();
  const panel = useRef<HTMLDetailsElement>(null);
  const styles = aiBriefStyles.filter(style => Boolean(briefs?.[style]));
  const style = selected && briefs?.[selected] ? selected : styles[0];
  const current = briefs?.[style];
  if (!current) return null;
  const { brief, savedAt } = current;

  async function copy() {
    try {
      await copyText(aiBriefMarkdown(brief, style));
      setFeedback({ message: `已复制${aiBriefStyleLabels[style]}拆解` });
    } catch {
      setFeedback({ message: "复制失败，请允许浏览器访问剪贴板后重试。", error: true });
    }
  }

  function remove() {
    if (!onRemove?.(style)) {
      setFeedback({ message: "移除拆解失败，请检查浏览器存储后重试。", error: true });
      return;
    }
    setSelected(styles.find(option => option !== style));
    setFeedback({ message: `已移除${aiBriefStyleLabels[style]}拆解` });
    if (styles.length === 1) {
      panel.current?.closest("article")?.querySelector<HTMLButtonElement>("[data-reader-trigger]")?.focus({ preventScroll: true });
    }
  }

  return <details className="idea-saved-briefs" ref={panel} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary className="idea-saved-briefs-toggle">
      <span>已存 AI 拆解</span><span className="idea-saved-brief-count"> · {styles.length} 份</span>
      <ChevronDown size={14} aria-hidden="true" />
    </summary>
    {expanded && <div className="idea-saved-brief-preview">
      <div className="idea-saved-brief-head">
        <div className="ai-brief-styles" role="group" aria-label="已存拆解风格">
          {styles.map(option => <button type="button" key={option} className="ai-brief-style" data-brief-style={option}
            aria-pressed={style === option} onClick={() => { setSelected(option); setFeedback(undefined); }}>
            {aiBriefStyleLabels[option]}
          </button>)}
        </div>
        <time dateTime={savedAt}>保存于 {archiveDate.format(new Date(savedAt))}</time>
      </div>
      <AiBriefContent brief={brief} highlight={highlight} heading="h3" />
      <footer className="ai-writing-actions">
        <button type="button" className="ai-writing-button idea-saved-brief-copy" onClick={() => void copy()}>
          <Copy size={14} aria-hidden="true" />复制 Markdown
        </button>
        {onRemove && <button type="button" className="ai-writing-button idea-saved-brief-remove" onClick={remove}>
          <Trash2 size={14} aria-hidden="true" />移除拆解
        </button>}
        {feedback && <p role={feedback.error ? "alert" : "status"} className="ai-writing-status">{feedback.message}</p>}
      </footer>
    </div>}
  </details>;
}
