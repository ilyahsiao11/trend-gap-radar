import type { ReactNode } from "react";
import { needsZhTranslation } from "@/lib/translation-shared";
import "./bilingual-text.css";

export function BilingualText({ original, translation, highlight, before, after }: {
  original: string;
  translation?: string;
  highlight?: (text: string) => ReactNode;
  before?: ReactNode;
  after?: ReactNode;
}) {
  const translated = translation?.trim();
  const render = highlight ?? ((value: string) => value);
  if (!translated || translated === original.trim() || !needsZhTranslation(original)) {
    return <>{before}{render(original)}{after}</>;
  }
  return <>
    <span className="bilingual-translation" lang="zh-CN">{before}{render(translated)}{after}</span>
    <span className="bilingual-original" lang="en">{render(original)}</span>
  </>;
}
