import type { ReactNode } from "react";
import type { AiBrief } from "@/lib/ai-content";
import "./ai-writing.css";

export function AiBriefContent({ brief, highlight = text => text, heading: Heading = "h5" }: {
  brief: AiBrief;
  highlight?: (text: string) => ReactNode;
  heading?: "h3" | "h5";
}) {
  return <div className="ai-brief-content">
    <section><Heading>标题备选</Heading><ul>{brief.titles.map((line, index) => <li key={index}>{highlight(line)}</li>)}</ul></section>
    <section><Heading>差异化切入角度</Heading><p>{highlight(brief.angle)}</p></section>
    <section><Heading>写作大纲</Heading><ol>{brief.outline.map((line, index) => <li key={index}>{highlight(line)}</li>)}</ol></section>
    <section><Heading>事实核查清单</Heading><ul>{brief.factChecks.map((line, index) => <li key={index}>{highlight(line)}</li>)}</ul></section>
  </div>;
}
