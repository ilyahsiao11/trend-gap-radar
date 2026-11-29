export const aiBriefStyles = ["wechat", "xiaohongshu", "jike", "video"] as const;
export type AiBriefStyle = typeof aiBriefStyles[number];

export const defaultAiBriefStyle: AiBriefStyle = "wechat";

export const aiBriefStyleLabels: Record<AiBriefStyle, string> = {
  wechat: "公众号深度",
  xiaohongshu: "小红书图文",
  jike: "即刻短评",
  video: "视频脚本",
};

export function parseAiBriefStyle(value: unknown): AiBriefStyle {
  return aiBriefStyles.find(style => style === value) ?? defaultAiBriefStyle;
}
