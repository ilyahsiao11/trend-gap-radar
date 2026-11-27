import type { ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { httpUrl } from "@/lib/http-url";

export function DiscussionLink({ url, iconSize = 14, children }: {
  url: string; iconSize?: number; children: ReactNode;
}) {
  const href = httpUrl(url);
  if (!href) return <span>{children}</span>;
  return <a href={href} target="_blank" rel="noopener noreferrer">
    {children} <ExternalLink size={iconSize} aria-hidden="true" />
  </a>;
}
