// Company and product families require additional context. A short list of
// narrowly named products can also anchor a cross-community discussion alone.
export const entities: ReadonlyArray<readonly [id: string, label: string, names: RegExp, standalone?: boolean]> = [
  ['claude-code', 'Claude Code', /\bclaude[\s-]*code\b|克劳德代码/giu, true],
  ['claude', 'Claude / Anthropic', /\b(?:claude|anthropic)\b|克劳德/giu],
  ['chatgpt', 'ChatGPT / OpenAI', /\b(?:chat[ -]?gpt|open[ -]?ai|gpt(?:[ -]?\d+(?:\.\d+)?[a-z]?)?)\b/giu],
  ['gemini', 'Gemini', /\bgemini\b|谷歌双子星/giu, true],
  ['deepseek', 'DeepSeek', /\bdeep[ -]?seek\b|深度求索/giu],
  ['mcp', 'MCP', /\b(?:mcp|model context protocol)\b|模型(?:上下文|情境)协议/giu, true],
  ['codex', 'Codex', /\bcodex\b/giu, true],
  ['cursor', 'Cursor', /\bcursor\b/giu],
  ['antigravity', 'Antigravity', /\bantigravity\b/giu],
  ['self-hosting', '自托管', /\b(?:self[ -]?host(?:ed|ing)?|homelab|nas)\b|自托管|家庭服务器|私有部署/giu],
  ['docker', 'Docker', /\bdocker\b/giu],
  ['kubernetes', 'Kubernetes', /\b(?:kubernetes|k8s)\b/giu],
  ['postgres', 'PostgreSQL', /\b(?:postgresql|postgres)\b/giu],
  ['rust', 'Rust', /\b(?:rust|rustlang)\b/giu],
  ['linux', 'Linux', /\blinux\b/giu],
  ['ios', 'iOS', /\bios\b|苹果手机系统/giu],
  ['android', 'Android', /\bandroid\b|安卓/giu],
  ['youtube', 'YouTube', /\byou[ -]?tube\b|油管/giu],
  ['browser', '浏览器', /\b(?:web browsers?|browsers?)\b|浏览器/giu],
  ['local-llm', '本地模型', /\b(?:local (?:llms?|language models?)|on-device llms?)\b|本地(?:大语言|语言|大)?模型|端侧大模型/giu],
  ['openrouter', 'OpenRouter', /\bopenrouter\b/giu],
];

interface NewsEntity {
  id: string;
  label: string;
  chinese: string;
  names: RegExp;
  // Short names that are also common nouns need a company, product or sport cue.
  shorthand?: readonly [names: RegExp, cue: RegExp];
}

export const newsEntities: readonly NewsEntity[] = [
  { id: 'tesla', label: '特斯拉', chinese: '特斯拉', names: /\btesla\b(?![ -]coil)|特斯拉(?!线圈)/giu },
  { id: 'google', label: 'Google', chinese: '谷歌', names: /\bgoogle\b|谷歌/giu },
  { id: 'microsoft', label: '微软', chinese: '微软', names: /\bmicrosoft\b|微软/giu },
  { id: 'amazon', label: '亚马逊', chinese: '亚马逊', names: /\bamazon\b(?![ -](?:river|rainforest|basin|jungle))|亚马逊(?!河|雨林|丛林|流域)/giu },
  { id: 'intel', label: '英特尔', chinese: '英特尔', names: /\bintel\b(?! (?:agency|agencies|report|officer))|英特尔/giu },
  { id: 'qualcomm', label: '高通', chinese: '高通', names: /\bqualcomm\b|高通(?!量|滤波|胀|透)/giu },
  { id: 'tsmc', label: '台积电', chinese: '台积电', names: /\b(?:tsmc|taiwan semiconductor manufacturing(?: company)?)\b|台积电/giu },
  { id: 'sony', label: '索尼', chinese: '索尼', names: /\bsony\b|索尼/giu },
  { id: 'samsung', label: '三星', chinese: '三星', names: /\bsamsung\b|(?<!米其林)三星(?!堆|级|酒店|餐厅|好评)/giu },
  { id: 'nintendo', label: '任天堂', chinese: '任天堂', names: /\bnintendo\b|任天堂/giu },
  { id: 'bytedance', label: '字节跳动', chinese: '字节跳动', names: /\bbyte[ -]?dance\b|字节跳动/giu,
    shorthand: [/字节(?!跳动)/gu, /^(?:字节)$|豆包|抖音|飞书|火山引擎|跳动|裁员|融资|收购|员工|旗下|财报|\b(?:seedance|tiktok|capcut)\b/iu] },
  { id: 'tencent', label: '腾讯', chinese: '腾讯', names: /\btencent\b|腾讯/giu },
  { id: 'alibaba', label: '阿里巴巴', chinese: '阿里巴巴', names: /\balibaba\b|阿里巴巴/giu,
    shorthand: [/阿里(?!巴巴)/gu, /^阿里$|阿里云|淘宝|通义|千问|钉钉|电商|财报|裁员|收购|\b(?:qwen|alicloud)\b/iu] },
  { id: 'byd', label: '比亚迪', chinese: '比亚迪', names: /\bbyd\b|比亚迪/giu },
  { id: 'catl', label: '宁德时代', chinese: '宁德时代', names: /\bcatl\b|宁德时代/giu },
  { id: 'evergrande-auto', label: '恒大汽车', chinese: '恒大汽车', names: /恒大汽车|\bevergrande (?:auto|nev|new energy vehicle)(?: group)?\b/giu },
  { id: 'musk', label: '马斯克', chinese: '马斯克', names: /\belon musk\b|马斯克/giu,
    shorthand: [/\bmusk\b/giu, /^musk$|\b(?:tesla|spacex|starship|starlink|xai|grok|ceo)\b/iu] },
  { id: 'altman', label: '山姆·奥特曼', chinese: '奥特曼', names: /\bsam altman\b|(?:山姆|萨姆)[·・ ]?奥特曼/giu,
    shorthand: [/\baltman\b|奥特曼/giu, /^altman$|\b(?:openai|chatgpt|gpt|worldcoin)\b|人工智能|大模型/iu] },
  { id: 'jensen', label: '黄仁勋', chinese: '黄仁勋', names: /\bjensen huang\b|黄仁勋/giu,
    shorthand: [/\bjensen\b/giu, /^jensen$|\b(?:nvidia|blackwell|geforce|cuda|gtc)\b|英伟达/iu] },
  { id: 'league-of-legends', label: '英雄联盟', chinese: '英雄联盟', names: /\bleague of legends\b|英雄联盟/giu,
    shorthand: [/\blol\b/giu, /\b(?:riot|esports|lpl|lck|worlds|t1|msi)\b|战队|世界赛|季中赛|电竞/iu] },
];

export function* newsSpellings(text: string, entity: NewsEntity) {
  yield entity.names;
  if (entity.shorthand && entity.shorthand[1].test(text)) yield entity.shorthand[0];
}
