import type { Metadata } from "next";
import type { ReactNode } from "react";
import { themeScript } from "@/lib/client/theme";
import { httpUrl } from "@/lib/http-url";
import "./globals.css";

const title = "TrendGap Radar · 跨平台热点与内容缺口";
const description = "追踪十二个中外平台的热门讨论，查看哪些话题正在升温、还有哪些问题值得写，并把选题整理成 Markdown 简报。";
const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
const siteUrl = httpUrl(process.env.SITE_URL) ?? (vercelHost ? httpUrl(`https://${vercelHost}`) : undefined) ?? "http://localhost:3000";
const shareImage = { url: "/share-card.png", width: 1200, height: 630, alt: "TrendGap Radar，跨平台热点与内容缺口" };

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title,
  description,
  openGraph: {
    type: "website", locale: "zh_CN", siteName: "TrendGap Radar", url: "/",
    title, description, images: [shareImage],
  },
  twitter: { card: "summary_large_image", title, description, images: [shareImage] },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <link rel="alternate" type="application/rss+xml" href="/api/rss" title="TrendGap Radar 选题订阅" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
