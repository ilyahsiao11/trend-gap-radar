import { describe, expect, it } from 'vitest';
import { sources } from '../../config/sources';
import { projectTopics } from '../client/filters';
import type { SourceId, SourceItem } from '../types';
import { classifyGap } from './gaps';
import { extractKeywords } from './keywords';
import { resonanceSignals } from './resonance';
import { clusterTopics } from './topics';

const now = Date.UTC(2026, 10, 27, 12);

function post(source: SourceId, id: string, title: string, overrides: Partial<SourceItem> = {}): SourceItem {
  return {
    id, source, region: sources[source].region,
    title, url: 'https://' + source + '.test/' + id, description: '', tags: [],
    publishedAt: new Date(now - 2 * 3_600_000).toISOString(), points: 0, comments: 0, ...overrides,
  };
}

describe('mainland and international news entities', () => {
  it.each([
    ['tesla', 'Tesla', '特斯拉'], ['google', 'GOOGLE', '谷歌'], ['microsoft', 'Microsoft', '微软'],
    ['amazon', 'Amazon', '亚马逊'], ['intel', 'Intel', '英特尔'], ['qualcomm', 'Qualcomm', '高通'],
    ['tsmc', 'TSMC', '台积电'], ['sony', 'SONY', '索尼'], ['samsung', 'Samsung', '三星'],
    ['nintendo', 'Nintendo', '任天堂'], ['bytedance', 'ByteDance', '字节跳动'],
    ['bytedance', 'ByteDance', '字节旗下的豆包'], ['tencent', 'Tencent', '腾讯'],
    ['alibaba', 'Alibaba', '阿里巴巴'], ['alibaba', 'Alibaba', '阿里财报'],
    ['byd', 'BYD', '比亚迪'], ['catl', 'CATL', '宁德时代'],
    ['musk', 'Musk at SpaceX', '马斯克'], ['jensen', 'Jensen on Blackwell', '黄仁勋'],
    ['altman', 'Sam Altman', 'OpenAI 的奥特曼'], ['league-of-legends', 'LoL Worlds', '英雄联盟'],
    ['league-of-legends', 'League of Legends', '英雄联盟'], ['evergrande-auto', 'Evergrande NEV', '恒大汽车'],
  ])('recognizes %s in %s and %s throughout extraction and clustering', (id, english, chinese) => {
    for (const title of [english, chinese]) {
      expect(extractKeywords(title)).toContain(id);
      expect(resonanceSignals(post('zhihu', '1', title)).newsAnchors.has(id)).toBe(true);
    }
  });

  it.each([
    ['Tesla recalls Model Y after a brake inspection', '特斯拉在当地启动 Model Y 召回计划', '特斯拉'],
    ['TSMC opens mass production of 2nm chips', '台积电：2 纳米制程实现量产', '台积电'],
    ['Nintendo Switch 2 pricing in Japan', '任天堂 Switch 2 国内售价调整', '任天堂'],
    ['CATL begins solid-state battery mass production', '宁德时代透露固态电池量产进展', '宁德时代'],
    ['Sony cuts PlayStation 5 prices', '索尼宣布 PS5 降价', '索尼'],
    ['ByteDance discloses Doubao inference costs', '字节发布豆包推理成本报告', '字节跳动'],
    ['T1 wins LoL Worlds title', '英雄联盟全球总决赛夺冠之路', '英雄联盟'],
    ['Evergrande Auto faces delisting in Hong Kong', '恒大汽车上市地位被取消', '恒大汽车'],
    ['恒大汽车上市地位被取消', '恒大汽车：香港联交所上市委员会决定取消公司的上市地位，最快 12 月 14 日摘牌', '恒大汽车'],
  ])('matches the same issue in %s and %s', (left, right, label) => {
    const source = /\p{Script=Han}/u.test(left) ? 'baidu' : 'hackernews';
    const topics = clusterTopics([post(source, 'a', left), post('ithome', 'b', right)], now);
    expect(topics).toHaveLength(1);
    expect(topics[0].sourceIds).toHaveLength(2);
    expect(topics[0].resonance?.entity).toBe(label);
  });

  it.each([
    ['league-of-legends', 'lol what a patch'], ['bytedance', '一个字节等于几位？'],
    ['alibaba', '阿里地区的高原湖泊'], ['jensen', 'Proof of Jensen’s inequality'],
    ['altman', '奥特曼打怪兽'], ['samsung', '三星堆考古展'],
    ['qualcomm', '高通量检测仪'], ['amazon', '亚马逊雨林发现新物种'],
    ['tesla', 'Building a Tesla coil'], ['intel', 'An intel agency reviews the evidence'],
  ])('disambiguates %s in %s', (id, title) => {
    expect(resonanceSignals(post('bilibili', 'a', title)).anchors.has(id)).toBe(false);
  });

  it.each([
    ['Google discusses AI cloud plans', '谷歌拟推出 AI 手机'],
    ['Apple studies AI for fitness sensors', '苹果发布 AI 照片修复工具'],
    ['Amazon gift card prices surge', '亚马逊 EKS 服务价格调整'],
    ['恒大汽车股价大跌', '恒大汽车被取消上市地位'],
    ['恒大汽车在港摘牌一宗工业用地', 'Evergrande Auto faces delisting from the stock exchange'],
    ['谷歌与恒大汽车同登热榜：后者面临退市', 'Google faces delisting'],
    ['Google AI pricing guide', 'Google AI pricing announced'],
    ['Tesla recalls Model 3 over brakes', 'Tesla recalls Model Y over brakes'],
    ['Google launches Pixel 9 Pro', '谷歌发布 Pixel 9 标准版'],
    ['Sony releases PlayStation 5 Pro', '索尼宣布首发 PS5 手柄'],
    ['Google vendor launches Pixel 9 cases', '谷歌发布 Pixel 9 手机'],
    ['Google cuts Pixel 9 cases prices', '谷歌下调 Pixel 9 手机售价'],
    ['ByteDance releases Doubao image API', '字节发布豆包语音模型'],
    ['英雄联盟全球总决赛门票即将发售', 'League of Legends Worlds releases documentary'],
    ['Two bytes per 字节 coding exercise', '字节发布豆包语音模型'],
  ])('keeps different events and products separate in %s and %s', (left, right) => {
    const topics = clusterTopics([post('hackernews', 'a', left), post('zhihu', 'b', right)], now);
    expect(topics).toHaveLength(2);
    expect(topics.every(topic => !topic.resonance && topic.sourceIds.length === 1)).toBe(true);
  });
});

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
    ['Ask HN: Has anyone noticed Gemini Neon being overly enthusiastic?', '我感觉免费的 Gemini 蛮好用的么，为什么大家还要买收费版'],
    ['How I built a native Mac app with Claude Code: spec, spikes, budget', 'Claude Code 实验性 Code Mode 实测：号称最高省 77%，我跑了六轮真实账单省了 13%'],
    ['Ask HN: What do you use Codex for?', 'A medieval Codex manuscript goes on display'],
    ['OpenAI announces a research grant', 'ChatGPT can translate receipts'],
    ['Why self-host a password vault?', 'NAS 硬盘如何降噪'],
    ['Browsing in a sandbox', 'Browser extensions for students'],
  ])('keeps unrelated cross-platform stories separate for "%s"', (left, right) => {
    expect(clusterTopics([post('hackernews', 'a', left), post('v2ex', 'b', right)], now)).toHaveLength(2);
  });

  it.each([
    ['Yalqen Browser', 'An open-source Arc alternative built for developers'],
    ['Slopie', 'A free 3D map of every ski resort, in your browser'],
  ])('does not group %s and a game that runs in the browser', (title, description) => {
    const listing = post('producthunt', 'listing', title, { description });
    const game = post('devto', 'racing', 'I built a 3D Formula-style racing game in the browser (with online multiplayer) and the bugs nearly broke me');
    expect(clusterTopics([listing, game], now)).toHaveLength(2);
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
