# 发布步骤（Wei 确认后执行，本文件不含任何账号凭据）

前置：账号 v-cloud 已注册；收款 KYC（Veriff 身份验证）完成前可上架、不可提现。

## 1. 推送代码（二选一）
- A. Apify CLI：`npm i -g apify-cli` → `apify login`（Wei 本人输 token）→ 本目录 `apify push`
- B. GitHub：把本目录推到 Wei 的 GitHub 仓库 `website-contact-extractor`，Console 里 Create Actor → From Git repository
- 本地已验证：`node --test` 15/15 通过（注入 fetch 夹具，无网络）；未发布、未推送。

## 2. Console 配置
- Actor 设置：内存 512 MB（actor.json 已默认），超时 3600s
- 先用默认输入（example.com / apify.com）跑一次，确认 dataset 有 2 行、pagesScanned ≥ 1、socials 结构正常
- 再用 2–3 个真实公司站试跑，人工核对邮箱/电话/社媒是否与官网一致

## 3. Monetization（Pay-per-event）
- Console → Actor → Monetization → Pay per event
- 新建事件名必须与代码一致：`page-scanned`（每成功抓取一页计一次；robots.txt 与失败页不计费）
- 定价（每页 / 每 1,000 页）：
  - Free $0.00070/页（$0.70 / 1k 页）
  - Bronze $0.00060/页（$0.60 / 1k 页）
  - Silver $0.00052/页（$0.52 / 1k 页）
  - Gold $0.00045/页（$0.45 / 1k 页）
- 竞品锚点：vdrmota/contact-info-scraper Free $2.00/1k 页、Gold $1.05/1k 页（70,151 总用户、30 天 3,701 用户，dev.to 2026-11-30 数据）；subimpact 约 $0.80/1k。本 Actor 定价约为头部竞品 Free 档的 1/3、Gold 档的 43%，主打低价走量。
- 保留 `apify-actor-start` 默认事件价即可
- 利润公式：0.8 × 事件收入 − 平台成本；本 Actor 512MB、纯 HTTP 抓取无浏览器，单页算力成本极低；上架后用真实运行的 compute units 核对一遍再决定是否调价
- 只有付费计划用户的运行计入收益；免费用户不产生收入也不扣成本
- 提现：PayPal/Wise $20 起、月结，须先完成 KYC 身份验证

## 4. Store 上架
- 标题/描述已写在 actor.json 与 README（英文营销文案，含 email extractor / contact details scraper / lead generation 关键词）
- 分类建议：Lead generation / Marketing / Web scraping
- 发布到 Store 后用付费账号视角检查定价展示；观察 2 周运行量与搜索词

## 风险与诚实预期
- 该品类需求真实（头部竞品 7 万+用户）但竞争也强；低价 + Cloudflare 邮箱解码 + 社媒全覆盖是差异点，不保证排名与销量，中位数开发者收入接近 $0
- 无 JS 渲染：重 JS 站点可能漏抓，README 已如实说明，避免差评
- 合规：默认尊重 robots.txt、只抓用户提供的公开页面；README 含 GDPR/反垃圾说明，责任在使用者
