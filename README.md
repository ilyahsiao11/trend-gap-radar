# TrendGap Radar

给内容创作者的跨平台选题雷达。打开「精选」查看多个社区正在讨论的话题，展开关联讨论回到原帖，或复制一份带来源的 Markdown 选题简报。收藏和灵感备注保存在当前浏览器。

精选可按黄金选题或跨平台共振筛选，再按综合、流速、缺口分或发布时间排序。命中缺口的选题简报附带三点创作大纲。

在精选右栏添加最多 12 个关注词，可以查看每个词在已启用信源中命中的话题数，也可以一次浏览命中任意关注词的讨论。词表保存在当前浏览器。

选题库支持「待写」「起稿中」「已发布」三种创作状态。「复制 Markdown」复制全部收藏，「导出 .md 简报」导出当前筛选结果。两者均按状态分组，并保留备注和内容缺口的建议大纲。

按 `/` 搜索，按 `1` 到 `4` 依次切换精选、飙升榜、缺口日报和选题库。`Esc` 关闭详情或离开搜索框。当前标签页写入 `?tab=`，分享链接和刷新页面都会打开对应标签页。

![精选页展开 Claude Code 关联讨论，显示 Hacker News、Dev.to 和 Product Hunt 三个来源](docs/images/community-resonance.png)

## 数据与评分

- 服务端并发读取 Hacker News、Reddit、Product Hunt、Dev.to、V2EX 和少数派的公开 API 或 RSS。每个信源共用 5 秒请求预算，单源失败时展示其余可用数据。
- V2EX 同时读取热门和最新列表。保留热门帖的原始顺序，再按回复数补入最新讨论，每次最多收录 30 个不同主题。
- 引擎先按文章链接与标题去重，再用中英别名、具体产品和上下文识别跨平台讨论。每张卡片最多展示 5 条关联讨论，优先覆盖不同社区。共振卡的选题理由取自主帖，流速综合各平台互动量、发布时间和跨平台覆盖度。24 小时走势由当前快照估算。
- 本地双语规则识别求教程、求平替对比、痛点吐槽、深度科普四类缺口。整条分析链路消耗 **0 个模型 Token**，无需 API 密钥。
- `GET /api/radar` 返回话题、信源健康状态、词云和日报。正常快照缓存 15 分钟，`?refresh=1` 可手动重抓。
- 再次打开页面时，浏览器先显示上次成功同步的本地快照，同时向服务器请求更新。同步失败时仍可阅读原有话题和日报。
- 缺口日报按所选日期统计收录缺口、黄金选题和涉及平台，可复制或下载为 `trendgap-digest-YYYY-MM-DD.md`。复制与下载都使用当前信源及缺口类型筛选。
- `GET /api/health` 可用于部署探活，返回已配置信源数、当前运行实例的缓存有效状态及快照时间。探活仅读取内存，首次抓取前 `warm` 为 `false`、`fetchedAt` 为 `null`。

## 本地运行

使用 Node.js 22.12 或更高版本。

```sh
npm ci
npm run dev
```

打开 [本地情报站](http://localhost:3000)。运行 `npm test` 执行单元测试。运行 `npm run build` 后可用 `npm start` 启动生产版本。

## 部署到 Vercel

1. 将项目推到自己的 Git 仓库，在 Vercel 导入该仓库。[导入项目](https://vercel.com/new)
2. 选择 **Next.js** 预设，根目录选包含 `package.json` 的目录，点击 **Deploy**。部署页会提供可分享的网址。
3. 如需为公开仓库提供一键部署按钮，在官方生成器填入仓库的 HTTPS 地址，将生成的 Markdown 贴回 README。[一键部署按钮生成器](https://vercel.com/docs/deploy-button)

也可以在项目根目录运行 `npx vercel deploy --prod`，按提示登录并选择项目，直接部署当前副本。[Vercel CLI 部署说明](https://vercel.com/docs/cli/deploy)

API 使用 Node.js 运行时，函数时限为 15 秒。分享卡自动使用 Vercel 的生产域名。自托管时可在构建前用 `SITE_URL` 指定完整站点地址。

本地日报保存在 `.radar-data/`，可用 `RADAR_ARCHIVE_DIR` 指向持久化目录。Vercel 上默认使用实例的临时目录，实例更换后历史可能中断。本地选题库保存在浏览器的 `localStorage`。[Vercel 函数文件系统](https://vercel.com/docs/functions/runtimes)
