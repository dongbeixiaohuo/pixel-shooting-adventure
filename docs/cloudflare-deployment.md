# Cloudflare 独立部署

正式访问地址：<https://ldante.jarvis3000.com/>。

2026-11-01 从已上线的 Sites 版本 8（`a29de14`）部署到用户 Cloudflare 账号。游戏静态资源由 Workers Static Assets 提供，`/api/*` 交给原有 Worker；排行榜使用独立 D1 数据库，页面与 API 同源。

## 配置与发布

- 配置文件：`wrangler.cloudflare.jsonc`。
- Worker：`prism-era-time-hunter`。
- D1：`prism-era-leaderboard`，绑定名 `DB`，创建于 APAC。
- 主要自定义域名：`ldante.jarvis3000.com`，由 Cloudflare 管理 DNS 和 HTTPS；保留 `jarvis3000.com` 的既有绑定。
- 继续使用现有兼容日期，避免迁移时改变运行行为。可选体验统计维持默认关闭。

```powershell
# 登录并核对发布账号
npx wrangler login
npx wrangler whoami

# 首次部署或有新迁移时先执行；Wrangler 跟踪已执行的迁移
npm run db:migrate:cloudflare

# 构建并发布游戏、API 和静态资源
npm run deploy:cloudflare
```

Cloudflare 独立发布必须显式使用 `wrangler.cloudflare.jsonc`。`dist/server/wrangler.json` 是原 Sites 构建元数据，其中的数据库 ID 为 Sites 使用的占位值，不用于这个账号的正式部署。

已有依赖可直接复用；新环境先运行 `npm ci`。账号授权由 Wrangler 保存在用户配置目录，凭据不写入仓库。

## 数据切换

- 原站的 9 条 `leaderboard_entries` 历史记录已迁入新 D1，迁移后逐字段读回完全一致。
- 原站的赛程票据与新站独立；新局使用新站签发的票据。
- 原 Sites 站点保留供回退，两个排行榜数据库在首次迁移后独立运行。
- 浏览器的战役进度、解锁和设置按网站域名保存；旧域名的本机存档仍在旧域名，新域名不会自动读取它。
- 单次迁移快照与核验脚本保存在被 Git 忽略的 `output/cloudflare/`，未将榜单个人记录提交到仓库。

## 验收与后续更新

发布后检查首页、`/api/health`、周挑战和榜单接口，再核对入口 JS 与本地构建文件的 SHA-256。需要在发生访问不稳定的实际网点复测网络效果。

本次已验证：生产构建、入口体积预算、Wrangler dry-run、17 项数据库/Worker 回归测试、8 项入口回归测试，以及 9 条历史成绩的完整迁移。

首次发布版本：`f07f1069-c72a-4b50-86e2-fce7dbbdd357`。当时正式域名 HTTPS 首页、健康接口、周挑战和榜单接口返回 200，线上入口 JS 与本地构建 SHA-256 一致。独立 Chrome 测试完成开局和移动，无页面错误、资源 HTTP 错误或网络写入；截图和回执在 `output/cloudflare/`。

本机配置的代理一度对新域名返回 TLS 错误；使用正常证书校验的直连 HTTP 客户端及独立 Chrome 均已验证成功。各实际网点的访问稳定性仍需实地确认。

后续部署继续使用此配置；回退应用可使用 Wrangler 的版本/回退功能，数据库迁移应按新迁移修复，不能把应用版本回退当作数据库回滚。

## 2026-11-01：二级域名与本机代理例外

用户指定将主要入口改为 `ldante.jarvis3000.com`，已发布版本 `55fd0f9d-c30b-495a-ba50-18bc4a82a624`（100% 流量）。子域名与保留的根域名绑定到同一个 Worker、同一个 D1，无需再次迁移成绩。

用户同时授权该二级域名跳过本机代理：Windows 当前用户的代理例外仅新增 `ldante.jarvis3000.com`，同步默认连接配置，并通知网络组件刷新；代理开关和 `127.0.0.1:7897` 地址未改。原值保存在 Git 忽略目录 `output/cloudflare/proxy-before-ldante-1793527201070.json`。需要撤销时，从代理例外中删除这一项即可；代理软件重新应用系统代理配置时可能覆盖本机例外。

已在使用 Windows 默认代理规则的新进程中验证：该域名解析为直连，其他测试域名仍使用代理；首页、入口 JS、D1 健康接口、榜单接口均返回 200，页面分享元数据使用新入口。复核脚本为本机 `output/cloudflare/verify-ldante-runtime.ps1`；应用内浏览器控制工具超时，未将其算作浏览器验收。
