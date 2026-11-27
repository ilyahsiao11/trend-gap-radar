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
  的 了 和 与 或 及 以及 在 是 有 从 为 对 用 到 给 也 都 一个 一种 一款
  这个 这 那 个 新 如何 怎么 怎么用 怎样 什么 为什么 可以 是否 没有 有哪些
  大家 我 我们 你 你们 它 他 她 自己 想 请问 分享 体验 使用 学习 发布
  教程 指南 实战 求教 求助 对比 平替 替代 痛点 吐槽 踩坑 难用 原理 深度
  拆解 工具 项目 今天 还是 能够 进行 介绍 推荐 一下 关于 有人 有没有
`.trim().split(/\s+/));

const phrases: [RegExp, string][] = [
  [/\b(?:chat[ -]?gpt)\b/gu, 'chatgpt'],
  [/\bgpt[ -]?(\d+(?:\.\d+)?[a-z]?)\b/gu, 'gpt-$1'],
  [/\bnode[ .-]?js\b/gu, 'nodejs'],
  [/\bnext[ .-]?js\b/gu, 'nextjs'],
  [/\b(?:llms?|large language models?)\b|大语言模型|大模型/gu, 'llm'],
  [/\b(?:artificial intelligence|a\.i\.)\b|人工智能/gu, 'ai'],
  [/\b(?:open[ -]source)\b|开源/gu, 'opensource'],
  [/\bmachine learning\b|机器学习/gu, 'ml'],
  [/\b(?:postgresql|postgres)\b/gu, 'postgres'],
  [/\b(?:kubernetes|k8s)\b/gu, 'kubernetes'],
  [/\b(?:retrieval[ -]augmented generation)\b|检索增强生成/gu, 'rag'],
  [/\b(?:fine[ -]?tun(?:e|es|ing|ed))\b|微调/gu, 'finetuning'],
  [/\bc\+\+(?=\W|$)/gu, 'cpp'],
  [/\bc#(?=\W|$)/gu, 'csharp'],
  [/本地部署/gu, 'local deploy'],
  [/向量数据库/gu, 'vector database'],
  [/独立开发者/gu, 'indie developer'],
  [/工作流/gu, 'workflow'],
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
];

const forms: Record<string, string> = {
  agents: 'agent', apps: 'app', databases: 'database', models: 'model',
  deploying: 'deploy', deployment: 'deploy', benchmarks: 'benchmark',
  automating: 'automation', automated: 'automation', workflows: 'workflow',
  startups: 'startup', browsers: 'browser', developers: 'developer',
  chips: 'chip', tokens: 'token', notes: 'note', testing: 'test',
};

const chineseSegments = new Intl.Segmenter('zh-CN', { granularity: 'word' });

export function extractKeywords(text: string): string[] {
  let normalized = text.normalize('NFKC').toLowerCase().replace(/[‐‑‒–—]/gu, '-')
    .replace(/https?:\/\/\S+/gu, ' ')
    .replace(/\b(?:show|ask|tell)\s+hn\s*:/gu, ' ');
  for (const [pattern, replacement] of phrases) {
    normalized = normalized.replace(pattern, ` ${replacement} `);
  }

  const tokens = new Set<string>();
  const chunks = normalized.match(/[\p{Script=Han}]+|[a-z0-9]+(?:[.-][a-z0-9]+)*/gu) ?? [];
  for (const chunk of chunks) {
    const words = /\p{Script=Han}/u.test(chunk)
      ? Array.from(chineseSegments.segment(chunk), ({ segment }) => segment)
      : [chunk];
    for (const word of words) {
      const token = Object.hasOwn(forms, word) ? forms[word] : word;
      if (token.length > 1 && !stopWords.has(token) && !/^\d+$/u.test(token)) tokens.add(token);
    }
  }
  return [...tokens];
}

const categoryTerms: Record<string, string[]> = {
  ai: ['ai', 'llm', 'ml', 'rag', 'claude', 'chatgpt', 'openai', 'anthropic', 'gemini', 'deepseek', 'llama', 'finetuning', 'transformer', 'ollama', 'embedding', '推理', '神经网络'],
  development: ['code', 'coding', 'typescript', 'javascript', 'rust', 'python', 'nextjs', 'nodejs', 'git', 'github', 'react', 'api', 'kubernetes', 'architecture', 'database', 'postgres', 'docker', 'linux', 'developer', '编程', '开发', '服务器', '前端', '后端'],
  business: ['startup', 'pricing', 'revenue', 'business', 'founder', 'marketing', 'sales', 'saas', 'funding', '创业', '商业', '定价', '营销', '收入'],
  productivity: ['productivity', 'automation', 'notion', 'obsidian', 'note', 'calendar', 'task', '笔记', '效率', '日历', '待办'],
  technology: ['chip', 'hardware', 'iphone', 'android', 'apple', 'browser', 'windows', 'macos', 'privacy', '手机', '硬件', '隐私', '浏览器'],
  science: ['science', 'biology', 'physics', 'quantum', 'space', 'climate', '科学', '物理', '生物', '量子', '航天', '气候'],
};

export function categorizeKeywords(keywords: string[]): string {
  const unique = new Set(keywords);
  let best = 'general';
  let bestMatches = 0;
  for (const [category, words] of Object.entries(categoryTerms)) {
    const matches = words.filter(word => unique.has(word)).length
      + Number(category === 'ai' && keywords.some(word => /^gpt-/u.test(word)));
    if (matches > bestMatches) {
      bestMatches = matches;
      best = category;
    }
  }
  return best;
}
