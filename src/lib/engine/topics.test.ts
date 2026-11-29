import { describe, expect, it } from 'vitest';
import { projectTopics } from '../client/filters';
import { sourceTranslationItem, topicTranslationItem } from '../translation-shared';
import type { SourceItem } from '../types';
import { topicExcerpt } from './excerpt';
import { classifyGap, HIGH_GAP_SCORE } from './gaps';
import { categorizeKeywords, extractKeywords } from './keywords';
import { clusterTopics } from './topics';
import { calculateVelocity } from './velocity';

const now = Date.UTC(2026, 10, 27, 12);
const hoursAgo = (n: number) => new Date(now - n * 3_600_000).toISOString();

function item(overrides: Partial<SourceItem> = {}): SourceItem {
  return {
    id: 'hn-1', source: 'hackernews', region: 'overseas', title: 'PostgreSQL joins Kubernetes',
    url: 'https://example.org/posts/database', description: '', publishedAt: hoursAgo(2),
    points: 40, comments: 10, tags: [], ...overrides,
  };
}

describe('keywords and topic clustering', () => {
  it('normalizes bilingual entities, versions and title boilerplate', () => {
    expect(extractKeywords('Ask HN: 如何对比 Chat GPT 与 GPT 4o 大语言模型？'))
      .toEqual(['chatgpt', 'gpt-4o', 'llm']);
    expect(categorizeKeywords(['gpt-4o'])).toBe('ai');
    expect(extractKeywords('GPT‑5.1')).toEqual(['gpt-5.1']);
    expect(categorizeKeywords(['kubernetes', 'postgres'])).toBe('development');
    expect(extractKeywords('C++ and C#')).toEqual(['cpp', 'csharp']);
  });

  it('groups equivalent bilingual titles across different URLs and retains the discussions', () => {
    const first = item({ title: 'How to deploy PostgreSQL on Kubernetes?' });
    const second = item({ id: 'v1', source: 'v2ex', region: 'cn', title: '如何在 Kubernetes 上部署 Postgres？', url: 'https://v2ex.com/t/42', points: 3 });
    const unrelated = item({ id: 'd1', source: 'devto', title: 'Why productivity journals work', url: 'https://dev.to/a/journals' });
    const topics = clusterTopics([first, second, first, unrelated], now);
    expect(topics).toHaveLength(2);
    const topic = topics.find(group => group.relatedItems.length)!;
    expect(topic.primaryItem).toBe(first);
    expect(topic.relatedItems).toEqual([second]);
    expect(topic.sourceIds).toEqual(['hackernews', 'v2ex']);
    expect(topic.category).toBe('development');
    expect(clusterTopics([unrelated, second, first], now)).toEqual(topics);
  });

  it('recognizes article URLs with tracking and preserves significant query identifiers', () => {
    const topic = item({ title: 'One newsroom headline', url: 'https://news.test/item?id=7&utm_campaign=weekly' });
    const other = item({ id: 'v2', title: 'Different title for linked article', url: 'http://www.news.test/item?fbclid=abc&id=7#paragraph' });
    const third = item({ id: 'hn3', title: 'Weekly birdsong', url: 'https://news.test/item?id=10' });
    expect(clusterTopics([topic, other, third], now).map(group => 1 + group.relatedItems.length).sort()).toEqual([1, 2]);
  });

  it('follows a direct repost of a related discussion', () => {
    const first = item({ title: 'Deploy PostgreSQL on Kubernetes', points: 150 });
    const translated = item({ id: 'v4', source: 'v2ex', title: '如何在 Kubernetes 上部署 Postgres？', url: 'https://v2ex.com/t/4' });
    const repost = item({ id: 'r1', source: 'reddit', title: 'An answer to my question', url: translated.url, points: 0, comments: 0 });
    expect(clusterTopics([first, translated, repost], now)[0].sourceIds).toEqual(['hackernews', 'v2ex', 'reddit']);
  });

  it('keeps unrelated stories on common homepages or with generic AI vocabulary apart', () => {
    const titles = ['AI model for weather forecasts', 'AI model restores ancient text', 'How to build an app', 'How to build a tool'];
    const separate = titles.map((title, i) => item({ id: String(i), title, url: 'https://same.test' }));
    expect(clusterTopics(separate, now)).toHaveLength(4);
    expect(clusterTopics([], now)).toEqual([]);
  });
});

describe('near-duplicate headlines', () => {
  it('folds four mainland rewrites into the clean original headline without changing any source copy', () => {
    const clean = item({ id: 'ith', source: 'ithome', region: 'cn', points: 0, comments: 0,
      title: '星河数据库发布增量备份工具，支持跨区域自动校验', url: 'https://www.ithome.com/story/1' });
    const posts = [clean,
      item({ id: 'zhi', source: 'zhihu', region: 'cn', comments: 500,
        title: '如何看待【实测】星河数据库发布增量备份工具，支持跨区域自动校验？', url: 'https://www.zhihu.com/question/1' }),
      item({ id: 'bai', source: 'baidu', region: 'cn',
        title: '[快讯] 星河数据库增量备份工具发布，支持跨区域自动校验', url: 'https://www.baidu.com/s?wd=backup' }),
      item({ id: 'dou', source: 'douyin', region: 'cn',
        title: '最新：星河数据库发布增量备份工具 适配跨区域自动校验！', url: 'https://www.douyin.com/search/backup' }),
    ];
    const inputTitles = posts.map(post => post.title);
    const topics = clusterTopics(posts, now);
    expect(topics).toHaveLength(1);
    const [topic] = topics;
    expect(topic.primaryItem).toBe(clean);
    expect(topic.title).toBe(clean.title);
    expect(new Set(topic.sourceIds)).toEqual(new Set(['ithome', 'zhihu', 'baidu', 'douyin']));
    expect(topic.relatedItems).toEqual(expect.arrayContaining(posts.slice(1)));
    expect(topic.resonance).toBeUndefined();
    expect(posts.map(post => post.title)).toEqual(inputTitles);
    expect(clusterTopics([...posts].reverse(), now)).toEqual(topics);
  });

  it('uses the more complete unwrapped headline for an English release even when the wrapped post is hotter', () => {
    const shortHeadline = 'WaveForge releases incremental backups for large PostgreSQL clusters';
    const hn = item({ id: 'hn', title: `Launch HN: ${shortHeadline}!`, points: 1100 });
    const ars = item({ id: 'ars', source: 'arstechnica', points: 0, comments: 0,
      title: `${shortHeadline}, with restore verification`, url: 'https://arstechnica.com/waveforge/' });
    const tc = item({ id: 'tc', source: 'techcrunch', title: shortHeadline, url: 'https://techcrunch.com/waveforge/' });
    const topics = clusterTopics([hn, ars, tc], now);
    expect(topics).toHaveLength(1);
    expect(topics[0]).toMatchObject({ title: ars.title, primaryItem: ars });
    expect(topics[0].relatedItems).toEqual(expect.arrayContaining([hn, tc]));
  });

  it('keeps platform count distinct when a near-identical same-source post is added', () => {
    const headline = 'AtlasFS adds verified incremental backups for PostgreSQL archive snapshots';
    const lead = item({ id: 'lead', title: headline });
    const duplicate = item({ id: 'dup', url: 'https://example.org/dup', title: 'Show HN: ' + headline.replace('verified ', '') });
    const peer = item({ id: 'peer', source: 'arstechnica', url: 'https://example.net/peer', title: headline + '!' });
    const topics = clusterTopics([lead, duplicate, peer], now);
    expect(topics).toHaveLength(1);
    expect(topics[0].sourceIds).toHaveLength(2);
    expect(topics[0].relatedItems).toHaveLength(2);
  });

  it.each([
    ['OpenAI 为 GPT-4 API 缓存发布新的配额管理工具', 'OpenAI 为 GPT-5 API 缓存发布新的配额管理工具'],
    ['如何看待iPhone16推送新版本，修复相机夜景曝光错误？', '【快讯】iPhone 17 推送新版本，修复相机夜景曝光错误'],
    ['Claude 3.5 adjusts cache pricing and supports MCP', 'Claude 4 adjusts cache pricing and supports MCP'],
    ['Apple M4 laptop firmware update fixes a sleep regression', 'Apple M5 laptop firmware update fixes a sleep regression'],
    ['【最新】量子芯片', '光子芯片'],
    ['【快讯】最新进展', '如何看待最新进展？'],
    ['星河数据库发布增量备份工具，支持跨区域自动校验', '星河数据库发布集群诊断工具，支持跨区域自动索引'],
    ['Apple 在美国上调年度订阅价格并更新账单说明', 'Apple 在美国下调年度订阅价格并更新账单说明'],
  ])('keeps distinct headlines in separate clusters: %s', (title, otherTitle) => {
    const a = item({ id: 'one', title });
    const b = item({ id: 'two', title: otherTitle, source: 'zhihu', region: 'cn', url: 'https://www.zhihu.com/question/2' });
    expect(clusterTopics([a, b], now)).toHaveLength(2);
  });

  it('does not bridge contradictory versions via a model-free repost of the same URL', () => {
    const url = 'https://example.org/cache-rollout';
    const older = item({ id: 'four', title: 'GPT-4 adds faster batch processing for enterprise search', url, points: 600 });
    const repost = item({ id: 'repost', source: 'reddit', title: 'Enterprise search batch processing rollout', url });
    const newer = item({ id: 'five', source: 'techcrunch', title: 'GPT-5 adds faster batch processing for enterprise search', url });
    const topics = clusterTopics([older, repost, newer], now);
    expect(topics).toHaveLength(2);
    expect(topics.find(topic => topic.primaryItem === older)?.relatedItems).toEqual([repost]);
    expect(topics.find(topic => topic.primaryItem === newer)?.relatedItems).toEqual([]);
    expect(clusterTopics([newer, repost, older], now)).toEqual(topics);
  });

  it('recognizes bare software versions even when posts link to the same release page', () => {
    const url = 'https://example.org/releases/postgresql';
    const older = item({ id: '17-3', title: 'Postgres 17.3 improves incremental backup checks', url });
    const newer = item({ id: '17-4', title: 'PostgreSQL 17.4 improves incremental backup checks', url });
    expect(clusterTopics([older, newer], now)).toHaveLength(2);
  });
});

describe('excerpts of clustered topics', () => {
  const title = 'AtlasFS adds incremental backups with restore verification';
  const primary = item({ title, description: 'Read more', points: 1200 });
  const thin = item({ id: 'lob', source: 'lobsters', title, description: title,
    url: 'https://lobste.rs/s/atlas-fs/', comments: 200 });
  const real = item({ id: 'ars', source: 'arstechnica', title,
    description: 'Each backup now includes an integrity manifest checked on restore.',
    url: 'https://arstechnica.com/atlas-fs/', points: 0, comments: 0 });

  it('uses the first substantive related excerpt and leaves the primary post intact', () => {
    const [topic] = clusterTopics([real, thin, primary], now);
    expect(topic.primaryItem).toBe(primary);
    expect(topic.relatedItems).toEqual([thin, real]);
    expect(topicExcerpt(topic)).toEqual({ kind: 'source', source: 'arstechnica', text: real.description });
    expect(topicTranslationItem(topic)).toEqual({ id: primary.id, title, summary: real.description });
    expect(sourceTranslationItem(primary)).toEqual({ id: primary.id, title });
  });

  it('falls back to a highlight if source filtering removes the borrowed excerpt', () => {
    const [topic] = clusterTopics([real, thin, primary], now);
    const [visible] = projectTopics([topic], ['hackernews'], now);
    expect(topicExcerpt(visible)).toMatchObject({ kind: 'highlight' });
    expect(topicTranslationItem(visible)).toEqual({ id: primary.id, title });
    expect(topicExcerpt(topic)).toMatchObject({ kind: 'source', source: 'arstechnica' });
  });

  it('keeps one substantive excerpt near the display cap without dropping original posts', () => {
    const copies = Array.from({ length: 5 }, (_, i) => item({ id: 'copy-' + i, title,
      url: 'https://example.org/repost/' + i, points: 60 - i, comments: 0 }));
    const useful = item({ id: 'useful', title, url: 'https://example.org/real/',
      description: real.description, points: 0, comments: 0 });
    const posts = [primary, thin, ...copies, useful];
    const topics = clusterTopics(posts, now);
    const lead = topics.find(topic => topic.primaryItem === primary)!;
    expect(lead.relatedItems).toHaveLength(5);
    expect(lead.sourceIds).toEqual(['hackernews', 'lobsters']);
    expect(topicExcerpt(lead)).toMatchObject({ text: useful.description, kind: 'source' });
    expect(topics.flatMap(topic => [topic.primaryItem, ...topic.relatedItems]).map(post => post.id).sort())
      .toEqual(posts.map(post => post.id).sort());
  });
});

describe('velocity', () => {
  it('increases with engagement, freshness and distinct-source resonance', () => {
    const base = item({ points: 10, comments: 2 });
    const velocity = (items: SourceItem[]) => calculateVelocity(items, now).velocityScore;
    expect(velocity([{ ...base, comments: 25 }])).toBeGreaterThan(velocity([base]));
    expect(velocity([{ ...base, publishedAt: hoursAgo(30) }])).toBeLessThan(velocity([base]));
    const same = { ...base, id: 'hn-2' };
    expect(velocity([base, same])).toBe(velocity([base]));
    expect(velocity([base, { ...same, source: 'reddit' }])).toBeGreaterThan(velocity([base]));
  });

  it('bounds metrics and models nine time-aligned samples ending at the current score', () => {
    const hot = calculateVelocity([item({ publishedAt: hoursAgo(1), points: 9000, comments: 900 })], now);
    expect(hot.velocityScore).toBe(100);
    expect(hot.trendStatus).toBe('surging');
    expect(hot.heatIndex).toBeGreaterThan(50);
    expect(hot.heatIndex).toBeLessThanOrEqual(100);
    expect(hot.sparkline).toEqual([...Array(8).fill(0), hot.velocityScore]);
    expect(calculateVelocity([item({ points: 4, comments: 0 })], now).trendStatus).toBe('rising');
  });

  it('calibrates replies and reactions to the scale of their platform', () => {
    const score = (overrides: Partial<SourceItem>) => calculateVelocity([
      item({ publishedAt: hoursAgo(9), points: 0, comments: 88, ...overrides }),
    ], now).velocityScore;
    expect(score({ source: 'v2ex' })).toBeGreaterThanOrEqual(50);
    expect(score({ source: 'v2ex' })).toBeGreaterThan(score({ source: 'hackernews' }));
    expect(score({ source: 'v2ex', comments: 2 })).toBeLessThan(50);
    expect(score({ source: 'hackernews', points: 400, comments: 275 })).toBeGreaterThan(75);
    expect(score({ source: 'devto', points: 40, comments: 6 })).toBeGreaterThan(
      score({ source: 'reddit', points: 40, comments: 6 }),
    );
  });

  it.each([[6, 'surging'], [12, 'rising'], [14, 'steady'], [24, 'cooling']] as const)(
    'models the current phase of a busy %i-hour discussion as %s', (age, status) => {
      const result = calculateVelocity([item({ publishedAt: hoursAgo(age), points: 500 })], now);
      expect(result.trendStatus).toBe(status);
      const lastChange = result.sparkline[8] - result.sparkline[7];
      if (status === 'surging' || status === 'rising') expect(lastChange).toBeGreaterThan(0);
      if (status === 'cooling') expect(lastChange).toBeLessThan(0);
    },
  );

  it('keeps undated and unscored feeds out of momentum alerts', () => {
    for (const publishedAt of [null, 'invalid', hoursAgo(-12)]) {
      const unknown = calculateVelocity([item({ publishedAt, points: 900, comments: 500 })], now);
      expect(unknown.trendStatus).toBe('steady');
      expect(new Set(unknown.sparkline).size).toBe(1);
      expect(unknown.velocityScore).toBeGreaterThan(0);
      expect(unknown.velocityScore).toBeLessThan(10);
    }
    const rss = calculateVelocity([item({ source: 'sspai', points: NaN, comments: -5 })], now);
    expect(rss.trendStatus).toBe('steady');
    expect(rss.velocityScore).toBeLessThan(10);
    expect(calculateVelocity([], now).heatIndex).toBe(0);
  });
});

describe('velocity of feeds without interaction counts', () => {
  function metrics(age: number, feedRank?: number, overrides: Partial<SourceItem> = {}) {
    return calculateVelocity([item({
      source: 'sspai', points: 0, comments: 0, publishedAt: hoursAgo(age), feedRank, ...overrides,
    })], now);
  }

  it.each(['sspai', 'producthunt'] as const)('calibrates first-day editorial placement and decays older %s stories', source => {
    const fresh = metrics(0, 1, { source });
    const halfDay = metrics(12, 1, { source });
    const day = metrics(24, 1, { source });
    const old = metrics(72, 1, { source });
    expect(fresh.velocityScore).toBeLessThanOrEqual(62);
    expect(fresh.velocityScore).toBeGreaterThan(halfDay.velocityScore);
    expect(halfDay.velocityScore).toBeGreaterThan(day.velocityScore);
    expect(day.velocityScore).toBeGreaterThanOrEqual(28);
    expect(day.velocityScore).toBeGreaterThan(old.velocityScore);
    expect(day.heatIndex).toBeGreaterThan(old.heatIndex);

    const fifth = metrics(24, 5, { source });
    expect(fifth.velocityScore).toBeGreaterThanOrEqual(28);
    expect(day.velocityScore).toBeGreaterThan(fifth.velocityScore);
    expect(day.heatIndex).toBeGreaterThan(fifth.heatIndex);
    expect(fresh.sparkline.slice(0, -1)).toEqual(Array(8).fill(0));
    expect(halfDay.sparkline.at(-1)).toBe(halfDay.velocityScore);
  });

  it('uses freshness alone when an older snapshot has no usable feed rank', () => {
    const unranked = metrics(3);
    expect(unranked.velocityScore).toBeGreaterThan(4);
    expect(unranked.velocityScore).toBeLessThan(metrics(3, 1).velocityScore);
    expect(unranked.velocityScore).toBeGreaterThan(metrics(48).velocityScore);
    for (const invalid of [0, -1, 1.5, NaN, Infinity]) {
      expect(metrics(3, invalid)).toEqual(unranked);
    }
  });

  it('weights IT Home news by placement and a shorter freshness window than a slower editorial feed', () => {
    const lead = metrics(0, 1, { source: 'ithome' });
    const day = metrics(24, 1, { source: 'ithome' });
    const last = metrics(24, 25, { source: 'ithome' });
    expect(lead.velocityScore).toBeGreaterThanOrEqual(50);
    expect(lead.velocityScore).toBeLessThan(70);
    expect(lead.trendStatus).toBe('steady');
    expect(day.velocityScore).toBeGreaterThan(last.velocityScore);
    expect(day.velocityScore).toBeLessThan(metrics(24, 1, { source: 'sspai' }).velocityScore);
    expect(last.heatIndex).toBeLessThan(day.heatIndex);
    expect(lead.sparkline.slice(0, -1)).toEqual(Array(8).fill(0));
    expect(metrics(0, 1, { source: 'ithome', publishedAt: null }).velocityScore).toBeLessThan(10);
  });

  it('does not promote undated, malformed or future-dated RSS entries based on feed position', () => {
    for (const publishedAt of [null, 'invalid', hoursAgo(-1)]) {
      const result = metrics(0, 1, { publishedAt });
      expect(result.velocityScore).toBeLessThan(10);
      expect(result.trendStatus).toBe('steady');
      expect(new Set(result.sparkline).size).toBe(1);
    }
  });

  it('uses observed engagement for measured feeds and keeps quiet interactive sources quiet', () => {
    for (const source of ['sspai', 'producthunt'] as const) {
      for (const counts of [{ points: 1, comments: 0 }, { points: 0, comments: 1 }]) {
        expect(metrics(6, 1, { source, ...counts })).toEqual(metrics(6, 20, { source, ...counts }));
        expect(metrics(6, 1, { source, ...counts }).velocityScore).toBeLessThan(metrics(6, 1, { source }).velocityScore);
      }
    }
    for (const source of ['hackernews', 'v2ex', 'devto', 'reddit'] as const) {
      expect(metrics(2, 1, { source }).velocityScore).toBeLessThan(10);
    }
    const topRss = metrics(0, 1).velocityScore;
    expect(metrics(8, undefined, { source: 'hackernews', points: 500, comments: 200 }).velocityScore).toBeGreaterThan(topRss);
    expect(metrics(8, undefined, { source: 'v2ex', comments: 88 }).velocityScore).toBeGreaterThan(topRss);
  });
});

describe('bilingual gap classification', () => {
  it.each([
    ['How to index PostgreSQL tables?', 'tutorial', 'PostgreSQL tables'], ['怎么用 Obsidian 整理读书笔记？', 'tutorial', '读书笔记'],
    ['A self-hosted alternative to Notion', 'alternative', 'Notion'], ['两款笔记软件对比', 'alternative', '笔记软件'],
    ['I am frustrated with slow search in Notion', 'pain_point', 'slow search in Notion'], ['这次部署踩坑了', 'pain_point', '部署'],
    ['ELI5: why do eclipses occur?', 'deep_dive', 'eclipses'], ['向量数据库的索引原理', 'deep_dive', '向量数据库的索引'],
  ])('classifies %s as %s with a grounded Chinese pitch', (title, expected, subject) => {
    const evaluation = classifyGap([item({ title })]);
    expect(evaluation.gapType).toBe(expected);
    expect(evaluation.gapScore).toBeGreaterThanOrEqual(HIGH_GAP_SCORE);
    expect(evaluation.gapReason).toContain(subject);
    expect(evaluation.gapReason).toMatch(/实测|教程|记录|复盘|原理拆解|方案/);
  });

  it('derives distinct editorial proposals from comparison subjects, use case, and pricing evidence', () => {
    const pitch = (title: string) => classifyGap([item({ title })]).gapReason;
    expect(pitch('Obsidian vs Notion for offline notes')).toContain('《用在「offline notes」时，Obsidian 和 Notion 怎么选？》');
    expect(pitch('飞书和钉钉的对比')).toContain('《飞书和钉钉怎么选？》');
    expect(pitch('Notion is too expensive')).toContain('按实际用量拆算费用');
    expect(pitch('Notion sync keeps crashing')).toContain('复现触发条件');
  });

  it('prefers a headline signal, discounts body-only evidence, and recognizes corroboration', () => {
    const first = item({ title: 'Obsidian vs Notion', description: 'A workflow guide with screenshots' });
    const second = item({ id: 'v9', source: 'v2ex', title: 'Obsidian 和 Notion 对比' });
    const single = classifyGap([first]);
    expect(single.gapType).toBe('alternative');
    expect(classifyGap([first, second]).gapScore).toBeGreaterThan(single.gapScore);
    expect(classifyGap([item({ title: 'Obsidian 1.0', description: 'A workflow guide' })]).gapScore).toBeLessThan(HIGH_GAP_SCORE);
    expect(classifyGap([item({ title: 'The latest telescope images' })])).toEqual({ gapType: null, gapScore: 0, gapReason: '' });
  });
});
