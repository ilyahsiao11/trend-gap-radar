import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { sourcesForPreset } from "@/lib/client/source-presets";
import type { RadarUrlState } from "@/lib/client/url-state";
import { Toolbar } from "./toolbar";

const ranking: RadarUrlState = {
  view: "ranking", mode: "all", featured: null, gap: null, keyword: "", q: "",
};

function renderToolbar(state: RadarUrlState, overrides: Partial<ComponentProps<typeof Toolbar>> = {}) {
  return renderToStaticMarkup(createElement(Toolbar, {
    shareState: state, counts: { golden: 12, resonance: 4, new: 3 }, hasNewTopics: true,
    enabled: sourcesForPreset("all"), total: 37, searchRef: { current: null }, chartFilters: [],
    watch: { words: [], add: vi.fn() }, onClear: vi.fn(), onQuery: vi.fn(), onMode: vi.fn(),
    onFilter: vi.fn(), onHidePublished: vi.fn(), hideLowSignal: false, lowSignalCount: 0, onHideLowSignal: vi.fn(), onInfoGap: vi.fn(),
    onFocusChange: vi.fn(), ...overrides,
  }));
}

describe("shared topic toolbar", () => {
  it("offers five focus options on the featured page, with a removable summary chip only when a focus is active", () => {
    const feed = { ...ranking, view: "feed" as const };
    const defaultMarkup = renderToolbar(feed, { feedSorting: { value: "combined", change: vi.fn() } });
    expect(defaultMarkup).toMatch(/aria-label="搜索话题"[\s\S]*aria-label="精选排序"[\s\S]*aria-label="主攻赛道"/u);
    expect(defaultMarkup).toContain('<option value="all" selected="">全部均衡</option>');
    for (const [value, label] of [["ai", "AI 与大模型"], ["dev", "开发与开源"], ["biz", "商业与财经"], ["tech", "硬核科技"]]) {
      expect(defaultMarkup).toContain(`<option value="${value}">${label}</option>`);
    }
    expect(defaultMarkup).not.toContain('class="filter-summary"');
    const focusedMarkup = renderToolbar({ ...feed, focus: "ai", mode: "overseas", q: "model" });
    expect(focusedMarkup).toContain('<option value="ai" selected="">AI 与大模型</option>');
    expect(focusedMarkup).toContain('aria-label="移除筛选 主攻 AI 与大模型"');
    expect(focusedMarkup).toContain("海外社区 / 搜索「model」");
    expect(focusedMarkup).toContain("复制当前筛选链接");
    expect(renderToolbar({ ...ranking, focus: "ai" })).not.toContain("主攻");
  });

  it("exposes an independently shareable info-gap toggle only in the featured view", () => {
    expect(renderToolbar({ ...ranking, infoGap: true })).not.toContain("信息差");
    const feed = { ...ranking, view: "feed" as const };
    expect(renderToolbar(feed)).toContain('aria-pressed="false">信息差</button>');
    const active = renderToolbar({ ...feed, infoGap: true, mode: "overseas", q: "postgres" });
    expect(active).toContain('aria-pressed="true">信息差</button>');
    expect(active).toContain("海外社区 / 信息差 / 搜索「postgres」");
    expect(active).toContain("复制当前筛选链接");
  });

  it.each(["feed", "ranking"] as const)("shows the low signal setting, counters and mute manager in %s", view => {
    const state = { ...ranking, view };
    expect(renderToolbar(state)).toContain('aria-pressed="false">过滤低质</button>');
    const html = renderToolbar(state, { hideLowSignal: true, lowSignalCount: 2, muted: { count: 3, manage: vi.fn() } });
    expect(html).toContain('aria-pressed="true">过滤低质</button>');
    expect(html).toContain('title="关闭低质过滤">已过滤低质 2 条');
    expect(html).toContain('title="管理屏蔽词">已屏蔽 3 条');
    expect(html).not.toContain("复制当前筛选链接");
    expect(html).not.toContain("清除筛选");
  });

  it("shows both live counts beside the four ranking shortcuts, leaving the headers in charge of sorting", () => {
    const html = renderToolbar(ranking);
    for (const label of ["全部", "仅看内容缺口", "海外社区", "中文社区"]) {
      expect(html).toContain('>' + label + '</button>');
    }
    expect(html).toContain('黄金选题 <span class="filter-count">12</span>');
    expect(html).toContain('跨平台共振 <span class="filter-count">4</span>');
    expect(html).not.toContain("新上榜");
    expect(html).not.toContain("精选排序");
    expect(html).not.toContain('class="filter-summary"');
  });

  it.each([["golden", "黄金选题", 12], ["resonance", "跨平台共振", 4]] as const)(
    "marks the selected %s pill and describes the shareable ranking view", (featured, label, total) => {
      const html = renderToolbar({ ...ranking, featured, mode: "cn" }, { total });
      expect(html).toContain('aria-pressed="true">' + label + ' <span');
      expect(html).toContain('aria-pressed="true">中文社区</button>');
      expect(html).toContain('aria-pressed="false">全部</button>');
      expect(html).toContain(`中文社区 / ${label}</span>`);
      expect(html).toContain(`aria-live="polite">${total} 条</span>`);
      expect(html).toContain("复制当前筛选链接");
      expect(html).toContain("清除筛选");
    },
  );

  it("keeps a zero-result ranking selection visible, active and clearable after source changes", () => {
    const html = renderToolbar({ ...ranking, featured: "resonance" }, {
      counts: { golden: 1, resonance: 0, new: 0 }, total: 0, enabled: ["v2ex"],
    });
    expect(html).toContain('data-empty="true" aria-pressed="true">跨平台共振 <span class="filter-count">0</span>');
    expect(html).toContain("跨平台共振 / V2EX");
    expect(html).toContain("清除筛选");
  });

  it("keeps the incremental shortcut and editorial sort on the featured page", () => {
    const html = renderToolbar({ ...ranking, view: "feed", featured: "new" }, {
      feedSorting: { value: "gap", change: vi.fn() },
    });
    expect(html).toContain('aria-pressed="true">新上榜 <span class="filter-count">(3)</span>');
    expect(html).toContain('aria-label="精选排序"');
    expect(html).toContain('<option value="gap" selected="">按缺口分</option>');
  });

  it("provides a shareable summary when editorial value is the only active selection", () => {
    const feed = { ...ranking, view: "feed" as const };
    const combined = renderToolbar(feed, { feedSorting: { value: "combined", change: vi.fn() } });
    expect(combined).toContain('<option value="value">按创作价值</option>');
    expect(combined).not.toContain('class="filter-summary"');
    const value = renderToolbar({ ...feed, sort: "value" }, { feedSorting: { value: "value", change: vi.fn() } });
    expect(value).toContain('<option value="value" selected="">按创作价值</option>');
    expect(value).toContain("按创作价值</span>");
    expect(value).toContain("复制当前筛选链接");
    expect(value).toContain("清除筛选");
  });
});
