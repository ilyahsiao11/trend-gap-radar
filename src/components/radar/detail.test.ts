import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { writingStatuses, type WritingStatus } from "@/lib/client/library";
import type { ArchivedTopic, IdeaTopic } from "@/lib/client/model";
import { summarizeTopic } from "@/lib/engine/summary";
import { DetailDrawer } from "./detail";

const topic: ArchivedTopic = {
  id: "archive", archived: true, date: "2026-11-27", url: "https://example.org/topic",
  title: "SQLite indexes", sourceIds: ["devto"], velocityScore: 68, heatIndex: 72,
  gapType: null, gapScore: 0, gapReason: "",
};

function renderDrawer(status?: WritingStatus, entry: IdeaTopic = topic, navigation?: ComponentProps<typeof DetailDrawer>["navigation"]) {
  return renderToStaticMarkup(createElement(DetailDrawer, {
    topic: entry, status, note: "", navigation, onClose: vi.fn(), onSave: vi.fn(), onNote: vi.fn(), onStatus: vi.fn(),
  }));
}

it("cleans the stored Product Hunt summary in the drawer body and the original-post label", () => {
  const stored = summarizeTopic("cloud-sync", [{
    source: "producthunt", region: "overseas", id: "ph-sync", title: "Claude-Mem Cloud Sync",
    description: "Switch devices. Keep your AI agents' memory. Discussion | Link",
    url: "https://www.producthunt.com/products/claude-mem", publishedAt: null, tags: [], points: 0, comments: 0,
  }], 0);
  const html = renderDrawer(undefined, stored);
  expect(html).toContain('class="idea-description">Switch devices.');
  expect(html).toContain("memory.</p>");
  expect(html).toContain("Claude-Mem Cloud Sync · Switch devices.");
  expect(html).not.toContain("Discussion | Link");
});

describe("writing status in the topic drawer", () => {
  it("shows notes but hides writing status until a topic is saved", () => {
    const html = renderDrawer();
    expect(html).toContain("<textarea");
    expect(html).not.toContain('type="radio"');
    expect(html).not.toContain('role="radiogroup"');
  });

  it.each(writingStatuses)("reflects the saved library status %s as the only checked option", status => {
    const inputs = renderDrawer(status).match(/<input\b[^>]*type="radio"[^>]*>/g) ?? [];
    expect(inputs).toHaveLength(3);
    const selected = inputs.filter(input => input.includes(" checked="));
    expect(selected).toHaveLength(1);
    expect(selected[0]).toContain(`value="${status}"`);
  });
});

describe("continuous reading in the topic drawer", () => {
  it("omits paging controls for an entry opened outside a list", () => {
    expect(renderDrawer()).not.toContain('aria-label="连续浏览话题"');
  });

  it.each([[0, 1], [-1, 3], [3, 3]])("omits paging for an unavailable position %i in %i topics", (index, total) => {
    expect(renderDrawer(undefined, topic, { index, total, onStep: vi.fn() })).not.toContain('class="idea-pager"');
  });

  it.each([
    [0, true, false], [1, false, false], [2, false, true],
  ] as const)("exposes valid directions and the one-based position at index %i", (index, previousDisabled, nextDisabled) => {
    const html = renderDrawer(undefined, topic, { index, total: 3, onStep: vi.fn() });
    const previous = html.match(/<button[^>]+aria-label="上一条"[^>]*>/)?.[0];
    const next = html.match(/<button[^>]+aria-label="下一条"[^>]*>/)?.[0];
    expect(previous).toContain('aria-keyshortcuts="["');
    expect(next).toContain('aria-keyshortcuts="]"');
    expect(previous?.includes(" disabled")).toBe(previousDisabled);
    expect(next?.includes(" disabled")).toBe(nextDisabled);
    expect(html).toContain(`>${index + 1} / 3</span>`);
  });
});

describe("archived source links", () => {
  it.each(["javascript:alert(1)", "data:text/html,example", "vbscript:example"])(
    "keeps the discussion label as plain text for %s", url => {
      const html = renderDrawer(undefined, { ...topic, url });
      expect(html).toContain(`<span>${topic.title}</span>`);
      expect(html).not.toContain("href=");
    },
  );

  it("keeps a valid source link navigable in a separate tab", () => {
    const html = renderDrawer();
    expect(html).toContain(`href="${topic.url}" target="_blank" rel="noopener noreferrer"`);
  });
});
