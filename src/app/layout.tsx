import type { Metadata } from "next";
import type { ReactNode } from "react";
import { themeScript } from "@/lib/client/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "TrendGap Radar · 热点与内容缺口",
  description: "聚合社区热点，发现内容缺口。",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}</body>
    </html>
  );
}
