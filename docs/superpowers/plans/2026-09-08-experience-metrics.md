# 匿名体验指标与轻量反馈实施计划

> **For agentic workers:** 使用 superpowers:subagent-driven-development 或 superpowers:executing-plans，测试先行；当前仅授权本地实现与隔离验收，不提交、不部署、不启用生产采集。

**Goal:** 为原评审的七项体验指标及 C5 限流命中提供最小第一方数据闭环，并保留真人/真机和真实基线的未完成状态。

**Architecture:** 玩家主动同意与服务端开关双门禁。独立随机标识不复用榜单 deviceId；仅发送固定字段事件，不记姓名、URL、IP、输入轨迹或自由文本到事件库。HTTP 入口会短暂在内存中按网络地址限流，宿主既有访问日志另行管理。客户端队列有界、失败保留本页可重试；服务端去重、限制体积/速率/容量，文件和 D1 各自持久化。分析通过管理员离线导出，不开放公共明细查询。

**Tech Stack:** 现有 ES Modules / Node test / 文件服务 / Cloudflare D1 / 原生表单 / Python Playwright。无新付费或跟踪服务。

## 口径与限制

- 默认关闭。未同意时不创建统计标识、不写统计事件、不请求统计接口。主动选择后先查询第一方可用性；服务端未开启不产生 POST。撤回中止请求并丢弃队列，不声称能撤销已经送达的请求。
- 随机标识与同意仅保存在当前浏览器，30 天后重新选择；拒绝、损坏或不可写存储时不悄悄创建另一身份。清存储、多个浏览器/设备造成重复人数。GPC / DNT 阻止采集；只描述行为，不宣称法律认证。
- 同次访问为同一页面生命周期，刷新/新标签为新访问；后台恢复不伪造新开局且不算再次游玩。UTC 跨日后旧局实际移动或新攻击才发绑定 runId 的 active_day；次日真正新开局也算再次游玩。次日分母只用窗口内有首日开局证据的成熟 cohort，未成熟/缺证据分列。此口径在第三十轮纠正；第二十九轮的访问口径不符合原评审。
- 仅主动同意样本：不能代表全量访客。首次访问日开始率、首次游玩日满一分钟参与率、结束后同页主动重开率均按随机标识去重，并展示分子/分母；无样本为 null，不为 0%。
- 单局有效分钟排除隐藏、暂停、波间选择/弹窗，前台冻结思考与操作教学计入；不累加两局各 30 秒冒充一局满分钟。
- 短局普通/每日按模式与规则版本分开。通关、死亡阶段、明确返回菜单分开计数。关页未收到结算为 unfinished，不能推断成主动退出或死亡。
- 入口可操作准备（事件已绑定、主入口已启用后的首帧）与首次有效操作（navigation 至首次实际位移/有效攻击）分别记录，后者含人的反应等待，不冒充纯加载完成时间。另保留现有受控冷/暖启动实验；浏览器无法确证整站缓存/硬件能力时标为 unknown，不指纹识别。实际可操作准备时点与首次动作的区分须在实现/报告中保持。
- 反馈为胜败结算主操作之后的可选固定选项：放松感、死亡原因理解；不弹窗、不强迫回答。每局最多一次反馈，重试不重复统计；明确退出直接回菜单，不弹反馈。
- 服务器分析窗口为近 30 天，过期数据在写入时清理；不承诺离线期间物理自动清理。原始存储不公开。输送失败、未同意、清存储和封页丢事件限制必须随报告输出。

## 固定事件契约

```js
// 批量 1..16 个事件；id / visitId / participantId / runId 为独立 UUID。
{ version: 1, participantId, events: [{ id, visitId, day: '2026-09-08', type, data }] }
// type -> data （拒绝任何多余字段）
// visit: { firstVisitDay, firstPlayDay: null | day, device, network, cache }
// device = pointer/touch/mixed/unknown; network = slow/fast/offline/unknown
// cache = network/cached/unknown（只描述文档缓存，不等于整个游戏冷/暖缓存）
// active_day: { runId }（跨 UTC 日的旧局真实有效动作，不新增 visit/run；明确在结算日之后或冲突终局不计）
// ready: { ms }（入口可操作准备，仅一次，0..8h）
// first_input: { ms }（首次实际有效操作，含人为反应等待，不等于纯加载耗时）
// run_start: { runId, mode, ruleVersion }
// mode = quick/daily/normal/survival/resumed
// ruleVersion = quick-v1/daily-v1/ranked-v2/ranked-v2/campaign-resume-v1
// run_minute: { runId }
// run_end: { runId, outcome: victory/death/quit, stage: 0..999 }
// restart: { previousRunId, runId }
// feedback: { runId, relaxed: null|1|2|3, understood: null|1|2|3 }
// rate_limit: { mode: normal/survival }
```

## 执行与验收

- [x] 1. `js/shared/experience-metrics.js` + `tests/experience-rules.test.mjs`：先断言缺失导出失败，再实现严格批量校验与七项离线汇总。测试拒绝额外个人字段/非法日期/版本/关系、去重重放、无分母、次日未成熟、未结束局不能算主动退出。示例：`assert.equal(summarizeExperience([]).startRate.rate, null)`。运行 `node --test tests/experience-rules.test.mjs`。
- [x] 2. `js/game/experience-client.js` + `tests/experience-client.test.mjs`：同意、双门禁、存储失败、撤回与迟到响应、超时覆盖响应体、有界队列、分钟和重开/反馈幂等。默认构造后调用真实 start/end/flush，断言统计请求及统计写入均为 0，再实现使它通过。
- [x] 3. `server/experience-store.mjs`、`worker/experience-store.js`、`server.mjs`、`worker/index.js`、`db/schema.ts` 与迁移：复用既有 JSON/Origin 防护，新增 `/api/experience` GET 可用性及 POST 批量接收，默认关闭，非公开事件读取。文件与真实本地 SQLite/D1 验证失败恢复、幂等及限额；不改榜单行为。
- [x] 4. `js/game/game-engine.js`、`js/main.js`、`js/game/ui-controller.js`、`index.html`、`style.css`：实际开局/时钟/结算/退出/限流/首次动作接线；原生同意控制、状态和可选反馈。真实引擎验证暂停、隐藏、局间选择和死亡边界；默认旧流程保持无统计 POST。
- [x] 5. `scripts/report-experience.mjs` 与 `scripts/experience-audit.py`：只读取显式本机导出文件，输出有口径/样本限制的汇总；浏览器分别验收关闭、服务器关闭、主动参与、失败重试、撤回、可选反馈与横竖布局。全部事件使用隔离存储，构造状态明确标注，不伪造真人反馈。
- [x] 6. Luna / medium 定向规格审查通过后做质量审查；修复后运行全套测试、生产构建、入口预算及新增浏览器检查。同步 README、实施进展、原文对照表和 CI。未经新改动/失败不重复扩大验证。

## 非本轮可以声称的结果

第二十九轮历史证据：1153/1153 Node 回归、构建、入口预算；`experience-round29-verified/report.json` 11 组浏览器/8 图；`experience-d1-round29/report.json` 5 组实际本地 workerd/D1。其访问回访口径已由第三十轮纠正，不作为原文“再次游玩”的通过证据。

第三十轮最终证据：1164/1164 Node 回归、构建与入口预算；`experience-round30-verified/report.json` 12 组浏览器/8 图，新增真实开局/输入与仅回前台的跨日区分；`experience-d1-round30/report.json` 6 组实际本地 workerd/D1，服务端构建 SHA256 与最终一致。真实动作与致死碰撞同帧的新增失败回归已修复，记录顺序为 `active_day` → `run_end`；独立 Luna / medium 增量复核通过。QA、临时回环 fixture 和附件接入 CI，远端 CI 未运行；完整口径和边界已同步 README、实施进展及原评审对照表。六项勾选只代表这份本地实现计划，不代表下面的真实数据与完整原评审已完成。

以上功能通过也不等于启用了真实采集、完成七项真实基线、招募真人、真机性能、提高留存或成为热门。整个原评审继续逐项保留，不以本计划替代它。
