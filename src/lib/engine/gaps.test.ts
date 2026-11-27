import { describe, expect, it } from 'vitest';
import type { SourceItem } from '../types';
import { classifyGap, HIGH_GAP_SCORE } from './gaps';
import { summarizeTopic } from './summary';
import { contentOutline } from '../client/outline';

function post(title: string, overrides: Partial<SourceItem> = {}): SourceItem {
  return {
    id: 'v2ex-1', source: 'v2ex', region: 'cn', title,
    description: '', url: 'https://www.v2ex.com/t/1', publishedAt: null,
    points: 0, comments: 0, tags: [], ...overrides,
  };
}

describe('Chinese discussion headlines', () => {
  const headline = '如何评价懂车帝最新回应“尊界 V800 刹车踏板支架断裂”事件：公司内部仍在等待相关结果？';
  const zhihu = (title: string, description = '') => classifyGap([post(title, { source: 'zhihu', comments: 134, description })]);

  it('treats the V800 question as a reported incident and proposes checking the evidence', () => {
    const result = zhihu(headline, '这次测试备受关注。');
    expect(result.gapType).toBe('pain_point');
    expect(result.gapScore).toBeGreaterThanOrEqual(HIGH_GAP_SCORE);
    expect(result.gapReason).toContain('「尊界 V800 刹车踏板支架断裂」');
    expect(result.gapReason).toMatch(/公开回应.*证据/u);
    expect(result.gapReason).not.toMatch(/上手|教程|如何评价|复现故障/u);
  });

  it.each(['如何评价', '如何看待', '怎么评价', '怎么看待', '怎样评价', '怎样看待', '怎么理解', '如何理解'])(
    'interprets %s as an editorial question even with tutorial vocabulary in the excerpt', phrase => {
      const result = zhihu(`${phrase}纯电 718 的电池布局？`, '入门教程里展示了如何读取电池的运行数据。');
      expect(result.gapType).toBe('deep_dive');
      expect(result.gapReason).toContain('「纯电 718 的电池布局」');
      expect(result.gapReason).not.toMatch(/教程|上手/u);
    });

  it.each(['刹车踏板断裂', '新品发布翻车', '消费者集体维权', '订单量暴跌', '支付系统又崩了', '新版客户端难用', '消费者被坑'])(
    'recognizes the complaint in %s', issue => expect(zhihu(`如何看待${issue}？`).gapType).toBe('pain_point'));

  it('uses the preceding news when a follow-up refers back to it', () => {
    const result = zhihu('研究院发布宜居城市榜单，怎样看待这份榜单？你心中的宜居城市是哪些？');
    expect(result.gapType).toBe('deep_dive');
    expect(result.gapReason).toContain('「研究院发布宜居城市榜单」');
  });

  it('keeps the subject introduced by a pronoun when there is no preceding news clause', () => {
    expect(zhihu('你如何评价这款新芯片？').gapReason).toContain('「这款新芯片」');
  });

  it('preserves geology, procedural requests and incidental mentions of discussion prompts', () => {
    expect(zhihu('如何理解月球陨石坑的形成原理？').gapType).toBe('deep_dive');
    expect(zhihu('如何理解岩石断裂力学？').gapType).toBe('deep_dive');
    expect(zhihu('如何看待珠峰上的天坑？').gapType).toBe('deep_dive');
    expect(zhihu('如何理解翻车鱼的生活习性？').gapType).toBe('deep_dive');
    expect(zhihu('女生如何练背以及肩膀？').gapType).toBe('tutorial');
    expect(zhihu('如何解读编译器报错？').gapType).toBe('tutorial');
    expect(zhihu('如何在首页屏蔽「如何评价」类标题？').gapType).toBe('tutorial');
    expect(zhihu('每周读者来信', '大家在讨论如何评价这款产品。').gapType).toBeNull();
  });
});

describe('SSPAI editorial headlines', () => {
  function review(title: string, description = '') {
    return classifyGap([post(title, { source: 'sspai', description })]);
  }

  it('keeps the Agora recommendation with negated disappointment neutral', () => {
    const result = review('App+1｜Agora：开源、易用、好用，给 Android 用户的 LLM 聊天工具',
      '如果你在通过 API 调用你喜欢的大模型，希望它们能像 Kimi 等商业 AI 客户端那样用着顺手，那 Agora 就是为你而来的。相信我，Agora 不会让你失望。查看全文');
    expect(result).toEqual({ gapType: null, gapScore: 0, gapReason: '' });
  });

  it('identifies the illustrated paper workflow as a high-scoring tutorial', () => {
    const result = review('论文作图不求人，用 ChatGPT 和 Keynote 免费搞定机理图',
      '在 AI 工具玲琅满目的今天，用各种方法「写」出一篇论文已经不算难事。但有一个环节依然很让人头疼——论文里的机理图。查看全文');
    expect(result.gapType).toBe('tutorial');
    expect(result.gapScore).toBeGreaterThanOrEqual(HIGH_GAP_SCORE);
    expect(result.gapReason).toContain('机理图');
  });

  it('suggests comparing replacements for Arc despite an incidental how-to in the Yab excerpt', () => {
    const result = review('App+1｜Yab：开源、AI 友好的双内核浏览器，给舍不得 Arc 的你',
      'Arc 花了很大力气重新设计「人该如何使用浏览器」，YAB 在继承这份交互遗产的同时，又顺手为 AI 打开了另一扇门。查看全文');
    expect(result.gapType).toBe('alternative');
    expect(result.gapScore).toBeGreaterThanOrEqual(HIGH_GAP_SCORE);
    expect(result.gapReason).toContain('Arc 有哪些替代方案');
  });

  it.each(['作图不求人', '免费搞定论文插图', '轻松搞定本地备份', '手把手配置图床', '保姆级安装步骤', '一文搞懂键盘映射'])(
    'recognizes the instructional headline %s', title => expect(review(title).gapType).toBe('tutorial'));

  it.each(['告别 Arc：我换了一个浏览器', '用开源工具取代飞书', '这款笔记应用是 Notion 的替代品',
    '给舍不得印象笔记的你：试试这款开源笔记应用', '告别印象笔记，迁移到思源'])(
    'recognizes the product switch in %s', title => expect(review(title).gapType).toBe('alternative'));

  it.each(['告别拖延，养成早睡习惯', '告别拖延：试试这款专注工具', '写给舍不得夏天的你', '无可取代的 Arc 回忆'])(
    'does not infer product selection from %s', title => expect(review(title).gapType).not.toBe('alternative'));

  it('distinguishes an incidental complaint in an endorsement from concrete failures or user requests', () => {
    const title = '值得买的笔记工具推荐';
    expect(review(title, '这款应用解决了我之前整理笔记的痛点。').gapType).toBeNull();
    expect(review(title, '更新后同步总是报错。').gapType).toBe('pain_point');
    expect(review('原本好用的客户端又崩了', '启动时仍会崩溃。').gapType).toBe('pain_point');
    expect(review('求推荐一款替我记录笔记的软件', '现在的客户端难用。').gapType).toBe('pain_point');
    expect(review('使用体验', '界面不会让你失望，但同步体验让我失望。').gapType).toBe('pain_point');
  });
});

describe('comparison intent', () => {
  it('keeps the real V2EX browser game out of comparison picks, including the repeated name in the excerpt', () => {
    const item = post('把《死神 vs 火影 2.6》搬进浏览器，支持在线联机，欢迎试玩', {
      description: '小时候在网页上玩的《死神 vs 火影》，现在想和朋友来一局，还能方便地打开吗？做了一个《死神 vs 火影 2.6》的重制版。',
      comments: 4,
    });
    expect(classifyGap([item])).toEqual({ gapType: null, gapReason: '', gapScore: 0 });
  });

  it.each([
    '新游戏〈植物 vs 僵尸〉开启内测', 'Porting <Robots versus Dinosaurs> to the browser',
    '上线＜猫 vs 狗＞', '“Robots vs Dinosaurs” is coming to consoles',
    'I remastered "Wizards vs Knights" today', "Playing 'Dragons vs Knights' this weekend",
    '体验「植物 vs 僵尸」新版', '观看『骑士 vs 龙』预告片', '正在连载‘英雄 vs 怪兽’',
    '《第一部《序章》vs 最终章》上线', '《“序章” vs “终章”》搬进浏览器',
  ])('does not infer a choice from the work named in %s', title => {
    expect(classifyGap([post(title)]).gapType).not.toBe('alternative');
  });

  it.each([
    '湖人 vs 勇士：季后赛加时险胜', 'LPL 春季总决赛：BLG vs TES', 'CBA 常规赛 上海 vs 广东',
    '世界杯：阿根廷 vs 法国', '皇马 vs 拜仁，欧冠焦点战', 'T1 vs WBG，哪支战队能晋级？',
    'T1 vs GEN 最终比分出炉', 'NBA Lakers vs. Celtics', 'Knicks versus Heat in overtime',
    '广东 vs 辽宁，双方进入加时', '阿根廷 vs 巴西：今晚赛场对决',
    '湖人 vs 勇士，今晚对决', 'BLG vs TES 对决前瞻', 'BLG vs TES，双方将展开一场对决',
  ])('keeps the sporting fixture %s out of product comparisons', title => {
    expect(classifyGap([post(title)]).gapType).not.toBe('alternative');
  });

  it('reads the event context in the headline when the excerpt only names the two opponents', () => {
    expect(classifyGap([post('世界杯赛程公布', { description: 'France vs Argentina tonight.' })]).gapType).toBeNull();
  });

  it.each([
    'Spring AI vs LangChain4j', 'Cursor vs Codex', 'Next.js vs Remix', 'A vs B 怎么选',
    '“Cursor” vs “Codex”', '<Vim> versus <Emacs>', 'VS Code vs. Cursor',
    "What's new in Redis vs Valkey for our team's deployment?",
    'Cursor vs Codex：两款编辑器的对决', 'Postgres vs Redis：添加时间戳的开销',
    'WebM vs MP4：增加时长后的文件大小',
  ])('preserves real tool comparisons in %s', title => {
    expect(classifyGap([post(title)]).gapType).toBe('alternative');
  });

  it('uses the outer comparison operator when one of the compared names contains vs', () => {
    const { gapType, gapReason } = classifyGap([post('《Robots vs Dinosaurs》 vs 《Dinosaurs 2》')]);
    expect(gapType).toBe('alternative');
    expect(gapReason).toContain('《Robots vs Dinosaurs》 和 《Dinosaurs 2》');
  });

  it('keeps independent, explicit selection evidence outside a match name', () => {
    expect(classifyGap([post('NBA 总决赛直播平台对比：延迟与资费')]).gapType).toBe('alternative');
    const game = classifyGap([post('有没有《死神 vs 火影》的平替？')]);
    expect(game.gapType).toBe('alternative');
    expect(game.gapReason).not.toContain('死神和火影');
  });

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

describe('product friction and community demand', () => {
  const headline = 'Ask HN: Is Claude Code nerfing AI and agent-harness projects?';
  const hn = (title: string) => post(title, { source: 'hackernews', region: 'overseas', points: 3, comments: 4 });

  it('recognizes the Claude Code report as high-scoring pain and proposes a test of the claim', () => {
    const result = classifyGap([hn(headline)]);
    expect(result.gapType).toBe('pain_point');
    expect(result.gapScore).toBeGreaterThanOrEqual(HIGH_GAP_SCORE);
    expect(result.gapReason).toContain('「Claude Code」');
    expect(result.gapReason).toMatch(/对照更新前后|复现/u);
    expect(result.gapReason).not.toMatch(/Ask HN|\?/u);
  });

  it('combines Ask HN, an actual question, and a matched need before awarding additional points', () => {
    const score = (item: SourceItem) => classifyGap([item]).gapScore;
    const plain = hn(headline.replace('Ask HN: ', ''));
    expect(score(hn(headline))).toBeGreaterThan(score(plain));
    expect(score(hn(headline.slice(0, -1)))).toBeGreaterThan(score(plain));
    expect(score({ ...hn(headline), source: 'v2ex' })).toBe(score(plain));
    expect(score(hn('Ask HN: Account lockout after signing in'))).toBe(score(hn('Account lockout after signing in')));
    for (const chat of ['What are you reading this weekend?', 'Why do you enjoy Fridays?']) {
      expect(classifyGap([hn('Ask HN: ' + chat)])).toEqual({ gapType: null, gapScore: 0, gapReason: '' });
    }
  });

  it.each([
    'The latest update nerfed export quality', 'Is the image quality degrading?',
    'Our subscription was downgraded without notice', 'A performance regression in the new release',
    'I keep hitting the rate limit', 'This client keeps throttling uploads',
    'Export is now behind a paywall', 'The app is restricting downloads', 'Account lockout after an update',
    '模型最近是不是降智了？', '导出功能被阉割', '更新后启动变慢', '本地网关又被限流了', '套餐又涨价了',
  ])('recognizes the reported product constraint in %s', title => {
    expect(classifyGap([post(title)]).gapType).toBe('pain_point');
  });

  it.each([
    'How to implement rate limiting with Redis', 'Announcing our API rate limits',
    'We doubled our rate limits', 'Linear regression with Python', 'A new regression testing suite',
    'Graceful degradation in distributed systems', 'Nerf blasters for our office party',
    'NeRF rendering in Blender', '用 Redis 实现限流的教程', '新版取消了限流', 'API rate limits explained',
  ])('keeps neutral, educational and unrelated uses out of the pain category in %s', title => {
    expect(classifyGap([post(title)]).gapType).not.toBe('pain_point');
  });
});

describe('primary evidence for pain-point pitches and outlines', () => {
  const refactor = post('让 Claude Code 重构了一个 1500 多行的函数，测试全过了，但我还是不太放心', {
    description: '6471 个测试全部通过，但重构后多执行了一次数据库查询。模拟服务成功、失败、超时、限流等情况，对比新旧代码的执行行为。',
  });
  const restriction = post('Ask HN: Is Claude Code throttling agent projects?', {
    source: 'hackernews', points: 400, comments: 100, description: 'My tasks are hitting a rate limit.',
  });

  it('uses the V2EX engineering question despite a stronger HN complaint and a simulated limit in the excerpt', () => {
    for (const isolated of [false, true]) {
      const topic = summarizeTopic('refactor', [refactor, restriction], 0, [], isolated);
      expect(topic.gapType).toBe('pain_point');
      expect(topic.gapReason).toMatch(/重构.*边界用例/u);
      expect(topic.gapReason).not.toMatch(/套餐|触发限制|能力变化/u);
      const outline = contentOutline(topic);
      expect(outline).toHaveLength(3);
      expect(outline[0]).toMatch(/主帖.*边界用例/u);
      expect(outline[1]).toMatch(/静态检查.*回归测试/u);
      expect(outline[2]).toContain('回滚');
    }
  });

  it('keeps a primary access-limit complaint when the related post discusses refactoring', () => {
    const topic = summarizeTopic('throttled', [restriction, refactor], 0, []);
    expect(topic.gapReason).toContain('使用限制');
    expect(contentOutline(topic).join(' ')).toContain('限制的阈值');
    expect(topic.gapReason).not.toContain('代码变更');
  });

  it('uses the original primary headline for an outline even if a saved cluster has a different display title', () => {
    const topic = summarizeTopic('refactor', [refactor, restriction], 0, [], true);
    const outline = contentOutline({ ...topic, title: restriction.title });
    expect(outline[0]).toMatch(/主帖.*边界用例/u);
    expect(outline[2]).toContain('回滚');
  });

  it('checks the primary excerpt before checking a related headline', () => {
    const primary = post('一次代码审查的记录', { description: '重构后测试通过，仍不放心。模拟服务成功、失败、超时、限流等情况。' });
    const topic = summarizeTopic('review', [primary, restriction], 0, []);
    expect(topic.gapReason).toContain('边界用例');
    expect(contentOutline(topic)[1]).toContain('静态检查');
  });

  it('uses related evidence only when the primary has no specific angle, keeping isolated events independent', () => {
    const generic = post('This editor is frustrating');
    const fallback = summarizeTopic('editor', [generic, restriction], 0, [], true);
    expect(fallback.gapReason).toMatch(/Claude Code.*使用限制/u);
    expect(contentOutline(fallback)[1]).toContain('限制的阈值');
    const neutral = summarizeTopic('editor', [post('Claude Code updates'), restriction], 0, [], true);
    expect(neutral.gapType).toBeNull();
    expect(contentOutline(neutral)).toEqual([]);
  });

  it.each([
    'Refactoring a parser: the test suite passes, but can we safely deploy?',
    '边界用例都测过了，还是不敢上线',
  ])('recognizes engineering verification concerns in %s', title => {
    const { gapType, gapReason } = classifyGap([post(title)]);
    expect(gapType).toBe('pain_point');
    expect(gapReason).toContain('验收');
  });

  it.each(['Worried about Claude Code rate limits', '担心生产环境限流'])('preserves genuine quota concerns in %s', title => {
    expect(classifyGap([post(title)]).gapReason).toContain('使用限制');
  });

  it.each(['单元测试全部通过，今天上线了', 'Refactoring our test suite', 'Worried about film production costs',
    '对这次地震预警测试不放心', '我对这个新品牌不放心'])('does not turn generic vocabulary into engineering pain in %s', title => {
    expect(classifyGap([post(title)]).gapType).toBeNull();
  });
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
