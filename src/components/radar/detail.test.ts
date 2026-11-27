import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { writingStatuses, type WritingStatus } from "@/lib/client/library";
import type { ArchivedTopic } from "@/lib/client/model";
import { DetailDrawer } from "./detail";

const topic: ArchivedTopic = {
  id: "archive", archived: true, date: "2026-11-27", url: "https://example.org/topic",
  title: "SQLite indexes", sourceIds: ["devto"], velocityScore: 68, heatIndex: 72,
  gapType: null, gapScore: 0, gapReason: "",
};

function renderDrawer(status?: WritingStatus, entry = topic) {
  return renderToStaticMarkup(createElement(DetailDrawer, {
    topic: entry, status, note: "", onClose: vi.fn(), onSave: vi.fn(), onNote: vi.fn(), onStatus: vi.fn(),
  }));
}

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
