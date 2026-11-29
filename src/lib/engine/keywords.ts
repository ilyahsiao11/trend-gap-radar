import type { SourceItem } from "../types";
import { newsEntities, newsSpellings } from './aliases';

// Keep multi-character headline filler intact across different ICU dictionaries.
const chineseHeadlineNoise = '不知道 不晓得 资料 资料包 抽奖 开奖 中奖 奖品 震惊 惊呆 看哭了 爆料'.split(' ');

// Canonical tokens serve both mixed-language title matching and keyword reporting.
const stopWords = new Set(`
  a an the and or but for from with without to of as by at in on into out up about
  is are was were be been being can could may might will would should has have had do
  does did it its this that these those your yours our their i we you they he she
  me my us them his her who whom how why what which when where any anyone using use
  used new best top just more most much some first get really than all no not now
  hn ask show tell eli5 r amp vs versus alternative alternatives compare comparison
  guide guides tutorial tutorials workflow workflows explain explained frustrated hate
  broken deep dive launch launches launched release releases released introducing
  help need tips looking making make building build project projects tool tools
  think thinks thinking thought down made makes needs needed good better real
  work works working worked time times year years month months day days week weeks
  based thing things people person want wants wanted went gone going like likes
  know knows known someone something everything nothing way ways still also
  again through doing done getting got gets back take takes taking took one two three
  many too very actually here there other others both own even ever only
  after before since until over under between against off then while so if because
  am im ive don didn dont doesn isn won wasn isn’t never always around already often well formally finally nearly
  find found finding start started starting another every latest today yesterday
  news weekly daily update updates updated updating announced announces announce thoughts read reading
  report reports reported reporting introduces introduced unveil unveils unveiled
  post posts thread showhn askhn discuss discussion question questions beginner beginners dev built
  easy simple free awesome amazing right wrong great little tiny big hard enough completely
  buy buys bought buying sell sells selling digital entire bad worse full different
  let lets bit long short part current kind next
  problem problems deal deals story stories answer answers article articles
  fun funny cool nice neat interesting exciting wow lol stuff happy love
  fast faster fastest quick quicker slow slower smart smarter easier
  app application applications web website websites site sites online world life
  product products platform platforms service services feature features solution solutions
  idea ideas option options version versions edition editions demo demos beta alpha pro plus
  super ultra ultimate worst perfect powerful useful helpful handy available popular
  try tried trying check checking look looks see seen say says said share shares shared go goes
  run runs running open opens play playing create created write writing save saved fix fixed add adds added adding
  modern instant live via mini thanks please etc example examples basically pretty simply quite especially
  的 了 和 与 或 及 以及 在 是 有 从 为 对 用 到 给 也 都 一个 一种 一款
  这个 这 那 个 新 如何 怎么 怎么用 怎样 什么 为什么 可以 是否 没有 有哪些
  大家 我 我们 你 你的 你们 它 他 她 自己 想 请问 分享 体验 使用 学习 发布
  教程 指南 实战 求教 求助 对比 平替 替代 痛点 吐槽 踩坑 难用 原理 深度
  拆解 工具 项目 今天 还是 能够 进行 介绍 推荐 一下 关于 有人 有没有
  觉得 认为 感觉 比较 可能 应该 其实 真的 一直 有些 这些 那些
  这种 这样 那样 时候 时间 今年 去年 现在 最近 目前 需要 想要 想问
  问题 东西 事情 感受 朋友 各位 个人 主要 一起
  发现 然后 但是 因为 所以 两个 已经 几个 有点 直接 非常 起来
  比如 方法 好用 相关 帮忙 讨论 大概 希望 看到 知道 各种
  全新 免费 最新 支持 提供 应用 系统 功能 产品 平台 服务 版本 网站
  轻松 快速 简单 高效 强大 全面 优秀 方便 便捷 不错 有趣 实用 热门 好玩
  全部 更多 内容 方式 方案 选择 带来 包含 拥有 推出 上线 更新 升级 全网
  实现 提升 打造 帮助 适合 软件
  例如 能否 感兴趣 看看 了解 试试 不少 很多 一些 这么 那么 特别
  做了 看不到 回应 事件 官方 网友 公司 宣布 正式 开始 成为 出现 发生 表示 曝光
  到底 究竟 背后 原因 真相 影响 变化 趋势 建议 总结 盘点 评测
  近日 刚刚 突然 终于 正在 未来 第一 第二
  看待 评价 为何 哪些 公开 内部 结果 如果 才能 我把 有了 加了 最后
  一张 所有 欢迎 是不是 不如 真实 文章 成熟 周末
`.trim().split(/\s+/).concat(chineseHeadlineNoise));

const phrases: [RegExp, string][] = [
  [/\b(?:chat[ -]?gpt)\b/gu, 'chatgpt'],
  [/\bgpt[ -]?(\d+(?:\.\d+)?[a-z]?)\b/gu, 'gpt-$1'],
  [/\bnode[ .-]?js\b/gu, 'nodejs'],
  [/\bnext[ .-]?js\b/gu, 'nextjs'],
  [/\b(?:llms?|large language models?)\b|大语言模型|大模型/gu, 'llm'],
  [/\b(?:artificial intelligence|a\.i\.)\b|人工智能/gu, 'ai'],
  [/\b(?:open[ -]source)\b|开源/gu, 'opensource'],
  [/\bmachine[ -]?learning\b|机器学习/gu, 'ml'],
  [/\b(?:postgresql|postgres)\b/gu, 'postgres'],
  [/\bgo(?=\s+(?:1\.\d+|language|compiler|runtime|toolchain|modules?)\b)|(?<=\b(?:using|written in|coded in) )go\b/gu, 'golang'],
  [/\b(?:kubernetes|k8s)\b/gu, 'kubernetes'],
  [/\b(?:retrieval[ -]augmented generation)\b|检索增强生成/gu, 'rag'],
  [/\b(?:fine[ -]?tun(?:e|es|ing|ed))\b|微调/gu, 'finetuning'],
  [/\bc\+\+(?:\d+)?(?=\W|$)/gu, 'cpp'],
  [/\bc#(?:\d+)?(?=\W|$)/gu, 'csharp'],
  [/\b(?:visual studio code|vs[ .-]?code)\b/gu, 'vscode'],
  [/\bvue[ .-]?js\b/gu, 'vue'],
  [/\bangular[ .-]?js\b/gu, 'angular'],
  [/\bweb[ -]?assembly\b/gu, 'wasm'],
  [/本地部署/gu, 'local deploy'],
  [/向量数据库/gu, 'vector database'],
  [/独立开发者/gu, 'indie developer'],
  [/\ba\s+股/gu, 'a股'],
  [/\bai\s+搜索/gu, 'ai搜索'],
  [/生产力/gu, 'productivity'],
  [/数据库/gu, 'database'],
  [/自动化/gu, 'automation'],
  [/智能体/gu, 'agent'],
  [/架构/gu, 'architecture'],
  [/部署/gu, 'deploy'],
  [/性能/gu, 'performance'],
  [/基准测试|跑分/gu, 'benchmark'],
  [/苹果公司/gu, 'apple'],
  [/融资/gu, 'funding'],
  [/\b(?:wi[ -]?fi)\b/gu, 'wifi'],
  [/安卓/gu, 'android'],
  [/英伟达/gu, 'nvidia'],
  [/树莓派|\braspberry pi\b/gu, 'raspberrypi'],
  [/\bwechat\b|微信/gu, '微信'],
  [/\balipay\b|支付宝/gu, '支付宝'],
  [/\bhuawei\b|华为/gu, '华为'],
  [/\bxiaomi\b|小米/gu, '小米'],
  [/\bfeishu\b|飞书/gu, '飞书'],
  [/\bharmony[ -]?os\b|鸿蒙/gu, '鸿蒙'],
  [/\bssds?\b|固态硬盘/gu, 'ssd'],
  [/\bhard[ -](?:disk(?:[ -]drives?)?|drives?)\b/gu, '硬盘'],
  [/浏览器/gu, 'browser'],
  [/编程语言|\bprogramming languages?\b/gu, '编程语言'],
  [/\bmodel context protocol\b|模型上下文协议/gu, 'mcp'],
];

const forms: Record<string, string> = {
  agents: 'agent', apps: 'app', databases: 'database', models: 'model',
  deploying: 'deploy', deployment: 'deploy', benchmarks: 'benchmark',
  automating: 'automation', automated: 'automation', workflows: 'workflow',
  startups: 'startup', browsers: 'browser', developers: 'developer',
  chips: 'chip', tokens: 'token', notes: 'note', testing: 'test',
  apis: 'api', gpus: 'gpu', cpus: 'cpu', embeddings: 'embedding',
  programmers: 'programmer', plugins: 'plugin', clis: 'cli', sdks: 'sdk',
};

/** Visible spellings that the extractor maps to a selected canonical keyword. */
export function* keywordAliasRanges(text: string, keyword: string): Generator<readonly [number, number]> {
  const normalized = text.replace(/[‐‑‒–—]/gu, '-');
  const entity = newsEntities.find(candidate => candidate.id === keyword);
  if (entity) {
    for (const pattern of newsSpellings(normalized, entity)) {
      for (const match of normalized.matchAll(pattern)) yield [match.index, match[0].length];
    }
  }
  for (const [pattern, replacement] of phrases) {
    const versioned = replacement === 'gpt-$1' && /^gpt-\d/u.test(keyword);
    if (!versioned && !replacement.split(' ').includes(keyword)) continue;
    for (const match of normalized.matchAll(pattern)) {
      if (!versioned || 'gpt-' + match[1] === keyword) yield [match.index, match[0].length];
    }
  }
  for (const match of normalized.matchAll(/\b[a-z]+\b/gu)) {
    if (forms[match[0]] === keyword) yield [match.index, match[0].length];
  }
}

const chineseSegments = new Intl.Segmenter('zh-CN', { granularity: 'word' });
const chineseSubjects = {
  ai: '具身智能 人形机器人 机器人 算力 多模态 语音模型 文生视频 ai搜索 智能助手'.split(' '),
  development: '程序员 框架 算法 接口 客户端 插件 云原生 大模型部署 终端 运维 小程序 内存分析'.split(' '),
  business: 'a股 股市 沪深 创业板 大额存单 存单 银行 利率 黄金 基金 消费 楼市 房价 关税 外贸 财报 营收 上市 市值 降价 涨价 二手 电商 零售 央行 证监会 股价 股东 联交所 上市地位 摘牌 贷款 存款 所得税 净利润'.split(' '),
  technology: '汽车 新能源 电动车 车型 车展 刹车 电池 固态电池 内存 硬盘 电脑 笔记本 平板 手表 耳机 相机 无人机 光刻机 卫星 通信 5g 6g 鸿蒙 系统更新 游戏 主机 显卡 芯片 换电 液冷 续航'.split(' '),
  science: '地震 厄尔尼诺 气象 极端天气 台风 气候 天文 月球 火星 火箭 空间站 基因 医学 疫苗 病毒 脑机接口 核聚变 新能源材料 聚变能源 遥感 微塑料'.split(' '),
  productivity: '知识库 工作流 快捷键 效率工具 剪贴板 书签 同步 文档 表格 思维导图'.split(' '),
};

// Preserve the most specific subject: 脑机接口 and 新能源材料 must remain whole.
const compounds = new Set([
  ...'编程语言 小红书 支付宝 路由器 自动驾驶 充电桩 大疆 小米 微信 华为 飞书 服务器 阅读器 冷启动 获客 用户增长 黄金周 黄金时代'.split(' '),
  ...newsEntities.map(entity => entity.chinese),
  ...Object.values(chineseSubjects).flat().filter(term => /^\p{Script=Han}+$/u.test(term)),
]);
const intactChineseWords = new Set([...compounds, ...chineseHeadlineNoise]);
const compoundBoundary = new RegExp([...intactChineseWords].sort((a, b) => b.length - a.length).join('|'), 'gu');

export function extractKeywords(text: string): string[] {
  let normalized = text.normalize('NFKC').toLowerCase().replace(/[‐‑‒–—]/gu, '-')
    .replace(/https?:\/\/\S+/gu, ' ')
    .replace(/\b(?:show|ask|tell)\s+hn\s*:/gu, ' ');
  const tokens = new Set<string>();
  // Retain the engineering subject as well as the bilingual llm/deploy aliases.
  if (normalized.includes('大模型部署')) tokens.add('大模型部署');
  for (const entity of newsEntities) {
    for (const pattern of newsSpellings(normalized, entity)) {
      normalized = normalized.replace(pattern, ' ' + entity.id + ' ');
    }
  }
  for (const [pattern, replacement] of phrases) {
    normalized = normalized.replace(pattern, ` ${replacement} `);
  }

  const chunks = normalized.replace(compoundBoundary, ' $& ').match(/a股|ai搜索|[\p{Script=Han}]+|[a-z0-9]+(?:[.-][a-z0-9]+)*/gu) ?? [];
  for (const chunk of chunks) {
    const words = /^\p{Script=Han}/u.test(chunk) && !intactChineseWords.has(chunk)
      ? Array.from(chineseSegments.segment(chunk), ({ segment }) => segment)
      : [chunk];
    for (const word of words) {
      const token = Object.hasOwn(forms, word) ? forms[word] : word;
      if (token.length > 1 && !stopWords.has(token) && /[\p{L}]/u.test(token)) tokens.add(token);
    }
  }
  return [...tokens];
}

export function isKeywordNoise(term: string): boolean {
  return extractKeywords(term).length === 0;
}

const reportingNoise = new Set(['ai', 'ml', 'code', 'coding', 'programming', 'review']);

export function isReportableKeyword(term: string): boolean {
  return extractKeywords(term).some(token => !reportingNoise.has(token));
}

const categoryTerms: Record<string, string[]> = {
  ai: [...chineseSubjects.ai, 'ai', 'llm', 'ml', 'rag', 'agent', 'mcp', 'claude', 'codex', 'chatgpt', 'openai', 'anthropic', 'gemini', 'deepseek', 'llama', 'finetuning', 'transformer', 'ollama', 'embedding', '推理', '神经网络'],
  development: [...chineseSubjects.development, ...(
    'code coding 编程语言 programming typescript javascript rust python golang php java swift kotlin ruby cpp csharp ' +
    'sql database postgres mysql mongodb redis sqlite graphql wasm ' +
    'nextjs nodejs react flutter vue svelte sveltekit angular tailwind laravel swiftui ' +
    'git github api kubernetes architecture docker linux developer opensource nginx vite deno bun xampp ' +
    'cli sdk ide vscode cursor copilot terraform xcode 编程 编码 编译 源码 开发 服务器 前端 后端'
  ).split(' ')],
  business: [...chineseSubjects.business, 'startup', 'pricing', 'revenue', 'business', 'founder', 'marketing', 'sales', 'saas', 'funding', '创业', '商业', '定价', '营销', '收入', '获客', '用户增长'],
  productivity: [...chineseSubjects.productivity, 'productivity', 'automation', 'notion', 'obsidian', 'note', 'calendar', 'task', '笔记', '效率', '日历', '待办', '阅读器'],
  technology: [...chineseSubjects.technology, 'chip', 'hardware', 'iphone', 'android', 'apple', 'browser', 'windows', 'macos', 'privacy', '手机', '硬件', '隐私', '浏览器', '路由器', '自动驾驶', 'raspberrypi', 'nvidia', 'ssd', 'ddr4', 'ddr5', 'mpv', 'suv'],
  science: [...chineseSubjects.science, 'science', 'biology', 'physics', 'quantum', 'space', 'climate', '科学', '物理', '生物', '量子', '航天'],
};

// A price or launch modifier carries less evidence than the product it describes.
// The deployment compound names both a model and an engineering activity.
const termWeights: Record<string, number> = {
  '涨价': 0.5, '降价': 0.5, '定价': 0.5, pricing: 0.5, '二手': 0.5, '上市': 0.5, opensource: 0.5, '大模型部署': 2,
  cli: 0.5, sdk: 0.5, cursor: 0.5, copilot: 0.5,
};

// Ambiguous names remain searchable. Skip their development votes in obvious non-tool contexts.
const unrelatedTerms = new Map<string, readonly string[]>([
  ['java', ['indonesia', 'island', 'volcano', 'coffee', '印尼', '爪哇', '咖啡', '火山']],
  ['swift', ['taylor', 'bird', 'birds', 'response', 'recovery', 'bank', 'banking', 'payments', '泰勒', '雨燕', '跨境支付']],
  ['bun', ['bread', 'bakery', 'cinnamon', 'steamed', 'burger', 'dough', '面包', '包子']],
  ['cursor', ['mouse', 'pointer', 'caret', '鼠标', '光标', '指针']],
  ['copilot', ['airline', 'cockpit', 'aircraft', 'pilot', '驾驶舱', '飞行员']],
]);

// Source tags can be entire channel names. Only use recognizable subjects from
// metadata; prose mentions must name a specific entity near the start of the article.
const namedEntities = new Set((
  'chatgpt openai anthropic claude codex gemini deepseek llama ollama mistral copilot ' +
  'typescript javascript python rust linux nextjs nodejs postgres sqlite redis docker kubernetes ' +
  'github gitlab windows macos ios android iphone ipad macbook pixel steam nvidia raspberrypi ' +
  'cloudflare aws azure figma obsidian notion blender firefox chrome safari vercel ' +
  'google apple microsoft amazon tesla openrouter npm deno vite vscode mcp gpt gmail gpu ' +
  '微信 飞书 小米 大疆 华为 鸿蒙 支付宝 小红书'
).split(' ').concat(newsEntities.map(entity => entity.id)));
const recognizedTags = new Set([...namedEntities, ...compounds, ...Object.values(categoryTerms).flat()]);
const isVersionedModel = (term: string) => /^gpt-\d/u.test(term);

export function contextKeywords(item: SourceItem, tagTerms = item.tags.flatMap(extractKeywords)): string[] {
  const tags = tagTerms.filter(term => recognizedTags.has(term) || isVersionedModel(term));
  // Product Hunt usually puts just the product name in the title and its subject in the tagline.
  const leadTerms = item.source === 'producthunt' ? recognizedTags : namedEntities;
  const leadEntities = extractKeywords(item.description.slice(0, 240))
    .filter(term => leadTerms.has(term) || isVersionedModel(term)).slice(0, 3);
  return [...tags, ...leadEntities];
}

export function itemKeywords(item: SourceItem): string[] {
  return [...new Set([...extractKeywords(item.title), ...contextKeywords(item)])];
}

export function categorizeKeywords(keywords: string[], tags: string[] = []): string {
  const headline = new Set(keywords);
  const unique = new Set([...keywords, ...tags]);
  const aiHeadline = keywords.some(term => categoryTerms.ai.includes(term) || isVersionedModel(term));
  // A cold start is also a runtime or hardware issue. Count it as a business
  // signal only when the headline or its tags discuss reaching an audience.
  if (unique.has('冷启动') && ['用户', '获客', '用户增长', '运营'].some(word => unique.has(word))) unique.add('获客');
  let best = 'general';
  let bestMatches = 0;
  let bestHeadlineMatches = 0;
  for (const [category, words] of Object.entries(categoryTerms)) {
    let matches = 0;
    let headlineMatches = 0;
    for (const word of words) {
      if (!unique.has(word)) continue;
      const unrelated = category === 'development' ? unrelatedTerms.get(word) : undefined;
      if (unrelated?.some(term => headline.has(term))) continue;
      // A command-line client or SDK can simply be another way to access a model.
      if (category === 'development' && aiHeadline && (word === 'cli' || word === 'sdk')) continue;
      const weight = termWeights[word] ?? 1;
      matches += weight;
      if (headline.has(word)) headlineMatches += weight;
    }
    if (category === 'ai') {
      const versionedHeadline = keywords.some(isVersionedModel);
      if (versionedHeadline) headlineMatches++;
      if (versionedHeadline || tags.some(isVersionedModel)) matches++;
    }
    // Break ties using the headline before broad metadata such as a forum node.
    if (matches > bestMatches || (matches === bestMatches && headlineMatches > bestHeadlineMatches)) {
      bestMatches = matches;
      bestHeadlineMatches = headlineMatches;
      best = category;
    }
  }
  return best;
}
