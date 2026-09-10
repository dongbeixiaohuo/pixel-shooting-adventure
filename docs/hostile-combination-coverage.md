# 后期组合攻击：有限清单与验证边界

专项记录截至：2026-09-08 第三十七轮。下方各轮保留当时的构建、抽样范围与发布状态，不代表当前分支状态。本文补充原评审，不替代其完成标准。

当前核对（第四十一轮）：`codex/quick-play-experience` 已推送到草稿 PR #3，游戏提交 `9b4113a` 的远端 CI 全部通过；其中组合发射/清理 150 组、普通与触控布局的区域/轴向/弹墙预警检查均实际执行。第 40 轮连续输入策略在正式死亡重试保底下，经 11 次重试完成全部 55 关与隐藏试炼，报告为 `output/campaign-input-round40/3502.json`。这不等于所有招式、所有站位的真人反制或真机可读性。原评审明确要求密集场景、小屏、静音与中端手机体验验证，不要求穷举所有招式和站位；下列专项覆盖边界仍需如实保留，但不扩写成原文没有规定的新穷举门槛。最新实现、授权和剩余验收见[实施进展](implementation-progress.md)，没有合并或部署。

## 第三十七轮（追加收口）：移动城门三招的定点反制

`tests/atlas-counterplay.test.mjs` 现为四项真实引擎反制检查，连同门墙预警和同源接招回归共 24/24 通过；原两项的 22/22 为追加前结果。当前运行代码及 `index-Bi9uuM1I.js` 构建未改，没有重跑旧浏览器矩阵或据此宣称新的全套测试总数通过。

| 攻击 | 无应对对照 | 实际输入应对 | 证明范围 |
|---|---|---|---|
| `atlas_gatekeeper/advancing_gate` | 缝外原地开火推进时间，墙穿过玩家碰撞框并实际扣血、消耗命中次数 | 同起点看到真实门缝预警后移入，整面活跃墙经过玩家且无伤、无受击保护 | 换位在该实际站位可行，非远处墙/已过期墙造成的假无伤 |
| `atlas_gatekeeper/gap_laser` | 原地开火，真实激光命中且消耗单次伤害 | 实际预警线穿过起点，侧移后在线外；实弹端点/宽度与最后预警逐项一致，整段生效到清理无伤 | 同源门墙仍存活时的接招、预警几何与侧移，不只判断激光标签 |
| `atlas_gatekeeper/return_gate` | 正常前两招之后的回程墙穿过缝外玩家并扣血 | 看到回程缺口预警后实际纵向移动入缝，整面活跃墙经过无伤 | 三招自然轮换及该缺口/站位，不是直接跳入回程施放状态 |
| `atlas_gatekeeper/gap_laser` 标记弹与后续组合 | 不刀反时标记弹真实命中；只刀反仍会受同次激光伤 | 普通刀弧真正碰到并消除标记弹，随后在门缝内侧移至警告线外，完整激光生效期无伤 | 标记弹并非过期消失，刀反不取消后一招；组合应对可行的定点样例 |

第 40 关场景、Boss 满血/半血/四分之一血量阶段、玩家起点、移除随从和标记弹样例的普通一级近战刀是隔离前提；没有人工给玩家无敌、回血、清攻击或改冷却。正式 `GameEngine.update` 驱动输入、Boss 移动、预警、释放、弹体运动与碰撞，刀反时显式执行正常攻击输入和玩家弹体处理路径；不是原生浏览器输入或真人试验。测试初稿的 null 施放状态、未设置的 expired 字段和浮点严格相等假设已修正，不作为产品缺陷或生产修复证据。

Luna / medium 定向审核提出的预警几何证据缺口已用上述实际线段/站位断言补齐，增量 22 项通过并复核关闭。只读审核未扩大为完整 Boss 或全部攻击验收。

该 Boss 三个档案招式各有至少一个实际反制样例，不能提升为所有站位、不同缺口历史、完整带随从混战或自然击败 Boss。标记弹先命中会产生正常受击保护，因此本检查按弹体伤害命中与组合无伤判定，不把各对照最终总血量简单排行。第 37 轮当时的连续输入证据仅到第 35 关、生命保底尚待确认；第 40 轮的已确认规则及完整脚本流程进展见本文顶部和[实施进展](implementation-progress.md)。真人理解/放松/3–5 分钟、真机/CDN 以及各种站位下的体验仍未由这些专项样例证明。

## 第三十五轮：隐藏 Boss 的现在与停留记忆

最终退出补证构建为 `index-Bi9uuM1I.js`，1209/1209、构建及入口预算通过。`hidden-trial-round35-exit-verified/report.json` / `stop-history-round35-exit-verified/report.json` 各 6/6、共 24 图，无页面错误/意外请求；三尺寸普通/减效中，真实原生暂停菜单退出后，弹体/预警/施放/预约/停点均为零。旧构建的真实退出失败保存在 `hidden-trial-round35-exit-before`。现在 `quit()` 调用既有 Director 清理并丢弃临时弹体/武器效果，不重置存档、成绩或菜单背景。

六项引擎测试补齐低血量 Boss+3 随从真实轮换、12 发环弹方向缺口、刀弧确实同时接触两类实弹而只销掉 parry 类、同一 dodge 弹经真实运动穿过原站位的对照/实际侧移无伤、暂停冻结与退出幂等/新局、最后一击奖励一次。场景与交互站位等明确构造，不代表完整三阶段或自然 55 关通关，也不把方向缺口当作任意距离下真人都能穿过。退出修正前的旧构建浏览器与连续输入报告如下，仅保留为该轮阶段证据；最新边界以本段和 [实施进展](implementation-progress.md) 为准。

隐藏最终 Boss 原本被共享查找识别为普通 `seventh_anchor`，实际释放 `seven_lines`。现在通过显式 `attackProfileId=rift_trial_anchor` 进入独立遭遇档案，高血量三发同时瞄准最旧/最近真实停留点和施放时当前位置，三条 820ms 预警各自锁定；低于 55% 血量加入带缺口环弹。预算/基础伤害/生命不变，但组合和实战压力不是原普通 Boss 的等价替换，仍需真人校准。

范围为 **44 个普通档案 + 1 个隐藏遭遇变体**。本轮普通档案参数未改，第 31/32 轮停点/路线修改仍属于整批未提交分支。下方 25 组合清单、150 组矩阵与 44 档案画廊不自动覆盖隐藏变体，也不作为本轮新构建全部重跑的证明。

`hidden-trial-round35-verified/report.json` 和 `stop-history-round35-verified/report.json` 各 6/6，合计 24 图；同一 `index-CT34hul6.js` / CSS `index-Cmyctt_H.css`，无页面错误或意外请求。真实键盘产生三个停留点，核验各自目标、来源位置、冻结、暂停不造停点和实际发射；隐藏当前目标独立采集自真实更新中的玩家中心。场景/来源/位置/冷却/无敌为构造前提，隐藏随从被隔离，仅覆盖高血量回声；不能声称低血量环弹、完整隐藏战斗或真机/真人反制已通过。最初三项引擎回归中两项先失败后修复，旧最后一击链路原已通过；后续机制补证见 [实施进展](implementation-progress.md)。

三个正式 `runFrame` 连续输入诊断在三次正常检查点重试后到 14/25/19 关死亡，均如实报告未完成；没有注入生命/清场/跳关。策略读取碰撞几何且使用脚本控制，不是真人难度基线。完整 55 关/隐藏试炼仍待验证。

## 第三十四轮：状态区不再覆盖战场（历史）

HUD/指导信息/消息与完整 800×600 画布分区，短横屏使用侧栏并避开触控按钮。标准字号不滚动，200% 文字可滚动且不驱动世界；没有改玩家坐标、碰撞或威胁规则。实际失败到通过证据、Luna / medium 审核范围及回退修正见 [实施进展](implementation-progress.md)。

最终客户端 `index-D3n0Vv33.js` / CSS `index-Cmyctt_H.css`，1199/1199、构建/入口预算通过。`hud-layout-round34-verified/report.json` 为 80/80：整个画布与控件分离、关键状态可见、按钮命中、旋转、放大字体和容器尺寸回退。`player-occlusion-round34-verified/report.json` 为普通第 1 关原生输入 3/3，修正第三十三轮桌面/横屏失败；并非所有精灵像素或真人可读性证明。

`output/playwright/dense-battle-round34-edge-verified/report.json` 为 6/6、18 图，三尺寸普通/减效的完整第 55 关编队；Boss 真实施放、38–73 帧活跃力场接触、越界 0、松手冻结通过，0 页面错误/意外请求。无敌/不开火/低血量 Boss 等构造条件不变。另有三尺寸 21 项实际弹窗回归及真实键盘短局胜利/重开通过；不代表 55 关自然通关。以下第三十一至三十三轮的大矩阵与静态画廊仅为保留基线，本轮没有重新全部运行。

该轮没有完成真人静音小屏/中端手机及完整战役/隐藏战役体验验收，也没有证明所有招式和站位的反制可行性。后者是专项覆盖限制，不是原评审明定的逐招穷举要求。当时仅更新本机预览，未提交、合并或部署；当前状态见本文顶部。

## 第三十三轮：密集编队与贴边力场（历史）

新增 `tests/hostile-player-forces.test.mjs` 10 项和 `tests/hostile-boss-priority.test.mjs` 4 项。前者修复实际拉拽把玩家推出四边及下一帧假移动；后者复现 12 个随从让最终 Boss 等待 60 世界秒仍不施放，并保证修正后 Boss 与随从都持续有出招机会。保留原预算与全场互斥，已经预警的攻击自然完成，不通过取消已有攻击或增加威胁名额放行。Luna / medium 定向审核通过；1198/1198、构建和入口预算通过，客户端 `index-DrGOzaWL.js`，未改 CSS/服务端。

最终 `output/playwright/dense-battle-round33-verified/report.json` 30/30、90 图；`dense-battle-round33-edge-verified/report.json` 6/6、18 图，共 36 组/108 图、0 页面错误/意外请求，同一 `index-DrGOzaWL.js`。四个生存上限编队的最低屏内敌人峰值依次 19/19/24/24，第 55 关为 12；不声称所有 24 单位每帧同时可见。第 55 关 12 个普通/贴边样例均有 Boss 实际弹体；贴边六组约 1.55 世界秒首发，有 39–71 帧与活跃力场矩形接触且无越界，静止冻结通过。两份报告保留每个 4/8/12 世界秒检查点的玩家位置及屏内数量，浏览器为本机 Chrome 152。

`dense-battle-round33-matrix` 为旧构建基础 30/30：只检查实体/预算等，不检查 Boss 实际出招、玩家边界和屏内数量，不能作为本轮新要求的通过证据。`dense-battle-round33-boss-before` 在只有力场修正的 `index-BidKNy7R.js` 明确失败于 Boss 未施放；`dense-battle-round33-top-smoke` 为最终构建单个桌面贴边样例通过，完整证据以上述两份报告为准。最早 `-initial` 的 sources 未定义是测试脚本前提错误，不是游戏错误。

这些检查属于本机 Chrome 静音、实际键盘/RAF 的无敌不射击场景。完整生成的敌人不挪动、不删除、不修改冷却，只有场景/玩家初始位置和最终 Boss 25% 血量是构造前提。屏内矩形数量只是可见密度观测，不是逐像素遮挡、人类可读性、触摸输入或 FPS/温升证明。独立 `player-occlusion-round33-before/report.json` 已用普通第 1 关原生输入复现顶端 HUD 遮挡：桌面/横屏失败，竖屏通过；未注入坐标、敌人、血量。下一步须修正，不能因密集场景的运行不变量通过而将可读性验收勾选完成。

## 第三十二轮最终证据

- 全套 Node 1184/1184，构建与入口预算通过；客户端 `index-kuDYF_YG.js`，CSS `index-2xKDkz50.css`。44 档案画廊本轮重新生成，素材/既有平衡审计通过，不证明真人难度、FPS 或温升。
- `output/playwright/route-memory-round32-verified/report.json`：18/18、18 图，0 页面错误/意外请求。`memory_fry`、`archive_maw`、`mnemosyne` × 三视口 × 普通/减效。正常 RAF 和原生键盘走内部矩形路线，直接观察实际玩家中心与每次采样、施放前后的实体；不写入历史、路径或时钟。迟影冲刺、反向和镜像均检查实际运动在对应路径段上。
- 每个潮汐样例自然经过录制→反向→镜像，过程中实时历史继续变化，回放与镜像瞄准仍复用同一录制。每个路径封存样例自然连续两次施放：本轮预警使用本轮历史，释放后爆炸复用本轮地雷中心与身份，不能继承上一轮。
- 组合回归各 6/6：`output/playwright/route-combinations-round32-verified-archive/report.json`、`route-combinations-round32-verified-mirror/report.json`、`route-combinations-round32-verified-final-boss/report.json`，分别覆盖 `archive_route`、`mirror_tide`、`memory_tide_final` 的发射/清理/预算与独立回放回退。共 18 图、0 页面错误/意外请求。四份最终报告都明确记录同一入口脚本；没有全部重跑下表的 150 组。
- 场景、来源、血量、首轮冷却为隔离前提，保留无敌玩家且不射击。手机仅模拟触控布局，实际输入仍是键盘；不能据此声称完成全关卡、真机或真人反制。截图等待实际背景/角色图片可绘制，全部 API 隔离。

## 第三十一轮保留基线

- 全套 Node 测试 1178/1178，构建与入口预算通过；最终客户端 `index-CClZWL10.js`，CSS `index-2xKDkz50.css`。
- `output/playwright/hostile-combinations-round31-complete/report.json`：150/150、150 张截图，0 页面错误/意外请求。每个组合跨 1280×800、390×844、844×390 及普通/减效共 6 次。目录名 complete 仅表示该有限检查完成，不表示原评审完成。
- `output/playwright/stop-history-round31-final/report.json`：6/6、12 张截图，0 页面错误/意外请求；原生键盘输入与正常 runFrame/RAF。两个最终报告的 `clientScripts` 均读到上述构建，不使用文件日期猜版本。
- 44 档案画廊重新生成；本轮素材校验和平衡审计通过。不将平衡脚本结果冒充真人难度/帧率测量。

## 25 种组合清单（第三十一轮基线，本轮复测项见上）

清单取自第 6–11 章档案中 `actions.length > 1` 的组合。脚本同时检查准确的 `(profileId, patternId)` 集合和数量，新增或删除必须显式更新期望，不能用同样总数掩盖漏项。

| 章节 | 来源 / 组合 | 发射与清理检查 |
|---|---|---|
| 6 | `recall_scribe/three_stops` | 6/6 |
| 6 | `archive_maw/archive_route` | 6/6 |
| 6 | `mnemosyne/mirror_tide` | 6/6 |
| 7 | `northstar_raider/north_dive` | 6/6 |
| 7 | `southstar_dancer/south_arc` | 6/6 |
| 7 | `binary_shard/polar_split` | 6/6 |
| 7 | `fallen_star_twins/crossing_stars` | 6/6 |
| 8 | `fault_ram/ram_wall` | 6/6 |
| 8 | `atlas_gatekeeper/gap_laser` | 6/6 |
| 9 | `slag_runner/entropy_zigzag` | 6/6 |
| 9 | `entropy_bladder/slag_bubble` | 6/6 |
| 9 | `furnace_mender/overload_transfer` | 6/6 |
| 9 | `vulcan_executor/pressure_lane` | 6/6 |
| 9 | `vulcan_executor/overload_mix` | 6/6 |
| 10 | `protocol_warden/guard_mode` | 6/6 |
| 10 | `protocol_seer/intersection_scan` | 6/6 |
| 10 | `protocol_rewriter/cadence_broadcast` | 6/6 |
| 10 | `null_vanguard/echo_protocol` | 6/6 |
| 11 | `null_knight/axis_break` | 6/6 |
| 11 | `zero_cantor/silent_beats` | 6/6 |
| 11 | `whiteout_mimic/thorn_anchor_echo` | 6/6 |
| 11 | `whiteout_mimic/solar_memory_echo` | 6/6 |
| 11 | `null_regent/gravity_gate_final` | 6/6 |
| 11 | `null_regent/anchor_echo_final` | 6/6 |
| 11 | `null_regent/memory_tide_final` | 6/6 |

每一行只证明以下范围：在明确构造的本关真实来源、血量/触发信号/初始序列下，用实际输入管理器的虚拟移动驱动 `GameEngine.update(16)`，观察每个 action 的真实 `castId + actionIndex + visualKind` 实体；不以“已发射索引”充数。检查位置/尺寸/速度/寿命有限、无旧通用弹混入、实体上限 160、威胁账本为非负整数且与 reservations 求和一致、总额度不超 16/22、活跃伤害不超来源预算；自然过期后允许下一次正常 Director 对账，要求预算归零，连续两次 clear 幂等。

组合样例停止自动 RAF 调度入口，以固定步长推进正式移动、AI、导演、运动和碰撞；游戏控制仍启用，玩家设为无敌，不射击、不击杀来源。结束本次招式的恢复后只抑制下一次循环，等待真实实体过期。它不验证完整关卡胜利、持续混战或真人反制。截图前要求已请求的背景/角色图片 complete 且 naturalWidth > 0，再用同一世界状态重绘；不能仅凭 networkidle 认为图片可绘制。

特殊前提及补充断言：

- Atlas：用真实 Director/引擎推进上一招门墙至恢复结束，确认同源墙仍存活，再选择穿隙接招。浏览器缩短接招前冷却以隔离案例；`tests/hostile-combination-lifecycle.test.mjs` 另按自然序列证明不缩短冷却仍能接招，并覆盖异源/未知来源、第二全场与总额度拒绝及重置。
- Furnace mender：保留两名真实同伴，起始第一位同伴与施法者均为 25%、另一位为 50%；施放开始后把第一位恢复满血、另一位降为 10%。节点与连接仍必须绑定最初同伴，不允许预警后改靶。`supportIdentityLocked` 为 6/6 true；该浏览器检查并非治疗量/移速增益的全量验证。
- 三个停留点的正向证明来自独立 stop-history 脚本，不把通用组合脚本中的少量/缺省轨迹历史当作最近三个真实停点。

## 第三十一轮补齐的设计差异

1. **停留记忆**：真实移动后停下才记录中心点，最多 3 个；旧→中→新分别于 0/180/360ms 显影，独立 580ms 预警后发射。世界冻结不推进预警，暂停/隐藏中断的移动不造停点。定向测试精确验证 580/760/940ms，浏览器在帧边界后取样验证顺序、来源起点和冻结目标，不宣称毫秒级实机计时精度。
2. **同源城门接招**：全场机制只排斥其他来源的重大攻击；同一来源允许非全场后续招，仍不能开第二全场或越过总额度。修前真实门墙存活时接招冷却归零但永久等待，墙消失又没有可用门缝。
3. **过载转移对象**：按受伤同伴中的最低血比选择，不比较施法者自身血比；没有有效受伤同伴不生成假节点/连接。施放开始固定同伴身份和空选择，预警后不重新排名，宿主死亡/移除不改绑。

`tests/hostile-stop-history.test.mjs` 5 项、`tests/hostile-combination-lifecycle.test.mjs` 3 项、`tests/hostile-ally-target.test.mjs` 6 项有失败到通过证据。支援原有治疗/增益及节点销毁同帧截断回归仍在 `tests/combat-resource.test.mjs`；不以此替代全部敌人支援语义核验。

第三十二轮新增 `tests/hostile-route-memory.test.mjs` 6 项：有界独立录制/替换/反向/镜像、空与短路线回退、各来源隔离、转阶段/死亡/清理及连续施放边界。录制路线跨普通施放保留；地雷坐标只属于一次施放，结束时清理，不改变旧区域自身快照。未改伤害、弹量、速度、持续时间或威胁数值；镜像与正确爆炸位置恢复会影响实战压力，仍需真人校准。

## 调查记录与禁止外推

- `route-memory-round32-before`：旧构建的普通追游检查通过，地雷/爆炸偏移与反向使用新历史失败，镜像路径为空。`route-memory-round32-repeat-before`：中间构建复现第二轮地雷预警残留。均为失败证据。
- `route-memory-round32-final` 与不含 `verified` 的三个 `route-combinations-round32-*` 为连续施放清理修正前的中间构建；前者仅覆盖每样例一次地雷施放。最终证据只用本节上方四份带 `verified` 的报告，各轮使用独立目录，不把旧截图混算本轮。

- `hostile-combinations-round31-initial` / `-reconcile`：分别暴露对账顺序取样和缺少前置门墙的 QA 前提问题。
- `-prerequisites` / `-gate-before`：实际预算误挡；`-built` / `-transfer-trace`：实际同血量选择缺陷；`-host-lock-before`：实际预警改靶。均为失败调查，不作通过证据。
- `-verified` 是身份冻结修正前的 150 组；`-final` / `-assets-ready` 虽在最终代码通过行为检查，部分截图仍是图片未完成时的占位画面。最终画面证据只采用 `-complete`；`-image-ready-gate` 为该问题的六组定向复核。
- 所有 API 请求隔离为本机测试响应，非同源静态 GET 被阻断；未上传成绩/写生产数据库。桌面 Chrome 152 的触控布局模拟不是 Android/iOS/微信实机，也不是多来源密集战斗。不能用此处峰值实体数推导实际 FPS/温升。
- **仍未完成**：上述三个来源之外的逐招完整行为与反制、多单位交错/静音密集小屏、完整 55 关及隐藏战役；10–20 名新玩家理解/放松/复玩与 3–5 分钟节奏；真机与生产 CDN。本轮也不证明三个来源的全部反制或不同玩家路线下的难度平衡，原评审整体目标保持未完成。

## 重跑与 CI

在已构建的本机预览运行（以下以 49512 为例）：

```powershell
npm run qa:stop-history -- http://127.0.0.1:49512/
npm run qa:hidden-trial -- http://127.0.0.1:49512/
npm run qa:route-memory -- http://127.0.0.1:49512/
npm run qa:dense-battle -- http://127.0.0.1:49512/
npm run qa:dense-battle -- http://127.0.0.1:49512/ --level 55 --top-edge --output output/playwright/dense-battle-edge
npm run qa:hostile-combinations -- http://127.0.0.1:49512/
```

默认报告分别在 `output/playwright/stop-history`、`output/playwright/hostile-combinations`，命令和附件已接 CI；本地接线检查通过，尚未推送或运行远端 CI。可用 `--pattern gap_laser` 定向诊断，但单招 6 次不能替代全部 150 次。

`qa:hidden-trial` 复用停点脚本，显式选择 `rift_trial_anchor`，六组报告独立保存在 `output/playwright/hidden-trial`。命令及附件已接 CI，可用 `--output` 指定其他独立目录；只验证高血量回声预警/释放，不是隐藏试炼通关门禁。

`qa:route-memory` 默认报告在 `output/playwright/route-memory`，完整 18 组；`--case swim|archive|tide` 与 `--single` 仅用于定向诊断，不代替完整矩阵。使用 `--output` 为每次本地构建选择独立目录，避免旧截图混入新证据。CI 已接命令和附件，尚未远端运行。

`qa:dense-battle` 默认覆盖生存 44/49/53/54 四个 24 敌上限场景和普通第 55 关 Boss+12 随从，三视口×普通/减效共 30 组，每组 4/8/12 世界秒截图。`--level 55 --top-edge` 是额外六组贴边走位；`--single` 限制桌面普通样式，可配合 `--level`。CI 仅跑第 49 关及第 55 关贴边两组，分别保存 `dense-battle-ci`、`dense-battle-edge-ci`；接线已核验，未推送运行。默认/完整本地矩阵与这两组 CI 抽样不能混称。

实现子任务使用 Terra / medium，Luna / medium 先规格后质量只读审核；身份冻结的重要发现已修并复核通过。没有声称主模型已切换或编造费用节省。
