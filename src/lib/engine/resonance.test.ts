import { describe, expect, it } from 'vitest';
import { projectTopics } from '../client/filters';
import type { SourceId, SourceItem } from '../types';
import { classifyGap } from './gaps';
import { clusterTopics } from './topics';

const now = Date.UTC(2026, 10, 27, 12);

function post(source: SourceId, id: string, title: string, overrides: Partial<SourceItem> = {}): SourceItem {
  return {
    id, source, region: source === 'v2ex' || source === 'sspai' ? 'cn' : 'overseas',
    title, url: 'https://' + source + '.test/' + id, description: '', tags: [],
    publishedAt: new Date(now - 2 * 3_600_000).toISOString(), points: 0, comments: 0, ...overrides,
  };
}

describe('cross-platform entity resonance', () => {
  it.each([
    ['Anthropic changed its prompt caching policy', 'Claude 缓存到底能省多少钱？', 'Claude / Anthropic'],
    ['OpenAI rate limits behind the scenes', 'ChatGPT 额度突然收紧', 'ChatGPT / OpenAI'],
    ['A backup schedule for self-hosting at home', 'NAS 备份怎样才能找回误删的照片？', '自托管'],
    ['On-device LLM inference latency on a train', '本地模型推理速度实测', '本地模型'],
    ['Blocking YouTube ads at home', '油管广告的投放方式变了', 'YouTube'],
    ['I tried building a Model Context Protocol service', '模型上下文协议如何管理授权？', 'MCP'],
  ])('recognizes a shared angle in "%s" and "%s"', (left, right, entity) => {
    const topics = clusterTopics([post('hackernews', 'a', left), post('v2ex', 'b', right)], now);
    expect(topics).toHaveLength(1);
    expect(topics[0].resonance?.entity).toBe(entity);
    expect(topics[0].sourceIds).toHaveLength(2);
  });

  it('treats a Product Hunt tagline as product evidence while ignoring incidental prose and tags', () => {
    const feature = post('devto', 'a', 'Claude Code --resume and session persistence');
    const listing = post('producthunt', 'b', 'Hub', { description: 'Run 100 Claude Code sessions like 5. Discussion | Link' });
    const aside = post('v2ex', 'c', '周末旅行该带哪些东西？', { description: '我让 Claude Code 帮我改了网页。', tags: ['Claude Code'] });
    const badge = post('reddit', 'd', 'A recipe generator powered by Claude Code');
    const topics = clusterTopics([feature, listing, aside, badge], now);
    expect(topics).toHaveLength(3);
    const match = topics.find(topic => topic.resonance)!;
    expect(match.resonance?.entity).toBe('Claude Code');
    expect([...match.sourceIds].sort()).toEqual(['devto', 'producthunt']);
  });

  it('keeps product evidence after an inline reference to the Discussion | Link menu', () => {
    const feature = post('devto', 'a', 'Claude Code session sync');
    const listing = post('producthunt', 'b', 'Hub', {
      description: 'Open the Discussion | Link menu to sync Claude Code sessions. Discussion · Link',
    });
    expect(clusterTopics([feature, listing], now)[0].resonance?.entity).toBe('Claude Code');
  });

  it.each([
    ['AI app changes everything', 'AI app for iOS'],
    ['How much does an Android phone cost?', '安卓系统画面渲染机制'],
    ['Google Gemini processes handwritten receipts', 'The Gemini telescope surveys distant galaxies'],
    ['Ask HN: What do you use Codex for?', 'A medieval Codex manuscript goes on display'],
    ['OpenAI announces a research grant', 'ChatGPT can translate receipts'],
    ['Why self-host a password vault?', 'NAS 硬盘如何降噪'],
    ['Browsing in a sandbox', 'Browser extensions for students'],
  ])('keeps unrelated cross-platform stories separate for "%s"', (left, right) => {
    expect(clusterTopics([post('hackernews', 'a', left), post('v2ex', 'b', right)], now)).toHaveLength(2);
  });

  it('keeps different discussions of one product on the same platform separate', () => {
    const left = post('devto', '1', 'Claude Code guide');
    const right = post('devto', '2', 'Claude Code alternatives');
    expect(clusterTopics([left, right], now)).toHaveLength(2);
  });

  it('keeps distinct release versions on the same host separate', () => {
    const left = post('hackernews', '1', 'Linux 6.12 maintenance release schedule');
    const right = post('hackernews', '2', 'Linux 6.18 maintenance release schedule');
    expect(clusterTopics([left, right], now)).toHaveLength(2);
  });

  it('recognizes high headline overlap and gives matching publisher domains additional weight', () => {
    const title = 'Shoreline atlas maps undersea cables';
    const left = post('hackernews', '1', title);
    const expanded = post('devto', '2', 'Photographic guide to ' + title + ' with station logs');
    expect(clusterTopics([left, expanded], now)).toHaveLength(2);
    expect(clusterTopics([left, { ...expanded, url: 'https://hackernews.test/2' }], now)).toHaveLength(1);
    const [overlap] = clusterTopics([left, { ...expanded, title: title + ' offshore' }], now);
    expect(overlap.relatedItems).toHaveLength(1);
    expect(overlap.resonance).toBeUndefined();
  });

  it('keeps the editorial brief grounded in the visible lead while combining velocity and keywords', () => {
    const news = post('hackernews', 'a', 'MCP board meets in Paris', { comments: 900 });
    const tutorial = post('devto', 'b', 'How to configure MCP permission scopes?', { points: 50 });
    const complaint = post('reddit', 'c', 'MCP pricing has gotten bad', { comments: 1 });
    const [full] = clusterTopics([news, tutorial, complaint], now);
    expect(full.primaryItem).toBe(news);
    expect(full.relatedItems).toHaveLength(2);
    expect(full.gapType).toBeNull();
    expect(full.keywords).toContain('permission');
    const [visible] = projectTopics([full], ['devto', 'reddit'], now);
    expect(visible.primaryItem).toBe(tutorial);
    expect(visible).toMatchObject(classifyGap([tutorial]));
    expect(visible.resonance?.entity).toBe('MCP');
    expect(projectTopics([full], ['reddit'], now)[0]).toMatchObject(classifyGap([complaint]));
  });

  it('does not use a multi-product comparison to bridge two unrelated clusters', () => {
    const bridge = post('v2ex', 'a', '在 Codex 与 Gemini 之间怎么选？');
    const codex = post('devto', 'b', 'A week spent refactoring with Codex');
    const gemini = post('reddit', 'c', 'Gemini drawn portraits at an exhibition');
    const topics = clusterTopics([bridge, codex, gemini], now);
    expect(topics).toHaveLength(2);
    expect(topics.filter(topic => topic.resonance)).toHaveLength(1);
    expect(clusterTopics([gemini, codex, bridge], now)).toEqual(topics);
  });

  it('removes the resonance label when a filter leaves only copies of the same event', () => {
    const guide = post('hackernews', 'a', 'MCP permission registry', { points: 100 });
    const copy = post('reddit', 'b', 'Registry news from my team', { url: guide.url });
    const another = post('v2ex', 'c', '模型上下文协议有哪些调试手段？');
    const third = post('sspai', 'd', '第一次用 MCP 写笔记');
    const [full] = clusterTopics([guide, copy, another, third], now);
    expect(full.relatedItems).toHaveLength(3);
    expect(full.resonance?.entity).toBe('MCP');
    const partial = projectTopics([full], ['hackernews', 'v2ex', 'reddit'], now)[0];
    expect(partial.resonance?.entity).toBe('MCP');
    expect(partial.resonance?.sourceGroups.flat()).not.toContain('sspai');
    expect(projectTopics([full], ['hackernews', 'reddit'], now)[0].resonance).toBeUndefined();
    expect(projectTopics([full], ['reddit', 'v2ex'], now)[0].resonance).toBeUndefined();
    expect(clusterTopics([guide, copy], now)[0].resonance).toBeUndefined();
  });

  it('prioritizes platform diversity then interactions within a six-item panel and preserves overflow', () => {
    const url = 'https://example.test/release';
    const original = post('hackernews', 'lead', 'New kernel announcement', { comments: 1000, url });
    const copies = Array.from({ length: 7 }, (_, index) =>
      post('hackernews', 'hn' + index, 'Local discussion ' + index, { url, comments: index + 1 }));
    const other = post('v2ex', 'v', '内核更新后的实际体验', { url });
    const input = [original, ...copies, other];
    const topics = clusterTopics(input, now);
    const first = topics.find(topic => topic.primaryItem.id === 'lead')!;
    expect(first.relatedItems.map(item => item.id)).toEqual(['v', 'hn6', 'hn5', 'hn4', 'hn3']);
    expect(topics.every(topic => topic.relatedItems.length <= 5)).toBe(true);
    expect(topics.flatMap(topic => [topic.primaryItem.id, ...topic.relatedItems.map(item => item.id)]).sort())
      .toEqual(input.map(item => item.id).sort());
  });
});
