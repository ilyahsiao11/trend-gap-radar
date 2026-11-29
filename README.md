# TrendGap Radar

给内容创作者的跨平台选题雷达。它从十六个平台抓取热门讨论与资讯，用本地双语规则识别热点、跨平台共振和内容缺口。聚类和评分消耗 **0 个模型 Token**，英文帖子可通过可选模型或免费翻译服务生成中文对照。Reddit 可选用官方 OAuth。

## 从发现到发布

| 页面 | 可以做什么 |
| --- | --- |
| 精选 | 按地区、关键词、内容缺口或跨平台共振筛选。点击散点图的「黄金选题」查看流速 ≥ 50 且缺口分 ≥ 55 的话题。热力图解释地区温差，分布条和气泡词云可直接筛选信息流。 |
| 飙升榜 | 点「黄金选题」或「跨平台共振」筛榜，再按流速、热度或覆盖平台数升降序排列。筛选结果可复制链接分享，如 `/?tab=ranking&filter=resonance`。打开详情可查看 24 小时走势、关联原帖和创作大纲。 |
| 缺口日报 | 按日期查看排除低质后的头号趋势和四类缺口，展开跨区观察可查看双向信息差及语义共振代表。主编导语可手动生成并重新生成。每条支持收藏和复制简报，顶部可复制、下载当前筛选的日报或订阅 RSS。 |
| 选题库 | 卡片标注主来源和覆盖平台数。收藏涉及多个平台时，可按任一参与讨论的平台筛选，叠加关键词、缺口类型、创作状态或「含备注」，再按更新时间、缺口分或流速排序。复制与导出 Markdown 都使用当前结果，按状态分组并保留组内排序。卡片支持编辑备注、切换状态和复制单条简报。清理已发布选题须二次确认。 |

- **关注词雷达**在当前浏览器分别保存最多 12 个关注词和 12 个屏蔽词。关注词可筛选并高亮命中内容；屏蔽词会从精选、飙升榜和 Top 5 隐藏命中的标题和摘要。打开双语时，两个词表也会匹配已缓存的译文。
- **过滤低质**可从精选和飙升榜隐藏明显娱乐八卦、抽奖引流和灌水内容。规则在本地执行，开关默认关闭并由浏览器记住。
- **跨区信息差亮点**在精选当前结果中挑选最多三条值得跨区转述的非低质话题，优先两条海外到国内、一条国内到海外。方向依据启用信源中已观察到的覆盖，切换「信息差」或打开 `/?infogap=1` 可只看单侧已有热度、内容缺口或多平台讨论的话题。亮点区会记住折叠状态，双语标题复用已缓存译文。
- **客户端 SWR 快照**让复访者先读上次成功同步的内容，再在后台更新。默认关闭的自动刷新开关可按 15 分钟间隔同步，页面重新可见且更新到期时立即补刷。
- **双语对照**默认开启。精选、飙升榜、缺口日报和详情抽屉先显示英文原文，中文译文就绪后补上。右栏热点、选题库和散点浮层也显示双语标题。搜索与关注词雷达可匹配并高亮已缓存的译文，单条复制会带上已有的双语标题和摘要。侧栏可切至仅原文，偏好保存在当前浏览器。
- **按需生成**可在详情抽屉获取标题备选、写作大纲和事实核查清单，并复制为 Markdown 或追加到灵感备注。缺口日报可生成当日主编导语，导语随速报和 Markdown 一同复制。
- **增量追踪**在首访建立基线。复访取得新快照时，首次出现的话题标「新」，流速较上次升高至少 5 分标「↑ +N」。点击「新上榜」可集中查看新增话题。
- **创作状态**在四页同步。精选和飙升榜可记住「隐藏已发布」偏好。选题库存于浏览器的 `localStorage`，可用 JSON 备份恢复收藏、状态、备注和关注词。导入按话题 ID 和词项合并，保留较新的状态并补齐空白备注。空库可直接浏览黄金选题或导入备份。
- **分享当前视图**可在精选或飙升榜的筛选摘要中点「复制链接」。例如 `/?source=douyin` 只看抖音热榜，`/?tab=ranking&source=bilibili` 打开 B 站飙升榜，`/?filter=golden&q=ai` 打开含 AI 的黄金选题，`/?watch=Codex` 按指定关注词筛选，`/?tab=digest&gap=tutorial` 打开教程日报。「仅看命中关注词」和「隐藏已发布」使用接收者本地的词库和收藏。选题库链接也支持 `q` 和 `gap`。

![精选页展开 Claude Code 关联讨论，显示 Hacker News、Dev.to 和 Product Hunt 三个来源](docs/images/community-resonance.png)

## 信源与接口

| 地区 | 信源 |
| --- | --- |
| 海外 · 8 个 | Hacker News、Reddit、Product Hunt、Dev.to、Lobsters、HF Papers、Ars Technica、TechCrunch |
| 中文 · 8 个 | V2EX、少数派、抖音热榜、知乎热榜、B 站热门、稀土掘金、百度热搜、IT之家 |

十六源并发抓取。常规信源各有 6.5 秒预算。单源超时或返回空结果时，服务会复用当前实例内该源最近成功获取的条目，侧栏标注「已保留上次缓存」。侧栏可以查看抓取耗时和原因，按平台独选或按地区切换。移动端子集微标显示已启用的信源数。浏览器会保留自定义信源选择，旧版全选和海外预设会自动纳入新源。

Hacker News 最多取 40 条首页热门和 25 条 Ask HN。Lobsters 合并公开热榜前两页后取 35 条，HF Papers、Ars Technica、TechCrunch 各取最多 30 条。V2EX 合并热门与最新讨论后取 30 条，B 站取 35 条，抖音、知乎、掘金、百度和 IT之家各取最多 30 条，百度跳过置顶条目。实际收录量随接口篇数、可用性和重复条目变化。

引擎按链接、标题、双语实体与上下文聚类，每个话题最多展示 5 条关联讨论。流速结合各平台的互动量级、发布时间与跨平台覆盖度。抖音与知乎的热度指数单独计量，B 站与掘金按各自的赞评量级和榜位估算流速。百度热搜以实时榜位估分。IT之家、少数派与 Product Hunt 的 RSS 缺少互动计数时，按发布时间和 Feed 排位估算。缺少发布时间的榜单条目会在卡片和详情中标注「实时热榜」。

| GET 接口 | 用途 |
| --- | --- |
| `/api/radar` | 返回话题、信源健康状态、热力图、飙升词和日报。正常快照缓存 15 分钟，`?refresh=1` 手动重抓。 |
| `/api/rss` | 标准 RSS 2.0 订阅流，复用雷达快照。默认 `mode=gaps` 收录高分缺口和黄金选题。`mode=all` 从匹配话题中按流速取前 30 条。 |
| `/api/health` | 仅读取实例内存，返回 `status`、`configuredSources`、`cache.warm`、`cache.fetchedAt`。首次抓取前缓存时间为 `null`。 |

`/api/health` 的 `ai` 字段只报告 OpenAI 和 DeepSeek 密钥是否已配置。站内 `POST /api/translate` 接收最多 24 条带标识的标题或简述，返回已翻译的字段及本次使用的通道。

### 双语翻译配置

在本地 `.env.local` 或 Vercel 项目环境变量中设置服务端密钥，可只配置其中一个通道。

```dotenv
OPENAI_API_KEY=
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4o-mini
DEEPSEEK_API_KEY=
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1
DEEPSEEK_MODEL=deepseek-chat
```

两项 `BASE_URL` 与 `MODEL` 均可省略，默认值见上。服务优先请求 OpenAI，遇限流、鉴权、额度耗尽、超时或无效响应时切到 DeepSeek。鉴权失败或额度耗尽的通道暂停请求 10 分钟。两者均未配置或不可用时，用 MyMemory 免费额度继续翻译。免费额度耗尽或服务不可用时，页面仍显示原文，已经缓存的译文继续可用。[OpenAI JSON 模式](https://developers.openai.com/api/docs/guides/structured-outputs#json-mode) · [DeepSeek JSON 模式](https://api-docs.deepseek.com/guides/json_mode/)

只有与已抓取雷达内容精确匹配的文本才会使用已配置的模型。译文按规范化原文缓存于内存与 `.radar-data/translations.json`，自托管可通过 `RADAR_ARCHIVE_DIR` 指定数据目录。Vercel 使用实例临时目录，实例更换后可继续使用浏览器已有译文。

「AI 深度拆解」和「生成今日主编导语」沿用同一组 OpenAI、DeepSeek 配置。拆解支持公众号深度、小红书图文、即刻短评和视频脚本，浏览器会记住上次选择。页面加载和风格切换只查询缓存，手动点击生成才可能调用模型。拆解按话题和风格存于 `.radar-data/ai-briefs.json`，旧拆解归入公众号深度。主编导语按日期存于 `.radar-data/ai-digests.json`。两者均支持 `RADAR_ARCHIVE_DIR`。模型暂不可用时，详情继续提供基础大纲和原帖，日报仍可正常浏览和复制。

配置任一模型后，雷达先返回规则快照，再在后台精校最多 60 条尚未聚合的非低质热点。海外和中文信源优先各取 30 条，空余名额由另一侧补齐。语义建议须跨信源并指向同一具体产品、事件或议题。单批模型请求总预算为 10 秒，结果按候选指纹缓存 15 分钟，保存在内存和 `.radar-data/semantic-clusters.json`。Vercel 使用实例临时目录。模型缺失、超时或无有效建议时继续使用规则快照。

### Reddit 官方 OAuth

先向 Reddit 申请应用访问授权。符合资格的应用可使用官方免费配额。将获批应用的两项凭据放在本地 `.env.local`，部署时放在 Vercel 项目环境变量中。User-Agent 可按 Reddit 的要求填写应用名、版本和联系账号。[Reddit 访问政策](https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy) · [Data API 配额与 User-Agent 格式](https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki)

```dotenv
REDDIT_CLIENT_ID=
REDDIT_CLIENT_SECRET=
REDDIT_USER_AGENT="web:trend-gap-radar:1.0.0 (by /u/your-reddit-name)"
```

同时配置 ID 和密钥后，服务优先通过应用级 OAuth 抓取五个社区，每个社区最多 25 条，共用 4.5 秒预算。令牌保存在服务端内存，到期前更新。未配置时，五个社区共用 2.2 秒尝试热门 JSON、RSS、旧版 RSS 和 PullPush。授权请求快速失败时，也可在剩余预算内使用现有备用通道。

### 定向 RSS 订阅

缺口日报的「RSS 订阅」同时采用侧栏勾选的信源和分布条选中的缺口类型，全选信源时省略平台参数。关注词雷达的「复制此词 RSS」可订阅包含该词的热点。将复制的完整地址粘贴到 RSS 阅读器即可。

| 想订阅的内容 | 路径 |
| --- | --- |
| 痛点吐槽类的高分缺口和黄金选题 | `/api/rss?gap=pain_point` |
| 抖音热榜的全部热点 Top 30 | `/api/rss?mode=all&source=douyin` |
| 知乎热榜的高分缺口 | `/api/rss?source=zhihu` |
| 抖音热榜或知乎热榜中的痛点话题 | `/api/rss?gap=pain_point&source=douyin,zhihu` |
| 提到 Claude 的热点 | `/api/rss?mode=all&q=Claude` |
| 中文社区中同时提到 Claude 和 Code 的教程话题 | `/api/rss?mode=all&gap=tutorial&region=cn&q=Claude+Code` |

`source` 接受 16 个信源的 ID，用逗号分隔。主帖或关联讨论命中其中任一平台即可入选。未知 ID 会被忽略，全部无效时使用全源。`gap` 支持 `tutorial`、`alternative`、`pain_point`、`deep_dive`。`region` 支持 `overseas`、`cn`，主帖或关联讨论来自所选地区即可入选。`q` 在标题、摘要、缺口理由和关键词中做字面匹配，忽略大小写，空格分隔的词须全部命中。多个条件取交集，所有订阅共用同一份 15 分钟雷达缓存。

## 快捷键

| 按键 | 动作 |
| --- | --- |
| `/` | 聚焦搜索。选题库内搜索收藏，日报内转到精选搜索。 |
| `1`／`2`／`3`／`4` | 切换精选、飙升榜、缺口日报、选题库。地址栏保留当前视图，默认精选首页为 `/`。 |
| `r` | 手动刷新信源。 |
| `j`／`k`、`Enter` | 在精选或飙升榜选中下一条／上一条，回车打开详情。 |
| `s`、`c` | 在精选、飙升榜或详情抽屉切换收藏、复制简报。抽屉复制会带上已保存的创作状态和备注。 |
| `o` | 在新标签页打开精选或飙升榜当前选中话题的原帖，Hacker News 打开社区讨论。详情抽屉打开时跟随抽屉里的话题。在搜索框或备注框内可正常输入。 |
| `[`／`]` | 在四页详情抽屉中翻阅上一条／下一条。日报按可见顺序去重，选题库沿用打开时的筛选和排序。修改状态或取消收藏后仍可继续翻阅，编辑备注时可正常输入方括号。 |
| `?`、`Esc` | 打开快捷键速查，或关闭弹窗／退出搜索焦点。 |

在机会图中用方向键移动散点焦点，按 `Enter` 或空格打开详情。在气泡词云中，按 `Enter` 或空格切换当前词的筛选。

## 本地运行

使用 Node.js 22.12 或更高版本。

```sh
npm ci
npm run dev
```

运行 `npm test` 执行单元测试，运行 `npm run build` 和 `npm start` 启动生产版本。[打开本地情报站](http://localhost:3000)

## 部署到 Vercel

在项目根目录登录、关联项目并部署到生产域名。已关联的目录可以直接运行最后一条命令。[项目关联](https://vercel.com/docs/cli/link) · [生产部署](https://vercel.com/docs/cli/deploy#prod)

```sh
npx vercel login
npx vercel link
npx vercel deploy --prod
```

也可导入 Git 仓库，选择 Next.js 预设后点击 **Deploy**。源码部署通过 `.vercelignore` 排除本地构建、日报缓存与测试文件。[导入项目](https://vercel.com/new)

本地日报写入 `.radar-data/`，自托管可用 `RADAR_ARCHIVE_DIR` 设置持久化目录。`SITE_URL` 指定分享卡片和 RSS 自订阅链接使用的站点地址。Vercel 默认使用实例临时目录，实例更换后可用的日报历史可能缩短。
