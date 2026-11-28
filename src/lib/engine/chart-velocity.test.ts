import { describe, expect, it } from 'vitest';
import type { SourceItem } from '../types';
import { calculateVelocity } from './velocity';

const now = Date.UTC(2026, 10, 28);
const hoursAgo = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
const chartSources = ['douyin', 'zhihu', 'bilibili', 'juejin', 'baidu'] as const;

function entry(source: SourceItem['source'], fields: Partial<SourceItem> = {}): SourceItem {
  return {
    id: source, source, region: 'cn', title: '榜单话题', url: 'https://example.com/topic',
    description: '', publishedAt: null, points: 0, comments: 0, tags: [], ...fields,
  };
}

function score(source: SourceItem['source'], fields: Partial<SourceItem>) {
  return calculateVelocity([entry(source, fields)], now);
}

describe('platform chart calibration', () => {
  it.each(chartSources)('gives a higher position more weight on %s', source => {
    const first = score(source, { feedRank: 1 });
    const last = score(source, { feedRank: 25 });
    expect(first.velocityScore).toBeGreaterThan(last.velocityScore);
    expect(first.heatIndex).toBeGreaterThan(last.heatIndex);
    expect(first.trendStatus).toBe('steady');
    for (const feedRank of [undefined, -1, 0, 1.5, Infinity]) {
      expect(score(source, { feedRank }).velocityScore).toBe(0);
    }
  });

  it('scales heat according to the platform unit and uses actual answers as a secondary signal', () => {
    const fields = { feedRank: 5, heatValue: 2_000_000 };
    expect(score('zhihu', fields).velocityScore).toBeGreaterThan(score('douyin', fields).velocityScore);
    expect(score('zhihu', { ...fields, comments: 200 }).velocityScore).toBeGreaterThan(score('zhihu', fields).velocityScore);
    expect(score('zhihu', { feedRank: 5, comments: 100_000 }).velocityScore).toBeLessThan(score('zhihu', fields).velocityScore);
  });

  it('spreads Baidu’s 30 organic positions below a viral discussion without inferring historical growth', () => {
    const board = Array.from({ length: 30 }, (_, i) => score('baidu', { feedRank: i + 1 }));
    const scores = board.map(entry => entry.velocityScore);
    expect(scores[0]).toBeGreaterThanOrEqual(55);
    expect(scores[0]).toBeLessThan(score('hackernews', { points: 500, comments: 150, publishedAt: hoursAgo(8) }).velocityScore);
    expect(scores.at(-1)).toBeGreaterThanOrEqual(20);
    expect(scores.at(-1)).toBeLessThan(45);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(new Set(scores).size).toBeGreaterThan(20);
    for (const row of board) {
      expect(row.trendStatus).toBe('steady');
      expect(new Set(row.sparkline)).toEqual(new Set([row.velocityScore]));
    }
  });

  it('weights Lobsters and HF Papers against their own community baselines', () => {
    const topic = { points: 14, comments: 2, publishedAt: hoursAgo(18) };
    const hn = score('hackernews', topic);
    const lobsters = score('lobsters', topic);
    const papers = score('huggingface', topic);
    expect(lobsters.velocityScore).toBeGreaterThan(hn.velocityScore);
    expect(papers.velocityScore).toBeGreaterThan(lobsters.velocityScore);
    expect(papers.velocityScore).toBeLessThan(70);
    expect(papers.velocityScore).toBeGreaterThan(score('huggingface', { ...topic, publishedAt: hoursAgo(96) }).velocityScore);
  });

  it.each(['arstechnica', 'techcrunch'] as const)('models recent %s headlines from publication age and feed rank', source => {
    const topic = { feedRank: 1, publishedAt: hoursAgo(18) };
    const leader = score(source, topic);
    expect(leader.velocityScore).toBeGreaterThan(30);
    expect(leader.velocityScore).toBeLessThan(50);
    expect(leader.velocityScore).toBeGreaterThan(score(source, { ...topic, feedRank: 20 }).velocityScore);
    expect(leader.velocityScore).toBeGreaterThan(score(source, { ...topic, publishedAt: hoursAgo(40) }).velocityScore);
    expect(leader.trendStatus).toBe('steady');
  });

  it('reads the age of Douyin’s chart independently of the publication age of Zhihu questions', () => {
    const current = { feedRank: 1, heatValue: 10_000_000, publishedAt: hoursAgo(1) };
    const old = { ...current, publishedAt: hoursAgo(48) };
    expect(score('douyin', old).velocityScore).toBeLessThan(score('douyin', current).velocityScore);
    expect(score('zhihu', { ...old, publishedAt: hoursAgo(24 * 365 * 10) }).velocityScore)
      .toBe(score('zhihu', current).velocityScore);
    expect(new Set(score('douyin', current).sparkline).size).toBe(1);
  });

  it('uses rank and real counters for undated Juejin articles without claiming a trend', () => {
    const fields = { feedRank: 3, points: 40, comments: 27 };
    const unknown = score('juejin', fields);
    expect(unknown.velocityScore).toBeGreaterThan(50);
    expect(unknown.trendStatus).toBe('steady');
    expect(new Set(unknown.sparkline)).toEqual(new Set([unknown.velocityScore]));
    expect(score('bilibili', fields).velocityScore).toBeLessThan(unknown.velocityScore);
    expect(score('juejin', { ...fields, points: 0, comments: 0 }).velocityScore).toBeLessThan(unknown.velocityScore);
  });

  it('uses the pace of dated videos and preserves their live placement when older', () => {
    const fields = { feedRank: 2, points: 47_442, comments: 4_398 };
    const today = score('bilibili', { ...fields, publishedAt: hoursAgo(7) });
    const old = score('bilibili', { ...fields, publishedAt: hoursAgo(120) });
    expect(today.velocityScore).toBeGreaterThan(old.velocityScore);
    expect(today.heatIndex).toBeGreaterThan(old.heatIndex);
    expect(old.velocityScore).toBeGreaterThan(15);
    expect(today.sparkline.slice(0, 6)).toEqual(Array(6).fill(0));
    expect(today.sparkline.at(-1)).toBe(today.velocityScore);
  });

  it.each(chartSources)('keeps invalid signal values finite and extreme counts below viral cross-platform scores on %s', source => {
    const plain = score(source, { feedRank: 1 });
    for (const invalid of [NaN, -1, Infinity]) {
      expect(score(source, { feedRank: 1, points: invalid, comments: invalid, heatValue: invalid })).toEqual(plain);
    }
    const extreme = score(source, { feedRank: 1, points: 1e308, comments: 1e308, heatValue: 1e308 });
    expect(extreme.velocityScore).toBeLessThanOrEqual(90);
    expect(extreme.heatIndex).toBeLessThan(100);
    expect(extreme.sparkline.every(Number.isFinite)).toBe(true);
  });

  it('rewards independent chart coverage while repeated observations on one chart keep the same velocity', () => {
    const billboard = entry('douyin', { feedRank: 1, heatValue: 12_000_000 });
    const question = entry('zhihu', { feedRank: 2, heatValue: 9_000_000 });
    const separate = [billboard, question].map(item => calculateVelocity([item], now).velocityScore);
    const shared = calculateVelocity([billboard, question], now);
    expect(shared.velocityScore).toBeGreaterThan(Math.max(...separate));
    expect(shared.velocityScore).toBeLessThanOrEqual(100);
    expect(calculateVelocity([billboard, { ...billboard, id: 'repeat' }], now).velocityScore).toBe(separate[0]);
  });

  it('keeps the four observed chart leaders competitive with a busy HN discussion', () => {
    const scores = [
      score('douyin', { feedRank: 1, heatValue: 11_166_077, publishedAt: hoursAgo(1) }),
      score('zhihu', { feedRank: 1, heatValue: 11_440_000, comments: 731, publishedAt: hoursAgo(12) }),
      score('bilibili', { feedRank: 1, points: 181_898, comments: 18_296, publishedAt: hoursAgo(8) }),
      score('juejin', { feedRank: 1, points: 40, comments: 27 }),
    ];
    const hn = score('hackernews', { points: 500, comments: 200, publishedAt: hoursAgo(8) });
    for (const topic of scores) {
      expect(topic.velocityScore).toBeGreaterThan(50);
      expect(topic.velocityScore).toBeLessThan(hn.velocityScore);
      expect(Math.abs(topic.heatIndex - hn.heatIndex)).toBeLessThan(15);
    }
  });
});
