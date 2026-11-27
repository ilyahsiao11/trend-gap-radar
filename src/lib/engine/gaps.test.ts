import { describe, expect, it } from 'vitest';
import type { SourceItem } from '../types';
import { classifyGap } from './gaps';

function post(title: string, overrides: Partial<SourceItem> = {}): SourceItem {
  return {
    id: 'v2ex-1', source: 'v2ex', region: 'cn', title,
    description: '', url: 'https://www.v2ex.com/t/1', publishedAt: null,
    points: 0, comments: 0, tags: [], ...overrides,
  };
}

describe('comparison intent', () => {
  it('keeps an adverbial camera question neutral even with incidental choices in its excerpt', () => {
    const camera = post('2-3k 可以买到比较可以的相机吗', {
      description: '怎么说呢，还是倾向相机那种造型。这个价位，选哪个比较好，还是说直接搜购买多的就可以？',
      comments: 88,
    });
    expect(classifyGap([camera])).toEqual({ gapType: null, gapScore: 0, gapReason: '' });
  });

  it.each([
    '拍出来比较好', '比较轻的相机', '预算比较便宜', '比较容易上手的两款相机',
    '我还是喜欢手机拍照', '今天还是晴天', '还是觉得这个可以', '你的 iPad 还是坏了吗', 'Learn VS Code shortcuts',
    'Codex is faster compared to last year',
  ])('recognizes the non-comparative use in %s', title => {
    expect(classifyGap([post(title)]).gapType).not.toBe('alternative');
  });

  it.each([
    '有没有自托管的 Notion 平替？', '考虑从 Slack 换到飞书',
    '苹果和三星做个比较', '请帮我比较一下苹果与三星', '比较 Redis 和 Memcached',
    '相机和手机选哪个比较好？', '苹果还是安卓？', 'Docker vs Podman',
    'Which alternative to Gmail?', 'Compare SQLite and Postgres',
    'Should I switch from Gmail?',
  ])('recognizes an explicit comparison or migration in %s', title => {
    expect(classifyGap([post(title)]).gapType).toBe('alternative');
  });
});

describe('pain signals', () => {
  it.each([
    'Hard Drive pricing has gotten bad', 'Our hosting costs doubled', 'Storage pricing is unreasonable',
    'The update is worse', 'This editor sucks', 'A bloated client', 'Build failed again',
    'I struggle with onboarding', 'Annoying notifications', 'The new client is broken',
    '套餐太贵了', '云服务又涨价了', '这次升级太劝退', '服务又崩了', '部署踩坑了', '对同步体验很失望',
  ])('recovers the reported difficulty in %s', title => {
    expect(classifyGap([post(title)]).gapType).toBe('pain_point');
  });

  it.each(['Announcing our pricing plans', 'Understanding HDD pricing', 'For better or worse'])(
    'leaves neutral price or idiomatic language alone in %s', title => {
      expect(classifyGap([post(title)]).gapType).not.toBe('pain_point');
    },
  );
});

describe('gap reasons and calibration', () => {
  it.each([
    ['有没有自托管的 Notion 平替？', '想替换 Notion，哪些工具可以自托管？'],
    ['Notion 有什么自托管的平替吗？', '想替换 Notion，哪些工具可以自托管？'],
    ['相机和手机选哪个比较好？', '相机和手机怎么选？'],
    ['应该选相机还是手机比较好？', '相机和手机怎么选？'],
    ['我想知道 macOS 还是 Windows 更适合开发？', '开发场景下，macOS 和 Windows 怎么选？'],
  ])('extracts the entities and the use case from %s', (title, headline) => {
    const assessment = classifyGap([post(title)]);
    expect(assessment.gapType).toBe('alternative');
    expect(assessment.gapReason).toContain(`《${headline}》`);
  });

  it('keeps an ambiguous option phrase in a statement instead of nesting questions', () => {
    const { gapType, gapReason } = classifyGap([post('做开发用 Mac 还是 Windows 更适合？')]);
    expect(gapType).toBe('alternative');
    expect(gapReason).toContain('选型实测');
    expect(gapReason).not.toMatch(/《|[?？]/u);
  });

  it('turns a Chinese binary question into an editorial angle without the trailing question particle', () => {
    const { gapReason } = classifyGap([post('请问，飞书还是钉钉呢？')]);
    expect(gapReason).toContain('飞书和钉钉怎么选？');
    expect(gapReason).not.toMatch(/请问|呢|时该看哪些指标/);
  });

  it('grounds the suggested experiment in the actual price complaint or replacement', () => {
    const price = classifyGap([post('Hard Drive pricing has gotten bad')]).gapReason;
    expect(price).toContain('Hard Drive');
    expect(price).toContain('每 TB 成本');
    const migration = classifyGap([post('Chorus alternatives for real-time sales coaching')]).gapReason;
    expect(migration).toContain('Chorus 有哪些替代方案');
  });

  it('separates light evidence, engagement and corroborated high demand', () => {
    const title = 'How to index tables in PostgreSQL?';
    const score = (items: SourceItem[]) => classifyGap(items).gapScore;
    const quiet = post('PostgreSQL workflows');
    const vocal = post(title, { points: 25, comments: 25 });
    const detailed = post(title, { points: 25, comments: 25, description: 'A step-by-step tutorial.' });
    const shared = post('索引教程：如何给 PostgreSQL 建索引？', { source: 'hackernews', comments: 900, points: 500 });
    expect(score([quiet])).toBe(55);
    expect(score([post(title)])).toBeGreaterThan(score([quiet]));
    expect(score([vocal])).toBeGreaterThan(score([post(title)]) + 10);
    expect(score([detailed])).toBeGreaterThan(score([vocal]));
    expect(score([shared, detailed])).toBe(92);
    expect(score([post('新版本发布', { points: 1500, comments: 990 })])).toBe(0);
  });

  it('distinguishes a how-to request from a request for a mechanism', () => {
    expect(classifyGap([post('How do you get different AI tools to work together?')]).gapType).toBe('tutorial');
    expect(classifyGap([post('How do eclipses work?')]).gapType).toBe('deep_dive');
  });
});
