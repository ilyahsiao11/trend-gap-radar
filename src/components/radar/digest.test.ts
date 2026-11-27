import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { renderDigest, type DigestTopic } from "@/lib/engine/reports";
import type { SavedStatuses } from "@/lib/client/library";
import type { GapType } from "@/lib/types";
import { Digest } from "./digest";

const guide: DigestTopic = {
  id: "guide", title: "SQLite indexes", url: "https://example.org/guide", sourceIds: ["devto"],
  velocityScore: 72, heatIndex: 60, gapScore: 81, gapReason: "用查询计划演示索引的作用。",
};
const report = renderDigest("2026-11-27", guide, {
  tutorial: [guide, { ...guide, id: "another", title: "SQLite transactions" }],
  alternative: [], pain_point: [], deep_dive: [],
});
function renderEdition(savedStatuses: SavedStatuses, selectedGap: GapType | null = null) {
  return renderToStaticMarkup(createElement(Digest, {
    digests: [report], enabled: ["devto"], selectedGap, savedStatuses,
    onOpen: vi.fn(), onSave: vi.fn(), onReset: vi.fn(), onGapChange: vi.fn(),
  }));
}

describe("digest reading and saving controls", () => {
  it("offers the short brief alongside the full edition for a filtered date", () => {
    const html = renderEdition(new Map(), "tutorial");
    const toolbar = html.match(/<div class="digest-actions">([\s\S]*?)<\/div>/)?.[1] ?? "";
    expect(toolbar.match(/<button /g)).toHaveLength(4);
    expect(toolbar).toContain('aria-label="复制速报"');
    expect(toolbar).toContain('aria-label="复制 Markdown"');
    for (const label of ["复制速报", "复制 Markdown", "下载 .md", "RSS 订阅"]) {
      expect(toolbar).toContain(label);
    }
  });

  it("uses the default RSS subscription until a gap is selected", () => {
    expect(renderEdition(new Map())).toContain('value="/api/rss"');
    expect(renderEdition(new Map(), "tutorial")).toContain('value="/api/rss?gap=tutorial"');
  });

  it("starts with four expanded sections and omits a zero saved count", () => {
    const html = renderEdition(new Map());
    expect(html.match(/class="digest-group-toggle" aria-expanded="true"/g)).toHaveLength(4);
    expect(html).not.toContain("条已收藏");
  });

  it("connects the bulk action to the rendered category panels and omits it when filtered to one", () => {
    const html = renderEdition(new Map());
    const ids = [...html.matchAll(/class="digest-group-toggle" aria-expanded="true" aria-controls="([^"]+)"/g)]
      .map(match => match[1]);
    expect(ids).toHaveLength(4);
    expect(html).toContain(`class="digest-toggle-all" aria-controls="${ids.join(" ")}">全部收起</button>`);
    const filtered = renderEdition(new Map(), "tutorial");
    expect(filtered).not.toContain('class="digest-toggle-all"');
    expect(filtered.match(/class="digest-group-toggle"/g)).toHaveLength(1);
  });

  it("shows the same status on the lead and group card with separate detail and save buttons", () => {
    const html = renderEdition(new Map([[guide.id, "drafting"]]));
    expect(html.match(/<\/button><button type="button" class="digest-save" aria-pressed="true"/g)).toHaveLength(2);
    expect(html.match(/起稿中<\/button>/g)).toHaveLength(2);
    expect(html).toContain('class="digest-save" aria-pressed="false"');
    expect(html).toContain("2 条 · 1 条已收藏");
  });
});
