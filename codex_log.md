# TrendGap Radar — Codex Orchestration Log

- **Project Root**: `/Users/ilyahsiao/trend-gap-radar`
- **Target Codex Thread ID**: `01a21ce4-9f59-73e1-97d9-546f14312eb3`
- **Rollout Log**: `/Users/ilyahsiao/.codex/sessions/2026/11/27/rollout-2026-11-27T20-04-34-01a21ce4-9f59-73e1-97d9-546f14312eb3.jsonl`
- **Start Time**: 2026-11-27 20:07 CST

---

## Pre-flight (Rules 0 & 1)

- **Skill Discovery (`npx skills find` & `npx skills add`)**:
  - Installed `anthropics/skills@frontend-design` (1.2M installs)
  - Installed `anthropics/knowledge-work-plugins@data-visualization` (15.6K installs)
- **Git Initialization**: Initializing Git repo in `/Users/ilyahsiao/trend-gap-radar` with initial baseline commit before dispatching Round 1 to Codex.

---

## Round 1: Scaffolding, Multi-Source Fetchers, Gap Engine, API & Unit Tests

- **Dispatched At**: 2026-11-27 20:10 CST
- **Queued Message ID**: `01a21ce9-ad73-77f3-b731-3a4a6033a89c`
- **Baseline Rollout Lines**: 21
- **Directive Summary**:
  - Initialize Next.js (App Router, TypeScript, Tailwind CSS) + `recharts`, `lucide-react`, `vitest`.
  - Build `src/config/sources.ts` for 6 sources (HN + Ask HN, Reddit 5 subreddits w/ `.rss` fallback, Product Hunt RSS, Dev.to, V2EX, 少数派).
  - Build concurrent fetchers (`5s` timeout, graceful degradation, `sourceHealth`) + 15-min cache (`src/lib/cache.ts`).
  - Build trend clustering, velocity/sparkline model, 4-category zero-token content gap classifier (`tutorial`, `alternative`, `pain_point`, `deep_dive`), cross-region heatmap, surging keywords, and daily digest Markdown generator.
  - Expose `GET /api/radar` and write comprehensive Vitest unit tests; verify `npm test` and `npm run build`.

### Round 1 Verification & Review
- **Completed At**: 2026-11-27 20:19 CST (Rollout line 468, `task_complete`)
- **Codex Report**:
  - 7 test files / 45 tests passing (`npm test`), `npm run build` (`next build --webpack`) passing.
  - Live API test (`/api/radar?refresh=1`) returned HTTP 200 with 129 live items from Hacker News (50), Product Hunt (40), Dev.to (30), V2EX (9); Reddit returned 403/429 and 少数派 TLS timed out on local network, handled cleanly with `dataMode: "partial"` and 15-min cache hit on subsequent request.
- **Orchestrator Verification**:
  - Independently ran `npm test` (7/7 files, 45/45 tests passed in 215ms) and `npm run build` (clean production build).
  - Checked `src/lib/types.ts` and `src/lib/archive.ts`: clean TypeScript contracts, Vercel-safe disk-to-memory fallback (`archiveStorage: "memory"`).
  - **Review Notes for later polish**: Cross-platform clustering threshold had 0 merges in the live sample (will tune entity/fuzzy matching in a dedicated optimization round); Reddit/少数派 resilience can also be tuned later (e.g., alternate RSS/headers).
- **Git Commit**: Committing Round 1 baseline before dispatching Round 2 (Core UI Shell & 4 Tabs).

---

## Round 2: AIHOT-Style 3-Column Core UI, 4 Tabs, Theme, Drawer & LocalStorage Topic Vault

- **Dispatched At**: 2026-11-27 20:21 CST
- **Queued Message ID**: `01a21cf4-6f92-7632-8778-adb3fcbd7368`
- **Baseline Rollout Lines**: 468
- **Directive Summary**:
  - Follow `.agents/skills/frontend-design/SKILL.md` restraint & editorial density guidelines.
  - 3-column desktop / collapsible mobile layout, Light/Dark/System theme toggle at bottom-left, live source health switches at bottom of left sidebar.
  - Implement all 4 tabs (`精选`, `飙升榜` w/ SVG Sparklines, `缺口日报` w/ date timeline & copy Markdown, `选题库` w/ `localStorage` persistence, inline notes & `.md` export).
  - Implement AIHOT-style cards (velocity flame, gap callout box, collapsible multi-community cluster, bottom Source Dots, bookmark) + Right Top 5 / Surging Keywords rail + Slide-over Detail Drawer.
  - Add unit tests for topic vault & filtering; verify `npm test` and `npm run build`.

### Round 2 Verification & Visual Review
- **Completed At**: 2026-11-27 20:34 CST (Rollout line 917, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (9/9 files, 56/56 tests passed in 245ms) and `npm run build` (clean production build).
  - Visually inspected desktop (1440px) and mobile (390px) screenshots: crisp AIHOT-inspired density, 3-column layout, hairline borders, tabular numerals, zero horizontal overflow, clean theme switcher and source toggles.
- **Picky PM / Frontend Critique (queued for Round 4 data/UX polish)**:
  1. Raw Markdown tokens (`**bold**`) leak into V2EX card descriptions — strip Markdown formatting during text normalization.
  2. Gap classifier false-positive & template phrasing: `"比较可以"` triggered `"比较"` (`alternative`), and splicing full question titles into `《...时该看哪些指标？》` creates awkward Chinese grammar (`...相机吗时...`).
  3. Surging keywords include generic words like `think`, `down` — tighten English/Chinese stopword filtering.
- **Git Commit**: Committing Round 2 before dispatching Round 3 (Rich Data Visualizations).

---

## Round 3: Rich Data Visualizations (Recharts + Pure SVG, Light/Dark Adaptive)

- **Dispatched At**: 2026-11-27 20:36 CST
- **Queued Message ID**: `01a21d01-9276-7d20-93ec-37b2ec7c913e`
- **Baseline Rollout Lines**: 917
- **Directive Summary**:
  - Follow `.agents/skills/data-visualization/SKILL.md` + `frontend-design/SKILL.md`.
  - Mount all interactive visualizations with full Light/Dark theme adaptation and zero Recharts SSR/console warnings:
    1. 4-Quadrant Opportunity Scatter Plot (Recharts `ScatterChart`, X=Velocity, Y=Gap Density, shaded Golden Zone, click dot -> Detail Drawer).
    2. Cross-Platform Information Gap Heatmap (Overseas vs CN heat & `tempDiff` diverging scale, clean null handling, click row to filter).
    3. Gap Type Stacked Distribution Bar (click segment to filter by gap type).
    4. Interactive Bubble Word Cloud (deterministic non-overlapping SVG layout, click bubble to filter feed).
    5. Verify Sparkline & Source Dots contrast/tooltips across themes.
  - Add unit tests for chart data/layout transforms; run `npm test` and `npm run build`.

### Round 3 Verification & Visual Critique
- **Completed At**: 2026-11-27 20:48 CST (Rollout line 1363, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (12/12 files, 76/76 tests passed in 280ms) and `npm run build` (clean production build).
  - Visually inspected light mode, dark mode, bubble word cloud, and mobile screenshots: Recharts 4-quadrant scatter plot, diverging overseas-vs-CN heatmap, stacked gap distribution bar, and SVG bubble cloud all render cleanly with crisp Light/Dark adaptation and zero console/hydration errors.
- **Picky PM / Senior Frontend Critique (Dispatched as Round 4)**:
  1. **Golden Zone & Velocity Calibration**: Live scatter plot had `0 个黄金选题` (velocity compressed to 5–40 for gap items) and top HN stories on 飙升榜 all showed `↘ 回落`. Needs percentile/log velocity calibration + discussion-heat boost for `gapScore` + realistic `surging/rising/steady/cooling` classification.
  2. **Text Cleaning & Gap Classifier Quality**: Raw `**bold**` Markdown leaks in V2EX card summaries; `痛点吐槽` detected 0/129 items; `"比较可以"` falsely triggered `alternative`; `gapReason` templates produced awkward Chinese (`...相机吗时...`).
  3. **Bubble Word Cloud Polish**: Generic words (`think`, `down`) appear; bubble color ramp looks nearly monochromatic; `"programming"` label touches bubble border. Expand stopword filter, extract 10–14 topical EN/ZH keywords, enhance velocity color ramp & text padding.
  4. **Cross-Platform Clustering & Fetcher Resilience**: Improve entity-aware clustering recall without over-merging; add `old.reddit.com` RSS fallback for Reddit.
- **Git Commit**: Committing Round 3 milestone before dispatching Round 4.

---

## Round 4: Data Cleaning, Gap Accuracy, Velocity/Golden Zone Calibration & Bubble Cloud Polish

- **Dispatched At**: 2026-11-27 20:50 CST
- **Queued Message ID**: `01a21d0e-ced9-7af0-9bd4-8c36b5f4c2da`
- **Baseline Rollout Lines**: 1363
- **Directive Summary**:
  1. Strip raw Markdown syntax (`**`, `#`, `[text](url)`, backticks, HTML) from normalized descriptions.
  2. Fix gap classifier false-positives (`比较可以` != `alternative`), boost `pain_point` recall, refine natural Chinese `gapReason` templates, calibrate `gapScore` with discussion heat.
  3. Normalize `velocityScore` per-platform scale so high-heat gaps land in Golden Zone (`X>=50, Y>=55`); calibrate `trendStatus` & sparkline curves.
  4. Expand EN/ZH stopwords in `keywords.ts`, extract 10–14 topical terms, enhance multi-step velocity color ramp & text padding in SVG bubble cloud.
  5. Add `old.reddit.com` RSS secondary fallback within 5s timeout.
  6. Update Vitest unit tests, verify `npm test`, `npm run build`, and live metrics.

### Round 4 Verification & Results
- **Completed At**: 2026-11-27 21:04 CST (Rollout line 1888, `task_complete`)
- **Before / After on Identical 129-item Snapshot**:
  - Golden Zone topics (`velocity >= 50 && gap >= 55`): `0` -> **6**
  - Gap breakdown: `求教程` 8->9, `求平替对比` 8->6 (removed `比较可以` false positive), `痛点吐槽` 0->3 (HN hard drive pricing -> 83), `深度科普` 7->7
  - Trend statuses: 8 飙升 / 21 上升 / 83 平稳 / 17 回落 (previously all cooling)
  - Surging keywords: 8 -> **14** high-signal multi-platform terms (`ai`, `agent`, `claude`, `google`, `gemini`, `chatgpt`, `codex`, `mcp`, `编程语言`, `android`, `ios`, `linux`, `browser`, `ml`) with multi-step velocity color ramp and clean mobile layout.
- **Orchestrator Verification**:
  - Independently ran `npm test` (14/14 files, 144/144 tests passed in 442ms) and `npm run build` (clean production build).
  - Visually verified Round 4 light/dark/mobile bubble cloud screenshots.
- **Git Commit**: Committing Round 4, then running independent built-in browser E2E verification & checking Vercel deployment readiness.

### Local Live Check & Environment Notes
- Verified local production server (`next start -p 3099`) and `/api/radar` response (`topics` payload, Golden Zone scoring confirmed on live V2EX topic `velocity=75, gap=73`).
- Built-in `webview_browser` subagent returned `ISOLATED_WORLD_UNAVAILABLE` on this host (Electron isolated world unavailable); visual E2E checks continue to rely on Codex's real Chrome verification + our direct screenshot inspection.
- Vercel CLI is not yet installed/authenticated on this Mac (`~/.vercel` absent); will prepare `vercel.json` / serverless route config in Round 5 and ask user to authenticate Vercel when they ask for progress or are ready to publish.

---

## Round 5: Cross-Platform Entity-Aware Clustering (TrendRadar/AIHOT Style), Creator Pitch Copy, Keyboard Shortcuts & Vercel Readiness

- **Dispatched At**: 2026-11-27 21:08 CST
- **Baseline Rollout Lines**: 1888
- **Directive Summary**:
  1. Build bilingual entity/concept alias map (`src/lib/engine/aliases.ts`) and two-tier cross-platform clustering so real live stories across HN/PH/Dev.to/V2EX genuinely cluster into 「另外 X 个社区也在讨论」 + multi-color Source Dots (bounded max cluster size, no over-merging generic `ai`).
  2. Add one-click 「复制选题」 (Copy Creator Pitch Markdown) on cards & Detail Drawer + keyboard shortcuts (`/`, `1-4`, `Esc`) with subtle hint.
  3. Add Vercel serverless readiness (`maxDuration`, `dynamic = "force-dynamic"`, clean SEO/OG metadata in `layout.tsx`, `README.md` with Vercel deploy instructions).
  4. Update Vitest tests, verify `npm test`, `npm run build`, and live cross-platform cluster count in Chrome.

### Round 5 Verification & Visual Review
- **Completed At**: 2026-11-27 21:22 CST (Rollout line 2429, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (16/16 files, 176/176 tests passed in 470ms) and `npm run build` (clean production build).
  - Inspected `docs/images/community-resonance.png` and `public/share-card.png`: 3 genuine cross-platform clusters (`Claude Code` across HN+Dev.to+PH, `MCP` across HN+Dev.to, `Codex` across V2EX+HN), clean expanded accordion + 3-dot resonance indicator + copy/bookmark actions + crisp OG share card.
- **Picky PM Critique (Dispatched as Round 6)**:
  1. `Ask HN: Is Claude Code nerfing AI and agent-harness projects?` scored 0 gap despite being a textbook `Ask HN` + product regression (`nerfing`) pain point — expand `Ask HN` & regression/rate-limit/paywall signals in `gaps.ts`.
  2. Add 1-click `黄金选题` and `跨平台共振` filter pills + compact sort selector (`综合` / `流速` / `缺口分` / `最新`) in `精选`.
  3. Add URL tab persistence (`?tab=...`) + structured 3-bullet zero-token "建议内容大纲" inside Detail Drawer and copied Markdown pitch.
- **Git Commit**: Committing Round 5 before dispatching Round 6.

---

## Round 6: Ask HN / Regression Pain Signals, Golden & Resonance Filters, Sort Controls, Drawer Outline & URL Tab Persistence

- **Dispatched At**: 2026-11-27 21:24 CST
- **Queued Message ID**: `01a21d2d-594c-7630-8ef2-fe74ab16c0e2`
- **Baseline Rollout Lines**: 2429
- **Directive Summary**:
  1. Add product-degradation/restriction pain signals (`nerf/nerfing/degrade/downgrade/regression/rate limit/paywall/降智/限流/阉割`) + `Ask HN:` question weighting.
  2. Add 1-click `黄金选题` and `跨平台共振` filter pills (with live counts) + compact sort selector (`综合` / `按流速` / `按缺口分` / `按最新`).
  3. Add 3-bullet zero-token "建议内容大纲" in Detail Drawer and copied Markdown pitch + lightweight `?tab=...` URL persistence via `replaceState`.
  4. Update Vitest unit tests, verify `npm test`, `npm run build`, and Chrome interactive checks.

### Round 6 Verification & Visual Review
- **Completed At**: 2026-11-27 21:33 CST (Rollout line 2713, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (17/17 files, 221/221 tests passed in 502ms) and `npm run build` (clean production build).
  - Inspected `docs/images/community-resonance.png` and `docs/images/content-outline.png`: `Ask HN: Is Claude Code nerfing...` now scores `痛点吐槽 76`, shows 3-platform resonance, crisp 3-bullet creator outline, `黄金选题`/`跨平台共振` filter pills + sort dropdown, and `?tab=` URL persistence.
- **Git Commit**: Committing Round 6 milestone before inspecting drawer details & launching Round 7 polish.

---

## Round 7: CN Coverage Boost (V2EX Hot+Latest), TrendRadar Watchlist Radar & Topic Vault Status Workflow

- **Dispatched At**: 2026-11-27 21:34 CST
- **Queued Message ID**: `01a21d37-53ad-71f3-be60-454053bd2b69`
- **Baseline Rollout Lines**: 2713
- **Directive Summary**:
  1. Enhance V2EX fetcher to concurrently fetch `hot.json` + `latest.json` (deduplicated, within 5s timeout, ~25–30 high-signal CN topics) to enrich Overseas vs CN heatmap & cross-language resonance.
  2. Add TrendRadar-inspired `localStorage` Custom Watchlist ("关注词雷达") in right rail (add/delete up to 12 watchwords, live match counts, click to filter, "仅看命中关注词" toggle).
  3. Upgrade Topic Vault (`选题库`) with workflow status tags (`待写` / `起稿中` / `已发布`), status filter, and one-click "复制 Markdown" grouped by status with notes & outlines.
  4. Add Vitest unit tests, verify `npm test`, `npm run build`, live CN heatmap improvement, and Chrome desktop/mobile verification.

### Round 7 Verification & Results
- **Completed At**: 2026-11-27 21:42 CST (Rollout line 3027, `task_complete`)
- **Live Snapshot Impact**:
  - Total raw items: `129` -> **150**; CN discussions: `9` -> **30** (V2EX `hot.json` + `latest.json` concurrent fetch in 818ms).
  - Overseas + CN dual-coverage heatmap domains: `3/7` -> **6/7** (added 开发技术, 效率工具, 商业创业).
  - CN-inclusive cross-platform resonance clusters: `1` -> **2**.
  - Added TrendRadar-style `localStorage` Custom Watchlist ("关注词雷达") + Topic Vault workflow statuses (`待写` / `起稿中` / `已发布`) + copy-all Markdown grouped by status.
- **Orchestrator Verification**:
  - Independently ran `npm test` (18/18 files, 239/239 tests passed in 490ms) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 7 before dispatching Round 8 (Instant SWR Client Cache, Daily Digest Download & KPI Strip, `/api/health`).

---

## Round 8: Client-Side SWR Instant Paint Cache, Daily Digest Download & Summary Strip, and `/api/health`

- **Dispatched At**: 2026-11-27 21:44 CST
- **Queued Message ID**: `01a21d40-7248-71a3-8adc-4f295da08d1b`
- **Baseline Rollout Lines**: 3027
- **Directive Summary**:
  1. Add versioned `localStorage` SWR client snapshot cache (`useEffect`-hydrated, zero SSR mismatch, quota-safe) for 0ms repeat-visit paint with subtle background sync state and offline fallback.
  2. Add Daily Digest compact KPI summary strip + `.md` download (`trendgap-digest-YYYY-MM-DD.md`).
  3. Add lightweight `GET /api/health` endpoint (no external fetches, returns configured sources & warm cache metadata).
  4. Add Vitest unit tests, verify `npm test`, `npm run build`, `/api/health`, and Chrome zero-hydration-error reload.

### Round 8 Verification & Results
- **Completed At**: 2026-11-27 21:53 CST (Rollout line 3373, `task_complete`)
- **Highlights**:
  - Client SWR `localStorage` snapshot renders 146 cached topics in **21ms** on reload before `/api/radar` responds, with zero React hydration warnings and full offline resilience.
  - Daily Digest now shows deduplicated KPI strip (12 gaps, 6 golden topics, 3 platforms) + `.md` download (`trendgap-digest-2026-11-27.md`, SHA-256 verified against copy output).
  - `GET /api/health` returns HTTP 200 with `configuredSources: 6` and warm/cold cache metadata.
- **Orchestrator Verification**:
  - Independently ran `npm test` (21/21 files, 262/262 tests passed in 552ms) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 8 before dispatching Round 9 (Source Health Diagnostics, LocalStorage JSON Backup/Restore, Search/Watchword Highlighting & Back-to-Top).

---

## Round 9: Source Health Diagnostics, LocalStorage JSON Backup/Restore, Safe Search/Watchword Highlight & Back-to-Top

- **Dispatched At**: 2026-11-27 21:55 CST
- **Queued Message ID**: `01a21d49-c75e-71f3-9358-d6ada9cd5efe`
- **Baseline Rollout Lines**: 3373
- **Directive Summary**:
  1. Add source latency/error diagnostics in left sidebar + 1-click "重试刷新" inside degraded notice banner.
  2. Add versioned JSON backup/import (`trendgap-backup-YYYY-MM-DD.json`) in Topic Vault covering both `savedTopics` and `watchwords` with strict schema validation and lossless merge deduplication.
  3. Add safe `<mark>` text highlighting (no `dangerouslySetInnerHTML`) for active search/surging-keyword/watchword matches in cards + minimal "回到顶部" button after 600px scroll (`prefers-reduced-motion` aware).
  4. Add Vitest unit tests, verify `npm test`, `npm run build`, and Chrome checks.

### Round 9 Verification & Results
- **Completed At**: 2026-11-27 22:04 CST (Rollout line 3698, `task_complete`)
- **Highlights**:
  - Source diagnostics tooltips (latency, item count, error reason) + 1-click "重试刷新" inside degraded notice bar.
  - Lossless versioned JSON backup/import (`trendgap-backup-YYYY-MM-DD.json`) with conflict resolution, idempotent re-import, and strict invalid-file rejection.
  - Safe `<mark>` search & watchword highlighting (contrast verified: 12.64:1 light, 9.37:1 dark) + `prefers-reduced-motion` back-to-top button at >600px scroll.
- **Orchestrator Verification**:
  - Independently ran `npm test` (24/24 files, 298/298 tests passed in 629ms) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 9 before dispatching Round 10 (RSS 2.0 Output Endpoint `GET /api/rss` + Visibility-Aware Auto-Refresh).

---

## Round 10: Standard RSS 2.0 Subscription Feed (`GET /api/rss`) & Visibility-Aware Auto-Refresh

- **Dispatched At**: 2026-11-27 22:06 CST
- **Queued Message ID**: `01a21d54-68de-73f0-a7fa-15e7470217c1`
- **Baseline Rollout Lines**: 3698
- **Directive Summary**:
  1. Add `GET /api/rss` (`application/rss+xml; charset=utf-8`, `mode=gaps|all`, reuses 15-min cache, XML-escaped, round-trip verified with `rss.ts` parser) + `<link rel="alternate" type="application/rss+xml" href="/api/rss" />` + 1-click "RSS 订阅" copy button in Daily Digest.
  2. Add `localStorage`-persisted 15-min Auto-Refresh toggle in left sidebar that pauses when `document.hidden` and catches up when tab returns to foreground.
  3. Add Vitest unit tests, verify `npm test`, `npm run build`, and live `/api/rss` XML output.

### Round 10 Verification & Results
- **Completed At**: 2026-11-27 22:14 CST (Rollout line 3990, `task_complete`)
- **Highlights**:
  - Added standard RSS 2.0 subscription endpoint `GET /api/rss` (`?mode=gaps|all`, XML-escaped, single-flight shared 15-min cache with `/api/radar`, round-trip verified with `parseFeed`), `<link rel="alternate" type="application/rss+xml">` auto-discovery, and 1-click "RSS 订阅" copy button in Daily Digest.
  - Added visibility-aware 15-min Auto-Refresh toggle in left sidebar (default off, persisted in `localStorage`, 0 background requests when hidden, 1 catch-up fetch on foreground return).
- **Orchestrator Verification**:
  - Independently ran `npm test` (27/27 files, 322/322 tests passed in 635ms) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 10 milestone, then testing Vercel public HTTPS deployment.

### Live Vercel Cloud Deployment Verification
- **Public HTTPS URL**: `https://prompt-ocarina-o0qe0wu.tmp.now` (anonymous temporary deployment; user can claim permanently via `https://vercel.com/claim-deployment?code=e22e818b-5dac-4ffa-b37d-9aa89ac83090` or run `vercel login && vercel --prod --yes`).
- **Endpoint Checks**:
  - `GET /`: HTTP 200
  - `GET /api/health`: HTTP 200 (`configuredSources: 6`)
  - `GET /api/rss`: HTTP 200 (`application/rss+xml; charset=utf-8`, `x-radar-cache: hit`)
  - `GET /api/radar`: HTTP 200 — **5/6 live sources succeeded** (`hackernews` 50 items / 390ms, `producthunt` 40 / 216ms, `devto` 30 / 394ms, `v2ex` 30 / 454ms, `sspai` 10 / 1272ms) → **160 items / 155 topics / 6 Golden Zone / 4 Cross-Platform Resonance clusters (2 EN+ZH)**!
- **Cloud-Discovered Issues (Dispatched as Round 11)**:
  1. `old.reddit.com` RSS returned HTTP 404 on Vercel (likely URL format issue) and Reddit blocks datacenter IPs with 403/429 — fix URL & add zero-key public fallback (`api.pullpush.io` or verified Reddit RSS endpoint) so Reddit can work cleanly on Vercel cloud!
  2. Add `.vercelignore` to eliminate `WARNING: You should not upload the .next directory` during Vercel CLI deploys.

---

## Round 11: `.vercelignore` Cleanup & Reddit Cloud Fallback (`old.reddit.com/hot.rss` + PullPush Mirror)

- **Dispatched At**: 2026-11-27 22:19 CST
- **Queued Message ID**: `01a21d5f-e3f2-73e3-9d6d-ae8f963d38d1`
- **Baseline Rollout Lines**: 3990
- **Directive Summary**:
  1. Add `.vercelignore` to eliminate `.next` upload warning and keep Vercel deploy bundle lean.
  2. Fix `old.reddit.com` RSS URL (`/hot.rss?limit=20`) and add zero-key `api.pullpush.io` fallback for Vercel datacenter IPs within the strict 5s timeout budget.
  3. Add Vitest unit tests for PullPush fallback & malformed payload resilience; verify `npm test` and `npm run build`.

### Round 11 Verification & Results
- **Completed At**: 2026-11-27 22:26 CST (Rollout line 4385, `task_complete`)
- **Highlights**:
  - Added `.vercelignore` + `next.config.mjs` (`outputFileTracingExcludes` removing `.radar-data` from serverless function bundles; lean 79-file 470KB deploy bundle).
  - Fixed `old.reddit.com/r/<name>/hot.rss?limit=20` and added 4th-tier PullPush zero-key mirror fallback within the shared 5s deadline, plus degraded mirror notice in source diagnostics.
- **Orchestrator Verification**:
  - Independently ran `npm test` (27/27 files, 329/329 tests passed in 753ms) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 11 and redeploying to Vercel to verify zero upload warnings and live Reddit cloud fetching.

### Live Vercel Redeploy Audit (Post-Round 11)
- **URL**: `https://rushing-zither-d73sin4.tmp.now` (5/6 live sources OK in ~1.27s; Reddit returns 403/429/404 across all 4 tiers from AWS/Vercel datacenter IPs and fails fast in 602ms — stop-loss applied per Rule 6).
- **Live Cloud Data Quality Findings (Dispatched as Round 12)**:
  1. `sspai` (少数派) RSS articles all scored `velocityScore = 1–4` because RSS feeds lack `points`/`comments` — need dedicated RSS freshness + feed-rank velocity curve for RSS-only sources (`sspai`, `producthunt`).
  2. Real `sspai` gap misclassifications caught on live cloud data:
     - `App+1｜Agora：开源、易用、好用...` falsely matched `pain_point (44)`
     - `论文作图不求人，用 ChatGPT 和 Keynote 免费搞定机理图` missed `tutorial` (`0`)
     - `App+1｜Yab：...给舍不得 Arc 的你` matched `tutorial` instead of `alternative`

---

## Round 12: RSS Editorial Velocity Calibration (`sspai`/`producthunt`) & Real `sspai` Gap Classifier Fixes

- **Dispatched At**: 2026-11-27 22:29 CST
- **Baseline Rollout Lines**: 4385
- **Directive Summary**:
  1. Calibrate velocity scoring for RSS-only sources without `points`/`comments` (`sspai`, `producthunt`) using feed rank & recency freshness (realistic 25–65 band for fresh top items instead of 1–4).
  2. Fix the 3 real `sspai` cloud regression cases (`Agora` not `pain_point`, `论文作图不求人` -> `tutorial`, `给舍不得 Arc 的你` -> `alternative`).
  3. Add Vitest regression tests; verify `npm test` and `npm run build`.

### Round 12 Verification & Results
- **Completed At**: 2026-11-27 22:34 CST (Rollout line 4621, `task_complete`)
- **Highlights**:
  - Calibrated RSS-only (`sspai`, `producthunt`) velocity & heatmap heat using original `feedRank` + recency decay (Rank 1: 62 -> 47 @ 12h -> 36 @ 24h -> 20 @ 48h).
  - Fixed all 3 live `sspai` cloud regressions with zero unintended side effects across the other 152 topics (`Agora` -> None, `论文作图不求人` -> `tutorial 62`, `Yab 给舍不得 Arc 的你` -> `alternative 62`).
- **Orchestrator Verification**:
  - Independently ran `npm test` (27/27 files, 356/356 tests passed in 578ms) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 12 and redeploying to Vercel to verify live `sspai` RSS velocity & classification.

### Live Vercel Cloud Verification (Post-Round 12)
- Redeployed `https://rushing-zither-d73sin4.tmp.now`:
  - `sspai` live velocities jumped from `1–4` to **`13–54`** (top article `vel=54`, 3 fresh articles `42–54`).
  - All 3 `sspai` gap regressions confirmed live on cloud (`Agora` -> None, `论文作图不求人` -> `tutorial 62`, `Yab` -> `alternative 62`).

---

## Round 13: Source Region Presets, Vim-Style Feed Navigation (`j`/`k`/`Enter`/`s`/`c`) & `?` Shortcut Help Sheet

- **Dispatched At**: 2026-11-27 22:37 CST
- **Baseline Rollout Lines**: 4621
- **Directive Summary**:
  1. Add compact 1-click source presets (`全部` / `海外` / `中文`) in left sidebar Source Monitor header.
  2. Add keyboard-first intelligence reader navigation on `精选` & `飙升榜` (`j`/`k` move active topic cursor with subtle outline + scroll-into-view, `Enter` open Detail Drawer, `s` toggle bookmark, `c` copy topic Markdown) while safely ignoring inputs/textareas/modifiers.
  3. Add minimal `?` keyboard shortcut help dialog (and subtle `?` trigger at bottom-left) so power-user shortcuts are discoverable without cluttering the UI.
  4. Add Vitest unit tests, verify `npm test`, `npm run build`, and Chrome keyboard navigation & accessibility.

### Round 13 Verification & Visual Critique
- **Completed At**: 2026-11-27 23:13 CST (Rollout line 5089, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (28/28 files, 369/369 tests passed in 614ms) and `npm run build` (clean production build).
  - Visually inspected `desktop-light.png` and `mobile-help.png`: Shortcut Help dialog, region presets (`全选`/`海外`/`中文`), and 4-category stacked gap bar (`求教程 9 · 求平替对比 6 · 痛点吐槽 6 · 深度科普 7`) look crisp.
- **Picky Frontend Critique (Dispatched as Round 14)**:
  1. In left sidebar top status row (`desktop-light.png`), `缓存命中` wraps mid-word (`缓存命` / `中`) because the `自动` toggle + refresh icon squeeze it horizontally — reorganize into a clean non-wrapping two-row status block or compact layout.
  2. When `j`/`k` moves keyboard focus onto a card, the bright orange focus box hugs only the `<h2>` text inside the card instead of highlighting the card cleanly as a unified unit — refine focus/active styling on `.feed-card` & `.ranking-row` for sleek keyboard scanning.
- **Git Commit**: Committing Round 13 before dispatching Round 14.

---

## Round 14: Left Sidebar Status Row No-Wrap Polish & Unified Card-Level Keyboard Focus

- **Dispatched At**: 2026-11-27 23:14 CST
- **Queued Message ID**: `01a21d92-82b9-7263-ae94-dc454fcd4171`
- **Baseline Rollout Lines**: 5089
- **Directive Summary**:
  1. Fix mid-word wrapping of `缓存命中` in the 228px left sidebar top status block (clean two-row or nowrap layout across all sync states).
  2. Unify `j`/`k` keyboard focus highlight at the full `.feed-card` / `.ranking-row` level instead of a tight inner orange box around `<h2>`.
  3. Verify `npm test`, `npm run build`, and Chrome light/dark screenshots.

### Round 14 Verification & Visual Review
- **Completed At**: 2026-11-27 23:19 CST (Rollout line 5269, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (28/28 files, 369/369 tests passed in 624ms) and `npm run build` (clean production build).
  - Visually inspected `sidebar-light.png`, `card-light.png`, `card-dark.png`: zero mid-word wrapping in left sidebar across all 11 status strings, and sleek unified card-level keyboard focus in both Light and Dark modes.
- **Git Commit**: Committing Round 14 and redeploying to Vercel public HTTPS preview.

---

## Round 15: Client-Side Incremental Delta Tracking (`新` / `↑ +N` Velocity Delta) & Digest Export Parity

- **Dispatched At**: 2026-11-27 23:22 CST
- **Baseline Rollout Lines**: 5269
- **Directive Summary**:
  1. Add lightweight `localStorage` delta tracker (`src/lib/client/deltas.ts`, capped 400 entries / 48h TTL) comparing current topics against previous visit baseline: show crisp restrained `新` badge (only when a prior baseline exists — never spam on first visit) and `↑ +N` badge (when `velocityScore` jumped by >= 5) on `精选` cards and `飙升榜` rows, plus optional `新上榜` filter pill when new topics exist.
  2. Sync `缺口日报` KPI summary line (收录缺口数 / 黄金选题数 / 覆盖平台数) into exported & copied Markdown for 100% UI-to-Markdown parity.
  3. Add Vitest unit tests, verify `npm test`, `npm run build`, and Chrome light/dark checks.

### Round 15 Verification & Results
- **Completed At**: 2026-11-27 23:30 CST (Rollout line 5603, `task_complete`)
- **Highlights**:
  - Client-side `localStorage` delta tracking (`deltas.ts`, capped 400 entries / 48h TTL): silent baseline on first visit, `新` badge on new topics, `↑ +N` on velocity increase >= 5, dynamic `新上榜 (N)` filter pill.
  - 100% UI-to-Markdown parity on `缺口日报` (KPI summary strip synced to both clipboard copy & `.md` download, SHA-256 matched).
- **Orchestrator Verification**:
  - Independently ran `npm test` (29/29 files, 383/383 tests passed in 651ms) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 15 and refreshing Vercel public HTTPS preview.

---

## Round 16: Detail Drawer Workflow Status Control & Ranking Table Column Sorting

- **Dispatched At**: 2026-11-27 23:32 CST
- **Baseline Rollout Lines**: 5603
- **Directive Summary**:
  1. Add compact 3-state creator status selector (`待写` / `起稿中` / `已发布`) directly inside Detail Drawer's `我的选题` section (synced immediately with `localStorage` & `选题库`).
  2. Add clickable column-header sorting on `飙升榜` (`覆盖平台` / `热度` / `流速`, default `流速` desc) with crisp sort indicator & keyboard accessibility, synced with `j`/`k` cursor order.
  3. Add Vitest unit tests, verify `npm test`, `npm run build`, and Chrome light/dark/mobile checks.

### Round 16 Verification & Results
- **Completed At**: 2026-11-27 23:39 CST (Rollout line 5901, `task_complete`)
- **Highlights**:
  - Detail Drawer now includes 3-state creator status switcher (`待写` / `起稿中` / `已发布`) synced immediately with `localStorage` & `选题库`.
  - `飙升榜` now supports 6-way column sorting (`覆盖平台` / `热度` / `流速`, asc/desc, deterministic tie-breakers, `aria-sort`, 390px mobile sort buttons) synced with `j`/`k` keyboard cursor.
- **Orchestrator Verification**:
  - Independently ran `npm test` (30/30 files, 397/397 tests passed in 702ms) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 16 before dispatching Round 17.

---

## Round 17: Topic Vault Full-Text Search & Highlight + Safe Inline Two-Step Clear Published

- **Dispatched At**: 2026-11-27 23:41 CST
- **Queued Message ID**: `01a21daa-f4dd-71e0-ad87-a887e0e8b21b`
- **Baseline Rollout Lines**: 5901
- **Directive Summary**:
  1. Add instant full-text search box in `选题库` (searches title, gapReason, personal notes; `/` focuses search; safe `<mark>` highlighting; composes with status & gap type filters + 1-click reset).
  2. Add safe inline two-step "清理已发布 (N)" bulk action (no `window.confirm`, removes only `published` items while preserving `todo`/`drafting`).
  3. Add Vitest unit tests (surpassing 400+ tests), verify `npm test`, `npm run build`, and Chrome checks.

### Round 17 Verification & Results
- **Completed At**: 2026-11-27 23:48 CST (Rollout line 6138, `task_complete`)
- **Highlights**:
  - `选题库` full-text search (title/gapReason/notes, NFKC full-width tolerant, deferred re-filter during inline note edit, `/` shortcut focus, safe `<mark>` highlight) composed cleanly with status & gap type filters.
  - Safe inline two-step "清理已发布" with out-of-filter count warning and cross-tab confirmation invalidation.
- **Orchestrator Verification**:
  - Independently ran `npm test` (32/32 files, 411/411 tests passed in 717ms) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 17 before dispatching Round 18.

---

## Round 18: Cross-Tab Saved Status Badges (`精选`/`飙升榜`/`缺口日报`) & Collapsible Digest Groups

- **Dispatched At**: 2026-11-27 23:49 CST
- **Queued Message ID**: `01a21db2-dd1a-7523-8775-2833191afbf6`
- **Baseline Rollout Lines**: 6138
- **Directive Summary**:
  1. Surface saved creator workflow status (`待写` / `起稿中` / `已发布`) consistently across `精选` cards, `飙升榜` rows, and `缺口日报` items (plus 1-click bookmark on digest cards) with real-time sync.
  2. Add collapsible section headers for the 4 gap categories in `缺口日报` with per-group saved counts.
  3. Add Vitest unit tests, verify `npm test`, `npm run build`, and Chrome light/dark/mobile checks.

### Round 18 Verification & Results
- **Completed At**: 2026-11-27 23:57 CST (Rollout line 6400, `task_complete`)
- **Highlights**:
  - Cross-tab creator workflow status (`待写` / `起稿中` / `已发布`) now synced live across `精选`, `飙升榜`, `缺口日报`, and `选题库`.
  - Collapsible 4-category gap groups in `缺口日报` with per-group saved counts and 1-click bookmarking.
- **Orchestrator Verification**:
  - Independently ran `npm test` (34/34 files, 421/421 tests passed in 810ms) and `npm run build` (clean production build).
  - **Caught React 19 Warning in `npm test` stderr**: SVG `<title>` elements in `feed.tsx` / `digest.tsx` pass multi-child JSX arrays instead of a single template string — queued for immediate cleanup in Round 19!
- **Git Commit**: Committing Round 18 before dispatching Round 19.

---

## Round 19: Zero React 19 `<title>` Warnings, Clickable Golden Zone Badge, Heatmap Tooltips & Hide-Published Toggle

- **Dispatched At**: 2026-11-27 23:59 CST
- **Queued Message ID**: `01a21dbb-827d-7790-8c79-3fa9df644db1`
- **Baseline Rollout Lines**: 6400
- **Directive Summary**:
  1. Convert all SVG `<title>` multi-child JSX to single template strings (`<title>{`...`}</title>`) across `src/components/radar/` for 0 stderr React 19 warnings in `npm test`.
  2. Make the scatter plot's `N 个黄金选题` header badge a clickable toggle synced with the `黄金选题` filter, and add editorial differential explanations on heatmap rows.
  3. Add `localStorage`-persisted `隐藏已发布` toggle on `精选` & `飙升榜` (visible only when >= 1 published topic exists).
  4. Add Vitest unit tests, verify `npm test` (0 stderr warnings), `npm run build`, and Chrome checks.

### Round 19 Verification & Results
- **Completed At**: 2026-11-28 00:06 CST (Rollout line 6666, `task_complete`)
- **Highlights**:
  - Eliminated all React 19 SVG `<title>` warnings & fixed empty SVG tooltip rendering (`vitest_stderr_bytes = 0`, 0 dev-mode console warnings/errors in Chrome).
  - Clickable Golden Zone count toggle in Scatter Plot synced with `精选` filter + editorial temperature differential tooltips on Heatmap rows.
  - `localStorage`-persisted `隐藏已发布` toggle synced across `精选`, `飙升榜`, insight charts, and cross-tab updates.
- **Orchestrator Verification**:
  - Independently ran `npm test` (37/37 files, 436/436 tests passed, `stderr = 0 bytes`) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 19 before dispatching Round 20.

---

## Round 20: Public Security Hardening (URL Protocol Whitelist & Security Headers), Actionable Empty State & README Sync

- **Dispatched At**: 2026-11-28 00:08 CST
- **Queued Message ID**: `01a21dc3-bc9c-7d03-b676-3f3f7846a0dd`
- **Baseline Rollout Lines**: 6666
- **Directive Summary**:
  1. Audit & enforce strict `http:`/`https:` URL protocol whitelist across backup import, snapshot validation, fetchers, and external link rendering (reject `javascript:`/`data:`/`vbscript:`).
  2. Add global security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`) across app & API routes.
  3. Upgrade `选题库` empty state with actionable CTAs ("去精选页看黄金选题" + "导入 JSON 备份").
  4. Sync `README.md` with full feature set & deployment guide; verify `npm test` (0 stderr), `npm run build`, and Chrome checks.

### Round 20 Verification & Results
- **Completed At**: 2026-11-28 00:14 CST (Rollout line 6931, `task_complete`)
- **Highlights**:
  - Enforced strict `http:`/`https:` URL whitelist across fetchers, backup import (atomic whole-file rejection pointing to exact failing index), snapshot validation, archives, and external link rendering (`discussion-link.tsx`).
  - Added global security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`) verified on `/api/radar`, `/api/rss`, `/api/health`.
  - Upgraded `选题库` empty state with actionable CTAs ("去精选页看黄金选题" + "导入 JSON 备份") and synced `README.md`.
- **Orchestrator Verification**:
  - Independently ran `npm test` (39/39 files, 465/465 tests passed, `stderr = 0 bytes`) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 20 before dispatching Round 21.

---

## Round 21: Parameterized Filtered RSS 2.0 Feeds (`?gap=...&region=...&q=...`) & Dynamic UI Copy Links

- **Dispatched At**: 2026-11-28 00:16 CST
- **Queued Message ID**: `01a21dca-d999-7972-b912-79679eb46bba`
- **Baseline Rollout Lines**: 6931
- **Directive Summary**:
  1. Extend `GET /api/rss` with optional `?gap=tutorial|alternative|pain_point|deep_dive`, `?region=overseas|cn`, and `?q=<keyword>` filtering (reusing single-flight 15m cache, XML-escaped dynamic `<title>` & `<atom:link rel="self">`, tolerant of invalid params).
  2. Wire dynamic RSS copy URLs in `缺口日报` (includes `?gap=...` when filtered) and `关注词雷达` (subtle copy RSS button when a specific watchword is selected).
  3. Update `README.md`, add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome checks.

### Round 21 Verification & Results
- **Completed At**: 2026-11-28 00:24 CST (Rollout line 7251, `task_complete`)
- **Highlights**:
  - Parameterized RSS 2.0 subscription feeds (`?gap=tutorial|alternative|pain_point|deep_dive`, `?region=overseas|cn`, `?q=<keyword>`, single-flight 15m cache, XML-escaped dynamic `<title>` & `<atom:link rel="self">`, verified with `C++ & AI`).
  - Dynamic RSS copy buttons in `缺口日报` (includes `?gap=...` when filtered) and `关注词雷达` (copies `/api/rss?mode=all&q=...`).
- **Orchestrator Verification**:
  - Independently ran `npm test` (41/41 files, 483/483 tests passed, `stderr = 0 bytes`) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 21 before dispatching Round 22.

---

## Round 22: Unified Multi-Word NFKC Search & Multi-Term Highlight + Daily Digest Quick Social Briefing Copy

- **Dispatched At**: 2026-11-28 00:26 CST
- **Queued Message ID**: `01a21dd4-5f31-75c3-a908-519790ed3361`
- **Baseline Rollout Lines**: 7251
- **Directive Summary**:
  1. Unify multi-word space-separated AND search + NFKC full-width normalization + multi-term `<mark>` highlighting on `精选` & `飙升榜` (matching `选题库` and `/api/rss`).
  2. Add compact 1-click "复制速报" (plain-text social briefing for WeChat/Jike/X: date, #1 trend, Top 3 gaps + 1-line angles, source summary) in `缺口日报`.
  3. Add Vitest unit tests (crossing 500+ total tests!), verify `npm test` (0 stderr), `npm run build`, and Chrome checks.

### Round 22 Verification & Results
- **Completed At**: 2026-11-28 00:35 CST (Rollout line 7568, `task_complete`)
- **Highlights**:
  - Surpassed **513/513 unit tests** (41 test files, `stderr = 0 bytes`).
  - Unified multi-word space-separated AND search + NFKC full-width normalization + multi-term `<mark>` highlighting across `精选`, `飙升榜`, `选题库`, and `/api/rss`.
  - Added 1-click "复制速报" plain-text social briefing in `缺口日报` (respects active date, sources, and gap filter; smartly extracts actionable sentence from gapReason).
- **Orchestrator Verification**:
  - Independently ran `npm test` (41/41 files, 513/513 tests passed, `stderr = 0 bytes`) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 22 before dispatching Round 23.

---

## Round 23: Topic Vault Progress Overview Strip & Multi-Criterion Sorting

- **Dispatched At**: 2026-11-28 00:37 CST
- **Queued Message ID**: `01a21dde-26d1-7593-bfef-34f7fd5fd794`
- **Baseline Rollout Lines**: 7568
- **Directive Summary**:
  1. Add restrained editorial progress summary strip in `选题库` (`总收藏 / 待写 / 起稿中 / 已发布 / 含备注` + slim 3-segment status progress bar).
  2. Add compact sorting selector (`最近更新` / `按缺口分` / `按流速`) with deterministic tie-breakers and WYSIWYG ordering inside exported `.md` groups.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome checks.

### Round 23 Verification & Visual Review
- **Completed At**: 2026-11-28 00:42 CST (Rollout line 7838, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (41/41 files, 526/526 tests passed, `stderr = 0 bytes`) and `npm run build` (clean production build).
  - Visually inspected `mobile-light.png` & `mobile-dark.png`: crisp 390px Topic Vault layout with editorial progress strip + 3px tri-color progress bar, zero horizontal overflow.
- **Picky PM Critique (Dispatched as Round 24)**:
  1. When sorting `选题库` by `按缺口分` or `按流速`, saved cards don't display their numeric `velocityScore` / `gapScore` pills — add compact tabular velocity & gap score badges to saved card headers.
  2. Add 1-click 「复制」 (copy single saved topic Markdown including personal notes & creator status) on each `选题库` card so creators can grab any single brief in 1 click.
- **Git Commit**: Committing Round 23 before dispatching Round 24.

---

## Round 24: Topic Vault Score Badges (Velocity & Gap) & Single-Item Markdown Copy (w/ Status & Notes)

- **Dispatched At**: 2026-11-28 00:44 CST
- **Queued Message ID**: `01a21de5-39a4-7722-8150-8b07ed3932d8`
- **Baseline Rollout Lines**: 7838
- **Directive Summary**:
  1. Display compact tabular velocity flame & gap score badges on `选题库` cards so sorting by Gap Score / Velocity is immediately scannable.
  2. Add 1-click "复制" button on each `选题库` card copying single-item Markdown including workflow status, personal inspiration notes, 3-bullet outline, and source links.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.

### Round 24 Verification & Visual Review
- **Completed At**: 2026-11-28 00:49 CST (Rollout line 8030, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (41/41 files, 534/534 tests passed, `stderr = 0 bytes`) and `npm run build` (clean production build).
  - Visually inspected `desktop-light.png` and `mobile-dark.png`: velocity flame + gap score badges, multi-source dots, status selector, single-item copy button, and multiline inline notes all render cleanly on both 1440px desktop and 390px mobile.
- **Git Commit**: Committing Round 24 before dispatching Round 25.

---

## Round 25: Detail Drawer Rapid Triage (`[` / `]` & Prev/Next Header Controls)

- **Dispatched At**: 2026-11-28 00:51 CST
- **Queued Message ID**: `01a21deb-a523-7210-9087-a1f99ae8a21e`
- **Baseline Rollout Lines**: 8030
- **Directive Summary**:
  1. Add compact prev/next (`‹` / `›`) buttons + tabular position counter (`2 / 155`) in Detail Drawer header when opened from `精选` or `飙升榜`.
  2. Support `[` / `]` keyboard stepping while drawer is open (ignoring textarea focus), auto-scrolling drawer content to top, syncing background list cursor so closing drawer restores focus to the latest viewed item, and documenting in `?` shortcut help.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.

### Round 25 Verification & Visual Critique
- **Completed At**: 2026-11-28 00:57 CST (Rollout line 8237, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (41/41 files, 549/549 tests passed, `stderr = 0 bytes`) and `npm run build` (clean production build).
  - Visually inspected `desktop-light.png` and `mobile-dark.png`: Detail Drawer rapid triage (`‹ 2 / 155 ›`, `[` / `]`), background auto-pagination past item 24, and focus restoration work seamlessly.
- **Picky PM / Frontend Critique (Dispatched as Round 26)**:
  1. Product Hunt RSS descriptions leak trailing `"Discussion | Link"` boilerplate (`mobile-dark.png`) — strip RSS boilerplate in `normalize.ts`.
  2. In `desktop-light.png`, `2 / 155` inside the drawer stepper sits slightly tight against the `>` button's focus ring — add clean horizontal padding so 3-digit counts never touch the button outline.
- **Git Commit**: Committing Round 25 before dispatching Round 26.

---

## Round 26: Product Hunt RSS Boilerplate Stripping & Detail Drawer 3-Digit Stepper Spacing Polish

- **Dispatched At**: 2026-11-28 00:58 CST
- **Queued Message ID**: `01a21df1-910d-7461-bb95-9e8dec2253c9`
- **Baseline Rollout Lines**: 8237
- **Directive Summary**:
  1. Strip trailing Product Hunt RSS boilerplate (`Discussion | Link`, `Discussion · Link`, standalone trailing `Comments`) without harming normal prose containing "discussion" or "link".
  2. Add clean horizontal padding inside Detail Drawer stepper so 3-digit counts (`155 / 155`) never touch arrow focus rings on desktop or 390px mobile.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome checks.

### Round 26 Verification & Results
- **Completed At**: 2026-11-28 01:03 CST (Rollout line 8454, `task_complete`)
- **Highlights**:
  - Stripped trailing Product Hunt RSS boilerplate (`Discussion | Link`, `Discussion · Link`, standalone trailing `Comments`) across fetchers, parser, and legacy snapshot display (0/50 leaks on real PH Atom archive).
  - Added 12px horizontal padding in Detail Drawer stepper so `155 / 155` maintains 8px clean clearance from arrow focus rings on desktop & 390px mobile.
- **Orchestrator Verification**:
  - Independently ran `npm test` (41/41 files, 565/565 tests passed, `stderr = 0 bytes`) and `npm run build` (clean production build).
- **Git Commit**: Committing Round 26 before dispatching Round 27.

---

## Round 27: Watchlist Empty-State 1-Click Starter Chips & Right Rail Top 5 Drawer Sequence

- **Dispatched At**: 2026-11-28 01:05 CST
- **Queued Message ID**: `01a21df7-df95-70c0-b6f3-1bd2387af7a5`
- **Baseline Rollout Lines**: 8454
- **Directive Summary**:
  1. Add up to 4 restrained 1-click `+ suggestion` starter chips in empty Watchlist Radar (sourced from top live surging keywords, falling back to `Claude`/`Agent`/`独立开发`/`效率工具`).
  2. Add compact multi-platform resonance & saved status indicators on right-rail Top 5 items, and bind Top 5 clicks to a `1 / 5`–`5 / 5` Detail Drawer sequence for `[` / `]` rapid scanning.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome checks.


### Round 27 Verification & Visual Critique
- **Completed At**: 2026-11-28 01:10 CST (Rollout line 8653, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (41/41 files, 574/574 tests passed, `stderr = 0 bytes`) and `npm run build` (clean production build).
  - Visually inspected `desktop-light-watchwords.png` & `mobile-dark-top-five.png`: Watchlist empty-state 1-click starter chips, right-rail Top 5 resonance & saved status badges, and `1 / 5`–`5 / 5` Detail Drawer sequence render cleanly on desktop and 390px mobile with zero overflow.
- **Picky PM Critique (Dispatched as Round 28)**:
  - In `desktop-light-watchwords.png`, generic filler words **`fun`** (`2 次`) and **`app`** (`5 次`) slipped through `src/lib/engine/keywords.ts` stopwords into Right Rail Surging Keywords and became the `#1` empty-state Watchlist starter chip (`+ fun`). Tightening the stopword filter will immediately raise signal quality across the Bubble Word Cloud, Surging Keywords, and Watchlist Starter Chips.
- **Git Commit**: Committing Round 27 before dispatching Round 28.

---

## Round 28: Surging Keyword & Starter Chip Purity, Keyboard `r` Manual Refresh, and Daily Digest Expand/Collapse All

- **Dispatched At**: 2026-11-28 01:12 CST
- **Queued Message ID**: `01a21dfe-c42e-7062-b59b-bfb60682f0ce`
- **Baseline Rollout Lines**: 8654
- **Directive Summary**:
  1. Tighten `stopWords` in `src/lib/engine/keywords.ts` to filter low-signal generic English/Chinese filler words (`fun`, `app`/`apps`, `web`, `site`, `world`, `cool`, `fast`, `smart`, `demo`, `beta`, `pro`, `全新`, `免费`, `最新`, `支持`, `提供`, `应用`, `系统`, etc.) without colliding with `categoryTerms`, `namedEntities`, `compounds`, or `冷启动+用户`.
  2. Add `r` keyboard shortcut for manual radar refresh (ignoring input focus & modifier keys) and document in `?` shortcut help modal.
  3. Add compact 1-click `全部收起` / `全部展开` toggle in `缺口日报` when 2+ gap category groups are visible.
  4. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 28 Verification & Visual Review
- **Completed At**: 2026-11-28 01:21 CST (Rollout line 9077, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (41/41 files, **593/593 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round28-qa/desktop-light-cloud.png` and `mobile-dark-digest.png`:
    - Bubble Word Cloud & Right Rail Surging Keywords now surface 14 crisp high-signal entities (`ai`, `agent`, `google`, `claude`, `codex`, `gemini`, `编程语言`, `android`, `cloud`, `browser`, `code`, `windows`, `mcp`, `chatgpt`) with zero `fun`/`app` filler noise; Watchlist starter chips are now `编程语言`, `codex`, `gemini`, `mcp`.
    - `r` manual refresh shortcut works cleanly with in-flight deduplication and `?` modal documentation.
    - `缺口日报` `全部收起` / `全部展开` button aligns cleanly on desktop and 390px mobile.
- **Git Commit**: Committing Round 28 before dispatching Round 29 (switching Codex directives & responses to Chinese per user preference).

---

## Round 29: Detail Drawer `s`/`c` Keyboard Triage & Shareable URL Deep-Link State (Chinese Codex Directive)

- **Dispatched At**: 2026-11-28 01:22 CST
- **Queued Message ID**: `01a21e07-c221-7b20-86c8-cd9fe8f1fd8d`
- **Baseline Rollout Lines**: 9077
- **Directive Summary**:
  1. Complete mouse-free Detail Drawer rapid triage: allow `s` (bookmark/unbookmark) and `c` (copy brief) while Detail Drawer is open (ignoring `<textarea>`/`<input>` focus & modifier keys), and update `?` shortcut modal.
  2. Add hydration-safe shareable URL query state (`tab`, `filter`, `gap`, `keyword`, `q`) synced via `history.replaceState` (omitting defaults, preserving unknown params/hash).
  3. Add Vitest unit tests (crossing 600+ tests), verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks. All Codex instructions & progress reports switched to Chinese per user preference.


### Round 29 Verification & Visual Critique
- **Completed At**: 2026-11-28 01:27 CST (Rollout line 9284, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (42/42 files, **618/618 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round29-qa/desktop-light-link.png` and `mobile-dark-drawer.png`:
    - Shareable URL deep link (`/?filter=golden&q=ai`) cleanly restores `黄金选题` + `ai` search with zero hydration warnings and clean `× 清除筛选` summary strip.
    - Detail Drawer `s`/`c` keyboard triage works cleanly alongside `[`/`]`, safely ignoring `sc[]` typed inside the notes `<textarea>`.
- **Picky Frontend Critique (Dispatched as Round 30)**:
  1. Now that filtered views sync to shareable URLs, adding a subtle 1-click `复制链接` button next to `× 清除筛选` makes sharing filtered intelligence effortless without touching the address bar.
  2. In `mobile-dark-drawer.png`, the transient toast (`已复制选题简报`) overlaps the bottom `创作状态` radio buttons at the very end of the drawer — adding safe bottom breathing room inside the drawer body keeps the controls clear.
- **Git Commit**: Committing Round 29 before dispatching Round 30.

---

## Round 30: 1-Click Copy Share Link, Mobile Drawer Toast Clearance & Ranking Resonance Micro-Badge

- **Dispatched At**: 2026-11-28 01:28 CST
- **Queued Message ID**: `01a21e0d-5eed-7131-a776-ebfcf65d5970`
- **Baseline Rollout Lines**: 9285
- **Directive Summary** (dispatched in Chinese):
  1. Add compact 1-click `复制链接` button next to `× 清除筛选` in `精选`/`飙升榜` active filter summary strip to copy the canonical shareable URL.
  2. Add comfortable bottom breathing room + safe-area inset inside `.idea-body` so mobile bottom shortcut toasts never overlap the `创作状态` radio group.
  3. Add restrained `共振` micro-badge (with entity tooltip) on `飙升榜` rows when `topic.resonance` is present.
  4. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 30 Verification & Visual Review
- **Completed At**: 2026-11-28 01:33 CST (Rollout line 9495, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (43/43 files, **630/630 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round30-qa/mobile-dark-drawer.png` and `desktop-light-resonance.png`:
    - `复制链接` button sits cleanly beside `× 清除筛选` on `精选` & `飙升榜`, copying the canonical shareable URL (preserving extra query params/hash).
    - Mobile Detail Drawer `创作状态` radio buttons now sit **20.92px** above the bottom copy toast with zero overlap.
    - `飙升榜` displays restrained `共振` micro-badges with entity tooltips (`跨平台共振 · Codex`) without disturbing table column alignment.
- **Git Commit**: Committing Round 30 (Milestone 1.0 release-candidate checkpoint).

---

## Round 31: Expand Chinese Mainstream Platforms (+4 Live Sources: 抖音热榜, 知乎热榜, B站热门, 稀土掘金 → 10 Sources Total)

- **Dispatched At**: 2026-11-28 02:07 CST
- **Queued Message ID**: `01a21e30-e487-7fc0-bf19-73c0df870fca`
- **Baseline Rollout Lines**: 9496
- **Directive Summary** (dispatched in Chinese):
  1. Add 4 verified public, unauthenticated Chinese mainstream sources: **抖音热榜 (`douyin`)**, **知乎热榜 (`zhihu`)**, **B站热门 (`bilibili`)**, and **稀土掘金 (`juejin`)**, expanding TrendGap Radar from 6 sources (4 overseas + 2 CN) to 10 balanced sources (4 overseas + 6 CN). Note: Xiaohongshu has no open unauthenticated API (requires signed anti-bot tokens/login) and is not bypassed.
  2. Calibrate per-platform velocity baselines & rank weighting so million-scale Douyin/Bilibili/Zhihu scores rank fairly alongside HN/V2EX/少数派, with distinct light/dark-safe brand colors.
  3. Ensure 10-source sidebar scrolls cleanly on short viewports and mobile drawer, and auto-migrate existing users' 6-source preferences & SWR snapshot version cleanly.
  4. Add comprehensive Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and real live-data Chrome light/dark/mobile checks.


### Round 31 Verification & Visual Critique
- **Completed At**: 2026-11-28 02:17 CST (Rollout line 9946, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (45/45 files, **684/684 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Live data confirmed **9/10 sources returning 260 raw items → 254 topics** (抖音热榜 25, 知乎热榜 25, B站热门 25, 稀土掘金 25 alongside HN 50, PH 40, Dev.to 30, V2EX 30, 少数派 10); Top 10 spans 5 distinct platforms with balanced velocity distribution.
  - Visually inspected `/tmp/trendgap-round31-qa/desktop-light.png` & `mobile-light-sources.png`: 10-source sidebar fits cleanly on desktop (including 1440×600 short viewport) and 390px mobile drawer with zero overflow.
- **Picky PM Critique (Dispatched as Round 32)**:
  1. Zhihu's `"如何评价…"` / `"如何看待…"` headlines are misclassified as `求教程` (`tutorial`) because of `"如何"`, producing awkward "上手教程" copy — exclude evaluation/opinion idioms from `tutorial` and route to `deep_dive` (or `pain_point` when crisis/defect keywords appear).
  2. Generic Chinese headline fillers (`做了`, `公司`, `看不到`, `回应`, `事件`, `网友`, etc.) from the new CN platforms leaked into Right Rail Surging Keywords — tighten Chinese stopwords in `src/lib/engine/keywords.ts`.
  3. On rank/heat-based platforms (`douyin`, `zhihu`) where `points === 0`, showing `👍 0` in the card footer looks awkward — display platform heat or omit meaningless `👍 0` when zero.
- **Git Commit**: Committing Round 31 and restarting local preview server before dispatching Round 32.

---

## Round 32: Chinese Platform Semantic Polish (Zhihu Gap Classifier, CN Headline Stopwords & Rank-Platform Heat Footer)

- **Dispatched At**: 2026-11-28 02:18 CST
- **Queued Message ID**: `01a21e3b-5bda-7ba1-ac56-d774716d341e`
- **Baseline Rollout Lines**: 9946
- **Directive Summary** (dispatched in Chinese):
  1. Exclude Zhihu opinion/evaluation idioms (`如何评价`/`如何看待`/`怎么评价`/`怎么看待` etc.) from `tutorial` (`求教程`) in `src/lib/engine/gaps.ts`, routing to `deep_dive` or `pain_point` (when crisis/defect keywords appear) with natural Chinese editorial angles.
  2. Tighten Chinese headline stopwords in `src/lib/engine/keywords.ts` to filter low-signal news/hot-search fillers (`做了`, `公司`, `看不到`, `回应`, `事件`, `网友`, etc.) without colliding with protected vocabularies.
  3. Upgrade card footer engagement display for rank/heat-based platforms (`douyin`, `zhihu`): show platform heat (e.g. `1,163 万热度`) instead of meaningless `👍 0` when `points === 0`, and omit zero-only engagement counters cleanly.
  4. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and live Chrome light/dark/mobile checks.


### Round 32 Verification & Visual Critique
- **Completed At**: 2026-11-28 02:37 CST (Rollout line 10272, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (45/45 files, **722/722 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round32-qa/desktop-light-zhihu-incident.png` and `mobile-dark-douyin-stream.png`:
    - Zhihu's 7 「如何评价／如何看待」 items now classify cleanly as **6 深度科普 + 1 痛点吐槽, 0 求教程**; 「尊界 V800 刹车踏板支架断裂」 renders natural editorial copy (`缺口 88`, `446 万热度`, `💬 135`).
    - Douyin top card shows `1,110.5 万热度` cleanly with zero-likes/zero-comments hidden; Chinese surging keywords & word cloud are 100% free of `做了`/`公司`/`看不到` noise.
- **Picky PM Critique (Dispatched as Round 33)**:
  1. In `mobile-dark-douyin-stream.png`, `稀土掘金` cards show `· 时间未知` because Juejin's hot-rank API returns `ctime: 0` — replace `时间未知` with `实时热榜` (or omit when `publishedAt` is null) so no card displays an awkward "时间未知".
  2. Further enrich Chinese mainstream & tech coverage by adding **百度热搜 (`baidu`)** and **IT之家 (`ithome`)** (both verified HTTP 200 public endpoints), bringing TrendGap Radar to **12 live sources (4 overseas + 8 CN)** for even stronger cross-platform Chinese & Overseas-vs-CN resonance.
- **Git Commit**: Committing Round 32 and restarting local preview server before dispatching Round 33.

---

## Round 33: Expand to 12 Live Sources (+百度热搜 & +IT之家 → 4 Overseas + 8 CN) & Eliminate "时间未知" Meta Label

- **Dispatched At**: 2026-11-28 02:38 CST
- **Queued Message ID**: `01a21e4d-6085-7720-bd1d-2e14927f9328`
- **Baseline Rollout Lines**: 10272
- **Directive Summary** (dispatched in Chinese):
  1. Add **百度热搜 (`baidu`)** (`top.baidu.com/api/board`, skipping `isTop: true` pinned banner) and **IT之家 (`ithome`)** (`ithome.com/rss/`, reusing RSS parser & HTML sanitizer), expanding to **12 live sources (4 overseas + 8 CN)** with calibrated velocity, brand colors, and seamless 10→12 preference/snapshot migration.
  2. Replace awkward `· 时间未知` on real-time rank sources with `publishedAt: null` (e.g. `稀土掘金`, `百度热搜`) with clean `实时热榜` (or omit separator cleanly) across cards & detail drawer.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and live Chrome light/dark/mobile/short-viewport checks.


### Round 33 Verification & Visual Critique
- **Completed At**: 2026-11-28 02:53 CST (Rollout line 10686, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (45/45 files, **759/759 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Live data confirmed **11/12 sources returning 310 raw items → 303 topics** (`百度热搜 25`, `IT之家 25`, `抖音热榜 25`, `知乎热榜 25`, `B站热门 25`, `稀土掘金 25`, `V2EX 30`, `少数派 10`, `HN 50`, `PH 40`, `Dev.to 30`); `时间未知` completely eliminated (replaced with `实时热榜`).
  - Visually inspected `/tmp/trendgap-round33-qa/desktop-light-short.png` and `mobile-light-baidu-feed.png`: 12-source sidebar scrolls cleanly even on 1440×600 short viewport with zero overlap and 0px overflow.
- **Picky PM Critique (Dispatched as Round 34)**:
  1. In `desktop-light-short.png`, 74% of Chinese topics fall into `综合` (`general`) in the Cross-Platform Heatmap because `categoryTerms` in `src/lib/engine/keywords.ts` lacks mainstream Chinese finance/auto/hardware/tech/science terms (`A股`, `大额存单`, `股市`, `楼市`, `新能源`, `汽车`, `电动车`, `内存`, `算力`, `机器人`, `人形机器人`, `气象`, `地震`, `厄尔尼诺`, etc.). Enriching Chinese domain categorization will sharpen both card domain badges and the Overseas-vs-CN Heatmap.
  2. On Baidu/Douyin hot-search cards without excerpts (`mobile-light-baidu-feed.png`), fallback copy `来自 m.baidu.com，收录于 百度热搜。` exposes raw mobile subdomain `m.baidu.com` — polish fallback summaries for rank-only search boards (e.g. concise editorial rank context) and strip `m.` mobile subdomain prefixes in generic fallback summaries.
- **Git Commit**: Committing Round 33 and restarting local preview server before dispatching Round 34.

---

## Round 34: Enrich Chinese Domain Categorization Vocabulary & Polish Hot-Search Card Fallback Summaries

- **Dispatched At**: 2026-11-28 02:54 CST
- **Queued Message ID**: `01a21e5b-db11-7752-a0a9-7d1e933fb1cd`
- **Baseline Rollout Lines**: 10686
- **Directive Summary** (dispatched in Chinese):
  1. Expand Chinese `compounds` and `categoryTerms` in `src/lib/engine/keywords.ts` (covering CN finance/auto/hardware/AI/dev/science/productivity terms) so fewer CN topics pile into `综合` (`general`) in both card domain pills and the Overseas-vs-CN Heatmap.
  2. Polish fallback summaries on excerpt-less hot-search cards (`baidu`, `douyin`) to show clean editorial rank context instead of `来自 m.baidu.com`, and strip `m.` mobile subdomain prefixes in generic fallback summaries.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and live 12-source Chrome light/dark/mobile checks.


### Round 34 Verification & Visual Review
- **Completed At**: 2026-11-28 03:03 CST (Rollout line 11133, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (45/45 files, **796/796 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round34-qa/desktop-light-heatmap.png` and `mobile-light-baidu-feed.png`:
    - CN `综合` share dropped **19.7 percentage points** (`74.0% → 54.3%`), with `科技` jumping `6.5% → 14.2%`, `商业创业` `1.5% → 8.2%`, and `科学` `1.0% → 4.0%`.
    - Baidu & Douyin excerpt-less hot-search cards now display clean editorial rank summaries (`百度实时热搜第 1 位，点击查看相关讨论与资讯。`) with zero raw `m.baidu.com` leaks.
- **Git Commit**: Committing Round 34 and restarting local preview server before dispatching Round 35 (1-click Sidebar `只看` solo-source focus for the 12-source radar).

---

## Round 35: 1-Click Sidebar Solo Source Focus (`只看` / `全部`) & Single-Source URL Deep Link (`?source=<id>`)

- **Dispatched At**: 2026-11-28 03:04 CST
- **Queued Message ID**: `01a21e64-c357-7d11-90a4-bea790c11a52`
- **Baseline Rollout Lines**: 11133
- **Directive Summary** (dispatched in Chinese):
  1. Add subtle 1-click `只看` (solo focus) micro-button per source row in left sidebar (`:hover`/`:focus-within` on desktop, compact always-accessible on touch/mobile drawer); when already solo-focused, toggle back to all 12 sources (`全部`).
  2. Support `?source=<id>` URL deep-link sync for single-source views (with invalid-source tolerance and clean single-source name display in filter summary bar + `复制链接`).
  3. Add Vitest unit tests (crossing **800+ total tests**!), verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile/short-viewport checks.


### Round 35 Verification & Visual Critique
- **Completed At**: 2026-11-28 03:27 CST (Rollout line 11613, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (46/46 files, **829/829 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round35-qa/desktop-light-zhihu.png` and `mobile-dark-douyin-copy.png`:
    - 1-click `只看` / `全部` solo source focus works cleanly across all 12 sources, syncing `/?source=<id>` and displaying the platform name (`抖音热榜 25 条`) in the filter summary strip with working `复制链接`.
- **Picky Frontend Critique (Dispatched as Round 36)**:
  1. In `desktop-light-zhihu.png`, the `全部` pill's focus ring sits 1px away from the trailing item count `25` (`25[全部]`) — swap the count cleanly with `只看`/`全部` on desktop hover/solo-active (or give clean horizontal clearance) so text and focus rings never kiss.
  2. Extend `GET /api/rss` with `?source=<id>` (supporting single or comma-separated valid source IDs) so creators can subscribe to any individual platform (e.g. `/api/rss?mode=all&source=douyin` or `zhihu`) in RSS readers, and sync the dynamic RSS button in `缺口日报`.
- **Git Commit**: Committing Round 35 and restarting local preview server before dispatching Round 36.

---

## Round 36: Sidebar Solo Action Spacing Polish & Per-Source RSS Subscription (`/api/rss?source=<id>`)

- **Dispatched At**: 2026-11-28 03:29 CST
- **Queued Message ID**: `01a21e7b-9cc9-74b0-9373-ff099126e627`
- **Baseline Rollout Lines**: 11613
- **Directive Summary** (dispatched in Chinese):
  1. Fix tight ~1px gap between trailing count (`25`) and `只看`/`全部` button focus ring in left sidebar (cleanly swap count with action button on desktop hover/solo-active, or guarantee ≥8px clearance across desktop & mobile).
  2. Extend `GET /api/rss` with optional `?source=<id>` (single or comma-separated valid source IDs, safe fallback on invalid IDs, XML-escaped `<title>` & `<atom:link rel="self">`) and wire dynamic `&source=...` into `缺口日报` RSS copy button.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, live `/api/rss?mode=all&source=douyin` XML check, and Chrome light/dark/mobile checks.


### Round 36 Verification & Visual Review
- **Completed At**: 2026-11-28 03:36 CST (Rollout line 11922, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (46/46 files, **854/854 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round36-qa/desktop-light-source-spacing.png` and `mobile-light-zhihu-focus.png`: symmetrical **9px clearance** on both sides of the focused `全部` button, crisp 12-row column alignment on desktop and 390px mobile.
  - Confirmed live `/api/rss?mode=all&source=douyin` (25 items), `/api/rss?source=zhihu` (16 items), and `/api/rss?mode=all&source=douyin,zhihu,bilibili` (30 items) all return HTTP 200 valid RSS 2.0 sharing the 15-min cache.
- **Git Commit**: Committing Round 36 and restarting local preview server before dispatching Round 37.

---

## Round 37: Bilingual Entity Alias Expansion (12-Source Resonance) & 1-Click `+ 设为关注词` from Active Search

- **Dispatched At**: 2026-11-28 03:37 CST
- **Queued Message ID**: `01a21e83-1165-7400-a316-f1f6a685b0b5`
- **Baseline Rollout Lines**: 11922
- **Directive Summary** (dispatched in Chinese):
  1. Expand bilingual entity aliases & Chinese compounds in `src/lib/engine/aliases.ts`, `keywords.ts`, and `resonance.ts` (Tesla/Google/Microsoft/TSMC/ByteDance/Tencent/Alibaba/BYD/CATL/Nintendo/Sony/Samsung/LoL, etc.) with strict false-merge regression tests.
  2. Add 1-click `+ 设为关注词` button in the filter summary strip whenever an active search query is not yet in Watchlist Radar (and < 12 slots used), persisting to `localStorage` with subtle toast feedback.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and live 12-source Chrome light/dark/mobile checks.


### Round 37 Verification & Visual Critique
- **Completed At**: 2026-11-28 03:50 CST (Rollout line 12459, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (46/46 files, **923/923 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round37-qa/desktop-resonance.png` and `mobile-dark-ranking-search.png`:
    - Expanded 20 bilingual entity alias groups produced a genuine live Chinese cross-platform cluster (**百度热搜 + IT之家**: 恒大汽车上市地位被取消) with zero false merges.
    - `+ 设为关注词` renders cleanly beside `复制链接` and `× 清除筛选` on desktop & 390px mobile, persisting immediately to Watchlist Radar.
- **Picky PM Critique (Dispatched as Round 38)**:
  1. In `desktop-resonance.png`, the `百度热搜 + IT之家` cluster card footer still displays `👍 0  💬 0` because `ithome` (RSS) wasn't included in the zero-engagement-hiding logic — hide meaningless `👍 0` / `💬 0` whenever a topic only spans rank/RSS sources without vote/comment feeds (`baidu`, `douyin`, `zhihu`, `ithome`, `sspai`, `producthunt`).
  2. Make the `选题库` editorial progress strip counters (`待写` / `起稿中` / `已发布` / `含备注`) interactive 1-click filter buttons so creators can jump straight to drafts or annotated briefs.
- **Git Commit**: Committing Round 37 and restarting local preview server before dispatching Round 38.

---

## Round 38: Clean RSS/Rank Zero-Engagement Card Footers & Interactive Topic Vault Status Filter Strip

- **Dispatched At**: 2026-11-28 03:51 CST
- **Queued Message ID**: `01a21e90-1958-75f3-a51a-e64deb46919e`
- **Baseline Rollout Lines**: 12459
- **Directive Summary** (dispatched in Chinese):
  1. Hide meaningless `👍 0` / `💬 0` across all RSS & rank-only single-source and multi-source cluster cards (e.g. `baidu + ithome`, `sspai`, `producthunt`), while preserving real vote/comment counters on interactive platforms.
  2. Turn `选题库` editorial progress strip counters (`总收藏` / `待写` / `起稿中` / `已发布` / `含备注`) into 1-click interactive filter buttons synced with search, sort, and Markdown export.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 38 Verification & Visual Review
- **Completed At**: 2026-11-28 03:58 CST (Rollout line 12896, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (46/46 files, **946/946 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round38-qa/desktop-light-feed-metrics.png` and `mobile-dark-library-notes.png`:
    - `百度热搜 + IT之家` cluster card footer now cleanly shows `2 个平台` with zero `👍 0 💬 0` noise.
    - `选题库` editorial progress strip (`总收藏 / 待写 / 起稿中 / 已发布 / 含备注`) works as 1-click interactive filters synced with search, sort, and byte-for-byte identical Markdown copy & download.
- **Git Commit**: Committing Round 38 and restarting local preview server before dispatching Round 39.

---

## Round 39: Ranking Golden/Resonance Quick Chips & Daily Digest Source Name + Resonance Micro-Badges

- **Dispatched At**: 2026-11-28 03:59 CST
- **Queued Message ID**: `01a21e97-89ac-7f11-b195-60895951e0c9`
- **Baseline Rollout Lines**: 12896
- **Directive Summary** (dispatched in Chinese):
  1. Bring `飙升榜` toolbar to full parity with `精选` by adding `黄金选题 N` and `跨平台共振 N` quick filter chips, synced with URL deep links (`/?tab=ranking&filter=golden` / `resonance`), filter summary bar, and `复制链接`.
  2. Add explicit primary source names + restrained `共振` micro-badges (with entity tooltip) to `缺口日报` top-story card and gap category rows across desktop & 390px mobile.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and live 12-source Chrome light/dark/mobile checks.


### Round 39 Verification & Visual Critique
- **Completed At**: 2026-11-28 04:04 CST (Rollout line 13185, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (47/47 files, **974/974 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round39-qa/desktop-light-ranking-golden.png` and `mobile-dark-digest-resonance.png`:
    - `飙升榜` now has full parity with `精选` (`黄金选题 8`, `跨平台共振 5`, URL deep links, `复制链接`).
    - `缺口日报` displays primary source names (`V2EX 等 3 个平台`, `Hacker News`) and restrained `共振` micro-badges cleanly on desktop & 390px mobile.
- **Picky PM Critique (Dispatched as Round 40)**:
  1. In `mobile-dark-digest-resonance.png`, `把《死神 vs 火影 2.6》搬进浏览器，支持在线联机，欢迎试玩` was misclassified as `求平替对比` (`alternative`) because of `vs` inside a game title `《... vs ...》` — exclude `vs` inside `《...》` title quotes and sports matchup contexts from `alternative`.
  2. Add compact 1-click `复制` single-topic brief button right beside `收藏` on `缺口日报` cards, and add keyboard shortcut `o` to open the active/cursor topic's validated primary source URL in a new tab (`noopener,noreferrer`).
- **Git Commit**: Committing Round 39 and restarting local preview server before dispatching Round 40.

---

## Round 40 (1,000+ Tests Milestone): Fix `《... vs ...》` & Sports Matchup False-Positive `alternative`, Digest Single-Item Copy & Keyboard `o` Open Original Link

- **Dispatched At**: 2026-11-28 04:05 CST
- **Queued Message ID**: `01a21e9d-5f21-7b50-b1d9-4b698de2c295`
- **Baseline Rollout Lines**: 13185
- **Directive Summary** (dispatched in Chinese):
  1. Exclude `vs` inside `《...》` game/book/movie title quotes and sports matchup contexts from `alternative` (`求平替对比`) in `src/lib/engine/gaps.ts` while preserving genuine tech/product comparisons.
  2. Add compact 1-click `复制` single-topic brief button (via `CopyTopic`, carrying saved status & notes if bookmarked) next to `收藏` on `缺口日报` cards.
  3. Add keyboard shortcut `o` to safely open the active/cursor topic's validated primary source URL in a new tab (`safeHttpUrl` + `noopener,noreferrer`), documented in `?` shortcut help modal and `README.md`.
  4. Add Vitest unit tests pushing total suite past **1,000+ tests** with **0 bytes stderr**, verify `npm run build`, and Chrome light/dark/mobile checks.


### Round 40 Verification & Visual Review (1,000+ Tests Milestone!)
- **Completed At**: 2026-11-28 04:18 CST (Rollout line 13692, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (47/47 files, **1,034/1,034 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round40-qa/mobile-dark-digest-copy.png` and `mobile-light-shortcuts.png`:
    - `《死神 vs 火影 2.6》` is no longer misclassified as `求平替对比` (replaced by genuine `RAG / MD+grep / LLM Wiki` comparison from 稀土掘金).
    - `缺口日报` single-item `复制` button sits cleanly beside `收藏`/`起稿中`, carrying status & notes when bookmarked.
    - Keyboard shortcut `o` safely opens validated primary links (`noopener,noreferrer`) from `精选`, `飙升榜`, and Detail Drawer, documented cleanly in `?` shortcut modal.
- **Git Commit**: Committing Round 40 and restarting local preview server before dispatching Round 41.

---

## Round 41: Reddit 2.2s Fast-Fail Budget (~50% Faster Cold Refresh) & Topic Vault Source Name + Dynamic Source Filter

- **Dispatched At**: 2026-11-28 04:19 CST
- **Queued Message ID**: `01a21ea9-c8ee-7e40-b715-59cbb37ad625`
- **Baseline Rollout Lines**: 13692
- **Directive Summary** (dispatched in Chinese):
  1. Tighten Reddit multi-fallback total timeout budget from 5,000ms to 2,200ms with clean `AbortSignal` propagation so cold `/api/radar?refresh=1` latency drops nearly in half while remaining responsive on non-blocked IPs.
  2. Display explicit primary source names (e.g. `V2EX 等 3 个平台`) on `选题库` cards, and dynamically surface a compact `来源平台` filter dropdown when saved entries span 2+ platforms (synced with search, gap/status/notes filters, sort, and Markdown export).
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, live `/api/radar?refresh=1` latency measurement, and Chrome light/dark/mobile checks.


### Round 41 Verification & Visual Review
- **Completed At**: 2026-11-28 04:26 CST (Rollout line 14085, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (47/47 files, **1,044/1,044 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Benchmark confirmed `/api/radar?refresh=1` median cold refresh time dropped **54.8%** (`5.108s → 2.311s`) with all 20 hanging Reddit fallback sub-requests cleanly aborted via `AbortSignal`.
  - Visually inspected `/tmp/trendgap-round41-qa/desktop-light-source-filter.png` and `mobile-dark-source-filter.png`: `选题库` cards display explicit source names (`V2EX 等 3 个平台`, `稀土掘金`), and the dynamic `来源平台` dropdown aligns cleanly on both desktop and 390px mobile.
- **Git Commit**: Committing Round 41 and restarting local preview server before dispatching Round 42.

---

## Round 42: Unified Detail Drawer Sequence Navigation (`‹ k / N ›` & `[` / `]`) Across Daily Digest & Topic Vault

- **Dispatched At**: 2026-11-28 04:27 CST
- **Queued Message ID**: `01a21eb1-4645-7412-9357-5c90ce4658ee`
- **Baseline Rollout Lines**: 14085
- **Directive Summary** (dispatched in Chinese):
  1. Wire `缺口日报` visible items (deduplicated top-story + gap groups in display order) into Detail Drawer `‹ k / N ›` sequence navigation (`[`/`]`, `s`, `c`, `o`).
  2. Wire `选题库` filtered & sorted visible entries into Detail Drawer `‹ k / N ›` sequence navigation, safely handling unbookmarking (`s`) or status changes that remove the current item from the active filter subset.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 42 Verification & Visual Review
- **Completed At**: 2026-11-28 04:34 CST (Rollout line 14320, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (47/47 files, **1,058/1,058 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round42-qa/desktop-light-digest-reader.png` and `mobile-dark-library-unsaved.png`:
    - All 4 tabs (`精选`, `飙升榜`, `缺口日报`, `选题库`) + Top 5 now share unified `‹ k / N ›` + `[` / `]` / `s` / `c` / `o` Detail Drawer sequence navigation, safely surviving unbookmarking and status changes inside `选题库` with smart focus restoration.
- **Git Commit**: Committing Round 42 and restarting local preview server before dispatching Round 43.

---

## Round 43: Detail Drawer Velocity Breakdown Parity (Platform Heat & Adaptive Grid) & Watchlist Safe Two-Step Clear

- **Dispatched At**: 2026-11-28 04:36 CST
- **Queued Message ID**: `01a21eb8-fd84-7ff2-89de-287ea056cd3c`
- **Baseline Rollout Lines**: 14320
- **Directive Summary** (dispatched in Chinese):
  1. Unify Detail Drawer `增速拆解` metrics grid with feed card rules: display `平台热度` on Douyin/Zhihu, hide meaningless `累计赞数 0` / `累计评论 0` on RSS & rank-only sources, and auto-fit 2/3/4 columns cleanly across desktop & 390px mobile.
  2. Add inline two-step safe `清空` (`确认清空 / 取消`, zero `window.confirm`) to Watchlist Radar when `>= 3` watchwords exist, resetting watch-only filter cleanly.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks across Douyin, Zhihu, Baidu, and HN drawers.


### Round 43 Verification & Visual Critique
- **Completed At**: 2026-11-28 04:58 CST (Rollout line 14690, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (47/47 files, **1,079/1,079 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round43-qa/mobile-dark-zhihu.png` and `desktop-light-watch-confirm.png`:
    - Detail Drawer `增速拆解` now shares feed card interaction rules (Zhihu shows `平台热度 264 万` + `回答/评论 144`, Douyin shows 3 cells, Baidu/ITHome/SSPAI/PH show 2 clean cells).
    - Watchlist Radar inline two-step `清空` (`确认清空 / 取消`) prevents accidental double-click deletion and aligns cleanly.
- **Picky PM Critique (Dispatched as Round 44)**:
  1. In `desktop-light-watch-confirm.png`, `让 Claude Code 重构了一个 1500 多行的函数，测试全过了，但我还是不太放心` received a "使用限制实测" angle because `pain_point` sub-angle matching picked up `nerf`/limit signals from a clustered secondary item instead of the primary title's code-refactoring/reliability theme — prioritize primary-item signals and add an engineering reliability/refactoring sub-angle.
  2. Add a compact `原帖` external-link button in the sticky Detail Drawer header (beside `复制`) for 1-click access on desktop & mobile touch (matching the `o` shortcut, strictly `safeHttpUrl` + `noopener,noreferrer`).
- **Git Commit**: Committing Round 43 and restarting local preview server before dispatching Round 44.

---

## Round 44: Primary-Item-First Gap Sub-Angle (Engineering Refactoring/Reliability) & Detail Drawer Header `原帖` Link

- **Dispatched At**: 2026-11-28 04:59 CST
- **Queued Message ID**: `01a21ece-9a19-7503-a91f-51d0746cb3d8`
- **Baseline Rollout Lines**: 14690
- **Directive Summary** (dispatched in Chinese):
  1. Prioritize `primaryItem` signals when choosing `pain_point` editorial sub-angles and add an engineering refactoring/reliability sub-angle (`重构`/`测试`/`不放心`/`production`/`rollback`) so clustered secondary items never bleed irrelevant angles into the primary brief.
  2. Add a compact `原帖` external-link button in the sticky Detail Drawer header beside `复制` (`safeHttpUrl` + `noopener,noreferrer`), maintaining clean single-line alignment with 3-digit steppers on 390px mobile.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 44 Verification & Visual Review
- **Completed At**: 2026-11-28 05:18 CST (Rollout line 15061, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (47/47 files, **1,103/1,103 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round44-qa/desktop-light-refactor.png` and `mobile-dark-three-digits.png`:
    - `让 Claude Code 重构了一个 1500 多行的函数，测试全过了，但我还是不太放心` now gets a spot-on engineering reliability & rollback verification editorial brief with zero cross-cluster bleed.
    - Detail Drawer sticky header fits `话题详情 ‹ 304 / 304 › ↗ 原帖 📋 复制 ×` on a single crisp line even at 390px mobile with 3-digit counts.
- **Git Commit**: Committing Round 44 and restarting local preview server before dispatching Round 45.

---

## Round 45: Mainstream Dev-Stack Categorization Completeness & Mobile Topbar Source-Subset Badge (`1/12` / `8/12`)

- **Dispatched At**: 2026-11-28 05:19 CST
- **Queued Message ID**: `01a21ee0-9960-7152-b4cd-fb05c6b12c74`
- **Baseline Rollout Lines**: 15061
- **Directive Summary** (dispatched in Chinese):
  1. Expand `categoryTerms.development` in `src/lib/engine/keywords.ts` with mainstream developer stack terms (`php`, `java`, `swift`, `kotlin`, `ruby`, `cpp`, `csharp`, `sql`, `mysql`, `mongodb`, `redis`, `sqlite`, `graphql`, `wasm`, `flutter`, `vue`, `svelte`, `angular`, `tailwind`, `nginx`, `vite`, `deno`, `bun`, `cli`, `sdk`, `vscode`, `cursor`, `copilot`, `terraform`, `xcode`) so dev tools classify accurately into `开发技术`.
  2. Add a restrained source-subset badge (`1/12`, `8/12`) on the 390px mobile hamburger button whenever enabled sources `< 12` (hidden at `12/12`), with descriptive `aria-label`.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 45 Stop-Loss (Codex Usage Limit Reached)
- **Observed At**: 2026-11-28 05:21 CST (Rollout line 15067, `task_complete` with `error`)
- **Reason**: Codex Desktop returned `You’ve hit your usage limit. Visit https://chatgpt.com/settings/usage to purchase more credits or try again at Dec 4th, 2026 5:23 PM.`
- **Action**: Stopped the autonomous dispatch loop cleanly per stop-loss rules. Repository remains on verified Round 44 (`ff14903`: 12 live sources, **1,103/1,103 tests passed**, 0 bytes stderr, production build green), and local preview server remains live at `http://localhost:3000`.


### Round 45 Verification & Completion (Resumed After Quota Top-Up)
- **Completed At**: 2026-11-28 10:16 CST (Rollout line 15529, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (**1,151/1,151 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Dev-stack categorization (`PHP`, `Java`, `Swift`, `Vue`, `Redis`, `CLI`, etc.) & mobile hamburger source-subset badge (`1/12`, `8/12`, `0/12`, hidden at `12/12`) verified with 0px overflow & 0 console errors.
- **Git Commit**: Committing Round 45 before dispatching Round 46.

---

## Round 46: Connectivity Hardening (Per-Source Stale Fallback + Reddit Free OAuth) & Volume Expansion (12 → 16 Sources: +Lobsters, +HF Papers, +Ars Technica, +TechCrunch)

- **Dispatched At**: 2026-11-28 10:17 CST
- **Queued Message ID**: `01a21ff1-f021-73f1-bb93-5a96957ffd03`
- **Baseline Rollout Lines**: 15529
- **Directive Summary** (dispatched in Chinese):
  1. Add per-source stale fallback in `createRadarService` (preserving last-known-good items on transient timeouts with `degraded` status) and widen regular source timeout to 6,500ms.
  2. Add official free Reddit OAuth support (`REDDIT_CLIENT_ID` + `REDDIT_CLIENT_SECRET` → `oauth.reddit.com`) with in-memory bearer token caching, preserving 2.2s fast-fail fallback when unconfigured.
  3. Expand from 12 to **16 balanced sources (8 overseas + 8 CN)** by adding **Lobsters**, **Hugging Face Daily Papers**, **Ars Technica RSS**, and **TechCrunch RSS**, plus raising per-source limits toward 450+ raw items, with 12→16 preference & snapshot migration.
  4. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and live 16-source Chrome light/dark/mobile/short-viewport checks.


### Round 46 Verification & Visual Review
- **Completed At**: 2026-11-28 10:27 CST (Rollout line 15932, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (50/50 files, **1,213/1,213 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Live data confirmed **16 sources (8 overseas + 8 CN)** aggregating up to **455 raw items → 450 topics** (`Lobsters 35`, `HF Papers 30`, `Ars Technica 20`, `TechCrunch 20`, plus expanded limits on HN/Bilibili/Douyin/Zhihu/Juejin/Baidu/ITHome).
  - Visually inspected `/tmp/trendgap-round46-qa/desktop-short-light-sources-clear.png` and `desktop-dark-source-cache.png`: per-source stale fallback cleanly preserved 30 Douyin items during a timeout (`部分可用 · 请求超时，已保留上次缓存`), 16-source sidebar scrolls cleanly on 1440×600 and 390px mobile with 0px overflow & 0 console errors.
- **Git Commit**: Committing Round 46 and restarting local preview server before dispatching Round 47 (OpenAI → DeepSeek failover LLM engine + full bilingual EN+ZH title & summary display).

---

## Round 47: OpenAI → DeepSeek Automatic Failover LLM Engine & Full-Site Bilingual EN+ZH Display (Title + Summary)

- **Dispatched At**: 2026-11-28 10:29 CST
- **Queued Message ID**: `01a21ffc-89f1-70f3-b748-5738245b0583`
- **Baseline Rollout Lines**: 15932
- **Directive Summary** (dispatched in Chinese):
  1. Build server-side dual-LLM automatic failover module (`src/lib/llm.ts`): OpenAI primary (`OPENAI_API_KEY`, default `gpt-4o-mini`) → automatic failover to DeepSeek (`DEEPSEEK_API_KEY`, default `deepseek-chat`) on 429/402/insufficient_quota/401/5xx/timeout with 10m cooldown on exhausted primary; expose redacted boolean status in `/api/health`.
  2. Build cached batch translation engine (`src/lib/translate.ts` + `POST /api/translate`): skips Chinese/URLs, persists translations in memory + `.radar-data/translations.json` (or `tmpdir()` on Vercel), batches up to 20 items per LLM call, and gracefully falls back to free MyMemory API when no LLM key is configured.
  3. Render bilingual EN+ZH titles & summaries across `精选`, `飙升榜`, `缺口日报`, and `详情抽屉` with a persisted `双语对照` toggle (default ON, zero hydration warnings, progressive non-blocking fetch).
  4. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 47 Verification & Visual Review
- **Completed At**: 2026-11-28 10:40 CST (Rollout line 16411, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (53/53 files, **1,280/1,280 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build, loading `.env.local` securely on server side only).
  - Visually inspected `/tmp/trendgap-round47-qa/desktop-light-feed.png` and `mobile-light-detail.png`:
    - Bilingual EN+ZH titles & summaries render with crystal-clear visual hierarchy across `精选`, `飙升榜`, `缺口日报`, and `详情抽屉`, paired with the persisted `双语对照` toggle in the left sidebar.
    - OpenAI → DeepSeek → MyMemory automatic failover with 10-min cooldown & persistent translation cache verified.
- **Git Commit**: Committing Round 47, restarting local preview server (with live OpenAI & DeepSeek keys in gitignored `.env.local`), and dispatching Round 48.

---

## Round 48: Fix Scatter Plot Native Tooltip Overlap + On-Demand AI Deep-Dive Brief & Daily Digest Editor Intro

- **Dispatched At**: 2026-11-28 10:42 CST
- **Queued Message ID**: `01a22008-3bd3-7021-951c-12e980da5a7c`
- **Baseline Rollout Lines**: 16411
- **Directive Summary** (dispatched in Chinese):
  1. Remove container `title="流速与缺口密度散点图"` from `<ScatterChart>` in `opportunity.tsx` (replacing with `aria-label`) and audit all chart components so native OS tooltips never obscure custom floating topic cards.
  2. Add on-demand `AI 深度拆解` (`POST /api/ai/brief`) inside Detail Drawer powered by OpenAI → DeepSeek failover + persistent `.radar-data/ai-briefs.json` cache (3 Chinese headline options, differentiated angle, 4–5 step outline, fact-check list, 1-click copy / append to notes).
  3. Add on-demand / cached daily editor summary (`POST /api/ai/digest-intro`, `.radar-data/ai-digests.json`) in `缺口日报`, automatically enriching `复制速报` & `复制 Markdown`.
  4. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 48 Verification & Visual Review
- **Completed At**: 2026-11-28 10:50 CST (Rollout line 16782, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (59/59 files, **1,331/1,331 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round48-qa/desktop-light-chart.png`, `mobile-light-brief.png`, and `mobile-dark-digest.png`:
    - Scatter plot native browser `title` tooltip removed (`aria-label` preserved) — hovering any dot renders the custom topic card completely unobstructed; heatmap differential explanation moved cleanly below the table.
    - Detail Drawer on-demand `AI 深度拆解` (`POST /api/ai/brief`) & Daily Digest `主编导语` (`POST /api/ai/digest-intro`) render cleanly on desktop & 390px mobile, backed by OpenAI → DeepSeek failover & disk cache, with 1-click Markdown copy / append to notes / briefing integration.
- **Git Commit**: Committing Round 48 and restarting local preview server before dispatching Round 49.

---

## Round 49: Complete Bilingual Parity (Right-Rail Top 5 + Topic Vault) & Search Across Chinese Translations

- **Dispatched At**: 2026-11-28 10:52 CST
- **Queued Message ID**: `01a22011-8f3b-7223-bd16-7914fe070b3e`
- **Baseline Rollout Lines**: 16782
- **Directive Summary** (dispatched in Chinese):
  1. Extend bilingual EN+ZH titles to right-rail `当前热点 Top 5` and `选题库` saved cards (reusing cached translations, gracefully reverting to original when `双语对照` is off).
  2. Support searching Chinese keywords against cached Chinese translations (`titleZh`/`summaryZh`) across `精选`, `飙升榜`, and `选题库` with `<mark>` highlighting when `双语对照` is enabled.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 49 Verification & Visual Review
- **Completed At**: 2026-11-28 11:00 CST (Rollout line 17065, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (59/59 files, **1,354/1,354 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round49-qa/desktop-light-top5.png` and `mobile-light-library.png`:
    - Right-rail `当前热点 Top 5` and `选题库` display bilingual EN+ZH titles with zero redundant API calls when cached, cleanly reverting when `双语对照` is toggled off.
    - Chinese keyword search matches & highlights across cached Chinese translations (`titleZh` & `summaryZh`) in `精选`, `飙升榜`, and `选题库`.
- **Git Commit**: Committing Round 49 and restarting local preview server before dispatching Milestone Round 50.

---

## Round 50 (Milestone): 100% Bilingual Parity (Scatter Hover Tooltip + Bilingual Watchlist Matching + Bilingual Brief Copy)

- **Dispatched At**: 2026-11-28 11:02 CST
- **Queued Message ID**: `01a2201b-0745-7f91-b8b0-eb2a50dff786`
- **Baseline Rollout Lines**: 17065
- **Directive Summary** (dispatched in Chinese):
  1. Render cached bilingual EN+ZH titles inside the Scatter Plot hover tooltip card (`.opportunity-tooltip`) when `双语对照` is enabled.
  2. Extend Watchlist Radar match counts, click-filtering, and `仅看命中关注词` to match cached Chinese translations when `双语对照` is enabled.
  3. Include bilingual Chinese + English titles in copied single-topic Markdown briefs (`复制` / `c` shortcut) when `双语对照` is enabled.
  4. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 50 Verification & Visual Review (50-Round Milestone!)
- **Completed At**: 2026-11-28 11:11 CST (Rollout line 17321, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (59/59 files, **1,366/1,366 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round50-qa/desktop-light-scatter.png` and `mobile-dark-watchword-any.png`:
    - Scatter plot hover card displays cached bilingual EN+ZH titles completely unobstructed with zero extra API calls.
    - Watchlist Radar matches & highlights Chinese watchwords across cached Chinese titles & summaries (`神经网络教材`, `化简和求解方程`), cleanly exiting translation match when `双语对照` is turned off.
    - Single-topic Markdown brief copy (`复制` & `c` shortcut) exports bilingual Chinese + English titles & summaries when `双语对照` is enabled.
- **Git Commit**: Committing Round 50 and restarting local preview server for user acceptance review (autonomous dispatch paused at Round 50 per user request).

---

## Round 51 (15-Round Content & Semantic Sprint — 1/15): Cross-Platform LLM Semantic Clustering & Resonance

- **Dispatched At**: 2026-11-30 01:07 CST
- **Queued Message ID**: `01a22846-9386-7863-8243-67a1547915cc`
- **Baseline Rollout Lines**: 17323
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Build `src/lib/engine/semantic-cluster.ts` powered by OpenAI → DeepSeek failover + persistent `.radar-data/semantic-clusters.json` cache to merge cross-language, non-lexical-overlap same-story topics among Top 60 high-velocity candidates, with strict anti-false-merge guardrails (2+ distinct sources, 2–4 topics, non-generic entity, 10s timeout, zero-error fallback).
  2. Surface concise semantic resonance explanations (`语义共振`) in feed cards, ranking badges, daily digest, and detail drawer.
  3. Add comprehensive Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 51 Verification & Visual Review (Sprint 1/15)
- **Completed At**: 2026-11-30 01:19 CST (Rollout line 17754, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (60/60 files, **1,402/1,402 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round51-qa/desktop-light-feed-expanded.png` and `mobile-dark-detail.png`:
    - Non-blocking background semantic refinement (OpenAI → DeepSeek, 10s budget, 15m fingerprint cache) cleanly merged zero-lexical-overlap bilingual discussions (`终端里的编程助手一聊久，占用就一路涨到 3.8 GB` + `Claude Code memory leak in long sessions`) with clear `语义共振` explanation in feed cards & detail drawer.
- **Git Commit**: Committing Round 51 before dispatching Round 52 (2/15).

---

## Round 52 (15-Round Content & Semantic Sprint — 2/15): Low-Signal Content Filter & Custom Mute Words (`屏蔽词`)

- **Dispatched At**: 2026-11-30 01:20 CST
- **Queued Message ID**: `01a22852-d96d-7a10-9027-39988613a2bd`
- **Baseline Rollout Lines**: 17755
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Add zero-Token content quality classifier (`src/lib/engine/quality.ts`) flagging low-signal gossip/giveaway/fluff posts (`lowSignal: true`) with strict protection against false-flagging tech/AI/dev/finance/science/public-interest topics, paired with a persisted `过滤低质` toggle in `精选` & `飙升榜`.
  2. Add custom `屏蔽词` (Mute Words, up to 12, `localStorage` persisted, two-step safe clear) as a compact tab inside the right-rail Watchlist card, hiding matching topics across `精选`, `飙升榜`, and `Top 5` (including cached Chinese translations when bilingual is ON) with `已屏蔽 N 条` summary indicator.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 52 Verification & Visual Review (Sprint 2/15)
- **Completed At**: 2026-11-30 01:28 CST (Rollout line 18049, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (62/62 files, **1,453/1,453 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round52-qa/desktop-light-quality-filter.png` and `mobile-dark-mute-panel.png`:
    - `过滤低质` toggle cleanly filters gossip/giveaway/fluff posts while protecting tech/AI/finance/science/public-safety topics.
    - Right-rail `关注词 | 屏蔽词` dual-tab panel hides muted keywords across `精选`, `飙升榜`, and `Top 5` (including cached Chinese translations when bilingual is ON) with `已屏蔽 N 条 ↗` quick jump.
- **Git Commit**: Committing Round 52 before dispatching Round 53 (3/15).

---

## Round 53 (15-Round Content & Semantic Sprint — 3/15): Multi-Platform AI Deep-Dive Styles (公众号深度 / 小红书图文 / 即刻短评 / 视频脚本)

- **Dispatched At**: 2026-11-30 01:30 CST
- **Queued Message ID**: `01a2285b-4a05-7a50-8895-6a5914c4794b`
- **Baseline Rollout Lines**: 18049
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Extend `POST /api/ai/brief` with optional `style` (`wechat` | `xiaohongshu` | `jike` | `video`, safe fallback to `wechat`), caching independently by `topicId + style` with backward compatibility for legacy `wechat` entries.
  2. Add compact 4-style selector in Detail Drawer AI Brief panel (persisted to `localStorage`, strictly click-to-generate so switching styles never auto-spends tokens, instant cache hit on previously generated styles, style-labeled Markdown copy & append to notes).
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome light/dark/mobile checks.


### Round 53 Verification & Visual Review (Sprint 3/15)
- **Completed At**: 2026-11-30 01:37 CST (Rollout line 18358, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (63/63 files, **1,484/1,484 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round53-qa/desktop-light-xiaohongshu.png` and `mobile-dark-style-picker.png`:
    - 4-style segmented pills (`公众号深度` / `小红书图文` / `即刻短评` / `视频脚本`) render cleanly on both 1440px desktop and 390px mobile without horizontal overflow.
    - Switching styles queries cache only (0 extra LLM calls); active generation isolates responses per `topicId + style`; copy & append-to-notes include style labels (`## AI 深度拆解（公众号深度）`).
- **Git Commit**: Committing Round 53 before dispatching Round 54 (4/15).

---

## Round 54 (15-Round Content & Semantic Sprint — 4/15): Cross-Region Info-Gap Highlights & Quick Filter

- **Dispatched At**: 2026-11-30 01:38 CST
- **Queued Message ID**: `01a22863-789a-70a0-bbfd-8751d08dda7f`
- **Baseline Rollout Lines**: 18358
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Add deterministic zero-Token cross-region info-gap classifier (`src/lib/engine/info-gap.ts`) tagging `overseas-to-cn` (`海外已爆 · 国内空白`), `cn-to-overseas` (`国内已爆 · 海外少见`), `cross-region` (`海内外共振`), and `none` (strictly excluding `lowSignal` topics), plus `pickInfoGapHighlights(topics, limit = 3)`.
  2. Surface a compact, collapsible `跨区信息差亮点` strip at the top of `精选` (persisted collapse state, bilingual title support, 1-click open Detail Drawer), a `信息差` quick filter toggle synced to `?infogap=1`, and a cross-region callout line inside Detail Drawer.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome 4-group visual QA (`/tmp/trendgap-round54-qa/`).


### Round 54 Verification & Visual Review (Sprint 4/15)
- **Completed At**: 2026-11-30 01:45 CST (Rollout line 18645, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (65/65 files, **1,518/1,518 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round54-qa/desktop-light-highlights.png` and `mobile-dark-highlights.png`:
    - `跨区信息差亮点` renders as a sleek 3-column strip on desktop and clean 3-row stack on 390px mobile, prioritizing 2 `海外已爆 · 国内空白` + 1 `国内已爆 · 海外少见` while excluding `lowSignal` topics.
    - Bilingual translated titles, `收起` persisted collapse, Detail Drawer cross-region callout, and `信息差` (`?infogap=1`) quick filter all verified cleanly.
- **Git Commit**: Committing Round 54 before dispatching Round 55 (5/15).

---

## Round 55 (15-Round Content & Semantic Sprint — 5/15): Balanced 30+30 Semantic Candidate Window + Daily Digest Low-Signal Exclusion & Info-Gap Editor Intro

- **Dispatched At**: 2026-11-30 01:46 CST
- **Queued Message ID**: `01a2286a-b9c4-77b0-99f3-13d07acd818c`
- **Baseline Rollout Lines**: 18646
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Upgrade `semantic-cluster.ts` candidate window to exclude `lowSignal` topics and balance up to 30 overseas + 30 CN non-low-signal topics (backfilling up to 60 if one side is short) so overseas-vs-CN pairs reliably meet in the same semantic clustering window.
  2. Auto-exclude `lowSignal` topics from Daily Digest selection (`reports.ts`) with safe fallback if all items are low-signal, and enrich digest context with top cross-region info-gap & semantic resonance highlights.
  3. Inject cross-region info-gap + semantic resonance context into `POST /api/ai/digest-intro` and add click-only `force: true`「重新生成」button on the editor intro card.
  4. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome 4-group visual QA (`/tmp/trendgap-round55-qa/`).


### Round 55 Verification & Visual Review (Sprint 5/15)
- **Completed At**: 2026-11-30 01:55 CST (Rollout line 18897, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (66/66 files, **1,543/1,543 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round55-qa/desktop-light-regenerated.png` and `mobile-dark-regenerated.png`:
    - `semantic-cluster.ts` now excludes `lowSignal` topics and balances up to 30 overseas + 30 CN candidates (backfilling up to 60).
    - Daily Digest automatically excludes `lowSignal` topics, displays `跨区观察` (`海外→国内`, `国内→海外`, `语义共振`), and passes that context into `POST /api/ai/digest-intro` with click-only `重新生成` (`force: true`) preserving old copy on failure.
- **Git Commit**: Committing Round 55 before dispatching Round 56 (6/15).

---

## Round 56 (15-Round Content & Semantic Sprint — 6/15): Vertical Focus Presets (主攻赛道偏好加权)

- **Dispatched At**: 2026-11-30 01:56 CST
- **Queued Message ID**: `01a22873-5580-7a63-a478-515c8abf55d6`
- **Baseline Rollout Lines**: 18897
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Add zero-Token vertical focus matcher & soft boost (`all` | `ai` | `dev` | `biz` | `tech`) matching category + EN/ZH title/summary keywords while strictly denying boost to `lowSignal` topics.
  2. Soft-boost matching topics in `精选` composite sort and `跨区信息差亮点` selection without hard-hiding major breaking news; surface a compact `赛道` selector next to the sort dropdown, subtle `主攻` badge on matched cards, filter summary reset, `localStorage` persistence, and `?focus=` URL deep-link sync.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome 4-group visual QA (`/tmp/trendgap-round56-qa/`).


### Round 56 Verification & Visual Review (Sprint 6/15)
- **Completed At**: 2026-11-30 02:02 CST (Rollout line 19157, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (67/67 files, **1,578/1,578 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round56-qa/desktop-light-ai.png` and `mobile-dark-tech.png`:
    - Compact `赛道` selector sits cleanly alongside `综合` sort and search on both 1440px desktop and 390px mobile with 0px horizontal overflow.
    - Soft +18 boost reorders `精选` and `跨区信息差亮点` without hiding major breaking news, strictly excludes `lowSignal` posts (even when containing track keywords like "Claude"), renders a subtle `主攻` badge on matched cards, and syncs to `?focus=` + `localStorage`.
- **Git Commit**: Committing Round 56 before dispatching Round 57 (7/15).

---

## Round 57 (15-Round Content & Semantic Sprint — 7/15): Editorial Value Score, Detail Drawer Breakdown & Sort by Editorial Value

- **Dispatched At**: 2026-11-30 02:03 CST
- **Queued Message ID**: `01a22879-fb8b-7461-8f62-bce7d5d8da33`
- **Baseline Rollout Lines**: 19157
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Add deterministic zero-Token `editorial-value.ts` scoring 0–100 (`high` >= 78 `高优先` / `medium` 58–77 `值得跟进` / `watch` < 58 `观察参考`) across 4 transparent dimensions (velocity, content gap, cross-platform/info-gap/semantic resonance, and signal quality), capping `lowSignal` topics strictly inside `watch`.
  2. Render a compact 4-dimension「创作价值评估」breakdown inside Detail Drawer, and add `按创作价值` (`?sort=value`) sort option in `精选` (with subtle `价值 XX` badge when active and vertical-focus soft boost compatibility).
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome 4-group visual QA (`/tmp/trendgap-round57-qa/`).


### Round 57 Verification & Visual Review (Sprint 7/15)
- **Completed At**: 2026-11-30 02:11 CST (Rollout line 19519, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (68/68 files, **1,614/1,614 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round57-qa/desktop-light-value.png` and `mobile-dark-detail.png`:
    - `editorial-value.ts` scores 0–100 across 4 transparent dimensions (velocity 30 + gap 35 + cross-platform/info-gap 20 + signal quality 15) and caps `lowSignal` topics strictly within `watch` (<= 57), sinking velocity-100 giveaway/gossip posts to the bottom under `按创作价值`.
    - Detail Drawer renders a crisp 2x2「创作价值评估」breakdown card (`87 / 100 · 高优先`) on both desktop and 390px mobile with 0px horizontal overflow; `?sort=value` syncs and restores cleanly.
- **Git Commit**: Committing Round 57 before dispatching Round 58 (8/15).

---

## Round 58 (15-Round Content & Semantic Sprint — 8/15): Low-Signal Quality Classifier 2.0 & Transparent Reason Badges

- **Dispatched At**: 2026-11-30 02:11 CST
- **Queued Message ID**: `01a22881-b7da-79b1-90bb-ac36077b040f`
- **Baseline Rollout Lines**: 19519
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Upgrade `quality.ts` with clickbait & promo/affiliate patterns and structured `lowSignalReason` (`gossip` / `giveaway` / `clickbait` / `promo` / `fluff`) while maintaining strict false-positive protection for tech/AI/dev/finance/science/public-safety posts and backward compatibility with legacy snapshots.
  2. Display subtle muted `低质 · <原因>` badges on flagged feed cards when `过滤低质` is OFF, and show exact matched category inside Detail Drawer's「创作价值评估 → 信号质量」cell.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome 4-group visual QA (`/tmp/trendgap-round58-qa/`).


### Round 58 Verification & Visual Review (Sprint 8/15)
- **Completed At**: 2026-11-30 02:19 CST (Rollout line 19901, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (68/68 files, **1,698/1,698 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round58-qa/desktop-light-badges.png` and `mobile-dark-detail.png`:
    - `quality.ts` cleanly distinguishes all 5 categories (`娱乐八卦`, `抽奖营销`, `标题党`, `广告引流`, `灌水闲聊`) while protecting tech/AI/finance/science/public-safety posts (e.g. `震惊！Rust 异步内存泄漏排查实录` and `AI 提示词工程免费教程` remain untouched).
    - Clickable muted `低质 · <原因>` pills appear when `过滤低质` is OFF, and Detail Drawer's「信号质量」cell explicitly names the matched rule.
- **Git Commit**: Committing Round 58 before dispatching Round 59 (9/15).

---

## Round 59 (15-Round Content & Semantic Sprint — 9/15): Cross-Source Near-Duplicate Headline Deduplication & Canonical Title Selection

- **Dispatched At**: 2026-11-30 02:20 CST
- **Queued Message ID**: `01a22889-c1a3-7372-8483-40d9f981eafe`
- **Baseline Rollout Lines**: 19901
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Upgrade deterministic headline normalization & near-duplicate clustering in `topics.ts` (zero Token): strip media/community prefixes (`Show HN:`, `【快讯】`, `如何评价`, etc.) for matching keys only, unify CJK/ASCII punctuation & spacing, merge high-similarity EN/ZH cross-source rewrites with strict version/model-number conflict guards (`GPT-4` vs `GPT-5`, `M4` vs `M5`, `iPhone 16` vs `17`) and short-headline guards, and pick the cleanest canonical display title.
  2. Add comprehensive positive/negative unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome 4-group visual QA (`/tmp/trendgap-round59-qa/`).


### Round 59 Verification & Visual Review (Sprint 9/15)
- **Completed At**: 2026-11-30 02:28 CST (Rollout line 20216, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (69/69 files, **1,768/1,768 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round59-qa/desktop-light-expanded.png` and `mobile-dark-versions.png`:
    - `title-match.ts` + `topics.ts` cleanly deduplicate cross-source rewrites across IT之家/知乎热榜/百度热搜/抖音热榜 and overseas RSS/HN while choosing the cleanest prefix-free canonical headline and preserving original titles in expandable sibling discussions.
    - Version/model-number conflict guard keeps `iPhone 16` vs `iPhone 17`, `GPT-4` vs `GPT-5`, `M4` vs `M5`, and `Claude 3.5` vs `Claude 4` strictly separate across all clustering entry points.
- **Git Commit**: Committing Round 59 before dispatching Round 60 (10/15).

---

## Round 60 (15-Round Content & Semantic Sprint — 10/15): Boilerplate Excerpt Replacement, Cross-Source Real Excerpt Promotion & Structured Highlights

- **Dispatched At**: 2026-11-30 02:29 CST
- **Queued Message ID**: `01a22891-beff-7403-ad48-88e7148e4cae`
- **Baseline Rollout Lines**: 20216
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Add `src/lib/engine/excerpt.ts` to detect boilerplate/template summaries (Baidu/Douyin rank placeholders, `来自 xxx，收录于 xxx`, bare URLs, title duplicates), promote real excerpts from sibling posts inside merged clusters, and generate transparent zero-Token structured `看点：` context lines when all sources lack real excerpts (without wasting translation quota on Chinese synthesized lines).
  2. Integrate seamlessly into `topics.ts`, `feed.tsx`, and `detail.tsx`.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome 4-group visual QA (`/tmp/trendgap-round60-qa/`).


### Round 60 Verification & Visual Review (Sprint 10/15)
- **Completed At**: 2026-11-30 02:37 CST (Rollout line 20567, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (70/70 files, **1,815/1,815 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round60-qa/desktop-light-feed.png` and `mobile-dark-feed.png`:
    - `excerpt.ts` replaces boilerplate rank/URL placeholders with attributed real sibling excerpts (`IT之家摘要：...`, `Ars Technica摘要：...`) when available, and synthesizes factual zero-Token `看点：` summaries otherwise without wasting translation quota on Chinese synthesized text.
- **Git Commit**: Committing Round 60 before dispatching Round 61 (11/15).

---

## Round 61 (15-Round Content & Semantic Sprint — 11/15): Rising Keyword / Watchword Denoising & One-Click Mute from Detail Drawer

- **Dispatched At**: 2026-11-30 02:38 CST
- **Queued Message ID**: `01a22899-de31-7533-a344-f0de89810413`
- **Baseline Rollout Lines**: 20567
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Denoise「跨平台飙升词」and「关注词推荐」by excluding `lowSignal` topic contributions, excluding user-muted words, and expanding EN/ZH stopword/generic verb lists (`不知道`, `资料`, `抽奖`, `adds`, `using`, `today`, etc.) while keeping real tech entities/brands.
  2. Add 1-click mute/unmute toggle on `#topic` tags inside Detail Drawer synced live with the right-rail `屏蔽词` panel (with clear 12-word limit feedback).
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome 4-group visual QA (`/tmp/trendgap-round61-qa/`).


### Round 61 Verification & Visual Review (Sprint 11/15)
- **Completed At**: 2026-11-30 02:45 CST (Rollout line 20784, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (70/70 files, **1,832/1,832 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round61-qa/desktop-light-rail.png` and `mobile-dark-limit.png`:
    - `跨平台飙升词` and `关注词推荐` cleanly exclude `lowSignal` topic words, user-muted words, and generic EN/ZH stopwords (`不知道`, `资料`, `adds`, `makes`, `using`, `new`), leaving pure tech/domain entities.
    - Detail Drawer `#topic | 屏蔽` split pills toggle live mute/unmute with clear inline 12-word limit feedback and 0px horizontal overflow on 390px mobile.
- **Git Commit**: Committing Round 61 before dispatching Round 62 (12/15).

---

## Round 62 (15-Round Content & Semantic Sprint — 12/15): Structured Multi-Style AI Brief Archive in Saved Library, Search & Markdown/JSON Export

- **Dispatched At**: 2026-11-30 02:46 CST
- **Queued Message ID**: `01a228a1-069a-7081-a875-62e4f63c7cba`
- **Baseline Rollout Lines**: 20784
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Extend saved library records (`library.ts`, `backup.ts`) with backward-compatible optional `savedBriefs` keyed by style (`wechat` | `xiaohongshu` | `jike` | `video`), plus「存入选题库」action in Detail Drawer AI Brief panel (auto-bookmarking if unsaved).
  2. Render compact collapsible `已存 AI 拆解 · N 份` viewers inside `选题库` cards (0 network calls on switch, 1-click copy/remove, included in library keyword search), and include `savedBriefs` in Markdown export & JSON backup/restore.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome 4-group visual QA (`/tmp/trendgap-round62-qa/`).


### Round 62 Verification & Visual Review (Sprint 12/15)
- **Completed At**: 2026-11-30 02:52 CST (Rollout line 21055, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (70/70 files, **1,853/1,853 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round62-qa/desktop-dark-library-wechat.png` and `mobile-dark-library-xiaohongshu.png`:
    - `已存 AI 拆解 · 2 份` expands cleanly inside `选题库` cards on both desktop and 390px mobile with local style switching (0 network requests), copy/remove actions, search indexing, Markdown export, and backward-compatible JSON backup/restore.
- **Git Commit**: Committing Round 62 before dispatching Round 63 (13/15).

---

## Round 63 (15-Round Content & Semantic Sprint — 13/15): Per-IP Sliding-Window Rate Limiting on AI & Translation Endpoints + Graceful 429 UI

- **Dispatched At**: 2026-11-30 02:53 CST
- **Queued Message ID**: `01a228a7-de46-7461-b6ed-3fbb1438b463`
- **Baseline Rollout Lines**: 21056
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Add memory-bounded per-IP sliding-window rate limiter (`src/lib/rate-limit.ts`) protecting uncached LLM calls on `/api/ai/brief` (12/10m), `/api/ai/digest-intro` (6/10m), and `/api/translate` (30/10m) while letting cache hits bypass rate-limit consumption completely, returning HTTP 429 with `Retry-After` and Chinese error copy.
  2. Gracefully display 429 Chinese guidance in Detail Drawer AI Brief and Daily Digest Editor Intro (preserving existing cached briefs/intros), and fall back quietly to original text on translate 429 without console errors.
  3. Add Vitest unit tests, verify `npm test` (0 stderr), `npm run build`, and Chrome 4-group visual QA (`/tmp/trendgap-round63-qa/`).


### Round 63 Verification & Visual Review (Sprint 13/15)
- **Completed At**: 2026-11-30 03:02 CST (Rollout line 21410, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (71/71 files, **1,884/1,884 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round63-qa/desktop-dark-brief-limit.png` and `mobile-dark-digest-limit.png`:
    - Per-IP sliding-window rate limiter (`rate-limit.ts`) protects `/api/ai/brief` (12/10m), `/api/ai/digest-intro` (6/10m), `/api/translate` (30/10m), and background semantic clustering while letting cache hits and in-flight deduplication bypass quota.
    - 429 responses include `Retry-After` and clean Chinese guidance (`请求过于频繁，请 60 秒后再试。`), preserving existing briefs/intros/original text cleanly on desktop and 390px mobile.
- **Git Commit**: Committing Round 63 before dispatching Round 64 (14/15).

---

## Round 64 (15-Round Content & Semantic Sprint — 14/15): Live 16-Source Corpus Quality Audit & Rule Calibration

- **Dispatched At**: 2026-11-30 03:03 CST
- **Queued Message ID**: `01a228b0-d0a8-7b83-9324-29e0e160285a`
- **Baseline Rollout Lines**: 21410
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Audit real live 16-source snapshot across `quality.ts`, `excerpt.ts`, `keywords.ts`, `title-match.ts`, `info-gap.ts`, and `editorial-value.ts` to fix real-world edge cases (missed low-signal posts / false positives, residual boilerplate excerpts or HTML entities, noisy rising/watchword fragments, missed near-duplicate merges, and ranking calibration).
  2. Lock every live-corpus finding into Vitest regression tests, verify `npm test` (0 stderr), `npm run build`, and Chrome 4-group visual QA on live 16-source data (`/tmp/trendgap-round64-qa/`).


### Round 64 Verification & Visual Review (Sprint 14/15)
- **Completed At**: 2026-11-30 03:15 CST (Rollout line 21899, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (71/71 files, **1,943/1,943 tests passed**, `vitest_stderr_bytes = 0`) and `npm run build` (clean production build).
  - Visually inspected `/tmp/trendgap-round64-qa/desktop-light-featured.png` and `mobile-dark-merged-news.png`:
    - Live 16-source snapshot (15/16 active, 455 raw items -> 450 topics, 51 high-score content gaps, 8 golden topics, 5 cross-platform clusters) audited and calibrated cleanly.
    - Low-signal detection expanded from 1 -> 9 real hits (catching Dev.to pet posts & Bilibili AI covers without false positives); 少数派 `查看全文` boilerplate dropped 10 -> 0; grapheme-safe truncation applied to 33 long excerpts; noisy rising words (`often`/`dev`/`tiny`/`hard`) purged; 3 false merges split and Baidu+Douyin same-match sports news cleanly merged.
- **Git Commit**: Committing Round 64 before dispatching Final Round 65 (15/15).

---

## Round 65 (15-Round Content & Semantic Sprint — 15/15, Final Sprint Round): Full-Site 4-Tab E2E Regression, Polish & README Sync

- **Dispatched At**: 2026-11-30 03:16 CST
- **Queued Message ID**: `01a228bc-a6a2-7120-8aeb-b5eeaf63a52c`
- **Baseline Rollout Lines**: 21899
- **Directive Summary** (dispatched in Chinese to thread `code`):
  1. Run full-site 4-tab (`精选`, `飙升榜`, `缺口日报`, `选题库`) + Detail Drawer end-to-end joint regression in real Chrome (1440px desktop & 390px mobile, light & dark, 0 real LLM calls) combining all Rounds 51–64 capabilities (`过滤低质`, `信息差`, `按创作价值`, `主攻赛道`, `双语对照`, 1-click mute, 4-style AI brief archive, Markdown/JSON export, rate-limit readiness).
  2. Fix any subtle edge-case glitches found during joint E2E QA, sync `README.md` with Rounds 51–65 features & env vars (zero secrets), verify `npm test` (0 stderr), `npm run build`, and `git diff --check`, saving artifacts to `/tmp/trendgap-round65-qa/`.


### Round 65 Verification & Final 15-Round Sprint Sign-Off (Sprint 15/15 — COMPLETE)
- **Completed At**: 2026-11-30 03:25 CST (Rollout line 22299, `task_complete`)
- **Orchestrator Verification**:
  - Independently ran `npm test` (71/71 files, **1,946/1,946 tests passed**, `vitest_stderr_bytes = 0`), `npm run build` (clean production build), and `git diff --check` (0 issues).
  - Visually inspected `/tmp/trendgap-round65-qa/desktop-light-writing-library.png` and `mobile-dark-writing-digest.png`:
    - All 4 tabs (`精选`, `飙升榜`, `缺口日报`, `选题库`) + Detail Drawer pass 40 layout checks across 1440px desktop & 390px mobile (light & dark) with **0px horizontal overflow, 0 console errors/warnings, 0 failed asset loads**.
    - Single batch cache lookup on Detail Drawer open (`0` extra requests when switching styles), cross-source highlight attribution polished, and `README.md` fully synced with Rounds 51–65 features & env vars (0 secrets).
- **Git Commit**: Final commit for the 15-round Content Quality & Semantic Intelligence Sprint (Rounds 51–65). Dispatching STOPPED per user instruction.
