# 测试口令与终焉星冕

2026-09-10：`codex/quick-play-experience` 已实现，用户已授权将本版本提交到远端并部署现有站点。发布经 [PR #3](https://github.com/dongbeixiaohuo/pixel-shooting-adventure/pull/3) 的 CI、合并 main 和 Sites 部署执行；是否已上线以对应部署成功记录为准，本文的本地验收记录不代替生产结果。

## 怎么开启

电脑按 F8；手机在「暂停 → 测试口令」进入。首页的次级设置也有入口，可以在开局前准备。口令去除首尾空白，不区分大小写：

| 口令 | 作用 |
|---|---|
| `IDDQD` | 无限生命：补满生命，阻止受伤和护盾消耗，界面显示 ∞；内部血量仍为有限值。 |
| `IDKFA` | 临时装备新武器「终焉星冕」，不自动开启无敌，仍可能受伤死亡。 |

可单独开，也可叠加。再次输入同一口令只关闭对应功能。Enter 确认，Esc / 返回关闭口令框；关闭后仍暂停，需要点「继续」。输入期间不触发移动、开火或技能，输入法组合和长按 Enter 不重复切换。升级、战利品、结算等弹窗不接受 F8 抢占。

首页设置仅预选下一局，全部关掉后开局仍是正常局。进入游戏后，只要成功开启过任一功能，本局持续标为测试局，即使后来都关掉也不保存成绩。重新开局、返回菜单、刷新清除开关；源自测试局的战役关口重试仍标为测试局。

## 武器表现

六片白金、电蓝晶体炮翼环绕角色，独立星冕核心与追踪星矢。每轮最多间隔 650 ms 接受一次开火：前三轮各六发星矢、每发错开 30 ms；第四轮炮翼收束，蓄能 120 ms，发出持续 160 ms 的穿透星核重炮。星矢基础伤害 300、主炮 6000，仍走原敌人/Boss 护盾、诅咒和死亡回调；主炮同一目标只结算一次。

六发只收取一次普通射击的时间代价，不叠加普通武器升级倍率。追踪目标死亡后改追活目标，无目标保持方向；星矢 1800 ms 到期。最多 24 发星矢、1 道主炮、96 片装饰碎晶和每发 6 个尾迹点，达到上限延迟下一轮，不丢弃正在造成伤害的弹体。

普通武器的切换、双持和技能在星冕期间不可用，关闭后恢复原选中武器。关闭、退出和切关会清掉相应待发队列、弹体、效果与声音；暂停和后台不推进攻击。美术和晶体/蓄能/重炮音效按需加载，首次图像加载失败不换掉原武器，可重试；关闭口令框或退出后，迟到素材不会重新装备。

画面舒适度仍生效：减少闪光会减少尾迹/装饰碎晶；关闭震动继续作用于全场。新武器不添加全屏闪白或模糊光晕，主炮的亮芯与伤害线对齐。它用于快速测试，不用于评估正常难度、平衡或真人放松感。

## 不污染正常游戏

测试期间的分数、成长、隐藏奖励与关口仅在本局使用，不写本机/公网榜、短局/每日纪录、长期挑战、纪念、永久共鸣、解锁或正常战役存档。开启前已经合法保存的资料不回滚；退出重新读取当前正常资料，保留另一页面的新进度。

音乐、手机操作和画面偏好可照常调整，但只向刚读取的存档合并相应偏好字段；不可读或写后无法确认时不宣称已保存，不把测试成长一起写入。LocalStorage 不是事务，仍不保证两个页面真正同时写入的无损合并。

开局即为测试局时不领票，局中开启会取消本局领票关联；迟到票据不能重新赋予排名资格。先前已确认上传的正常局保持原票据和分数，不被新测试局替换。

匿名统计继续默认关闭。已经同意并启用的当前访问只增加最小排除标记，整个访问不参与正常指标；标记未确认时提示风险，不宣称已撤回服务器记录。完整口径见 `experience-metrics.md`。口令是便捷入口，不是安全密码，也不是服务端权威反作弊。

## 验证与证据

- `npm test`：1250/1250 通过；包含四种开关组合、实际受伤/护盾与死亡路径、一次射击代价、多目标主炮、到期/数量限制、素材失败/取消、存档及晚到票据、原正常提交、隐藏奖励和统计初始化竞态。
- `npm run build`、`npm run assets:verify`、`npm run budget:entry`：通过。星冕表现模块独立动态分包、图集未在普通入口加载，打包产物包含图集。Vite 主包仍有 >500 kB 提示，当前项目预算通过；不把构建成功表述为真机性能达标。
- `python scripts/god-mode-audit.py http://127.0.0.1:49513/`：Chromium 152，真实页面操作，不注入血量、敌人或分数；仅对 API 做本地隔离，读取游戏状态作断言。桌面 1280×900，触控模拟 390×844 / 844×390，原生口令、失败重试、IME/repeat、退出恢复、减少闪光/震动，无页面脚本错误。录制中观察第 1–22 轮与主炮、星矢峰值 12，没有正常存档变化或 POST。
- 本地生成证据位于 `output/playwright/god-modes/`：`report.json`、装备/主炮/口令/恢复截图、`crown-demo-with-audio.webm`。视频来自真实 Canvas + Web Audio 输出，VP9 + Opus，音轨非静音；不是配音概念片。输出不进版本库。
- 只读审核：Luna / medium 检查存档与统计隔离，发现偏好静默写失败缺少读回确认；已加入失败测试并修正。素材辅助也是 Luna / medium，仅负责图集，主 Agent 统一修改项目。

尚未验证：Android/iPhone/微信真机、手机软键盘完整行为、中端手机 FPS/音效主观听感、生产 CDN/加载故障、真人审美和手感。当前无敌/超级武器通关不计入原项目的真人产品验收。

## 美术来源

`assets/sprites/final-crown-atlas.png` 为本次 imagegen 原创图集的 RGBA 派生版（1024×1024，四个主体）。原生输出 `exec-93cdb622-10fe-4451-9467-5eb5bc38dae9.png` 实际为 1254×1254 RGB，带烘焙棋盘格；素材辅助随后以 nearest-neighbor 缩至 1024，并分离边缘连通背景。最终 PNG 已检查真实透明像素与四个非空区域，不能将原生输出描述为原本即透明。后续改图使用 imagegen；不要覆盖主体或用遮罩矩形掩盖背景缺陷。

原始生成提示：

```text
Use case: stylized-concept
Asset type: production browser-game weapon sprite atlas
Primary request: Generate exactly one original 1024x1024 square transparent pixel-art sprite atlas for the hidden weapon “终焉星冕” (Final Crown). The atlas is a clean 2x2 grid of four equal 512x512 cells, but no visible grid lines. Every subject is centered inside its own cell with generous transparent padding and remains wholly inside the cell.

Cell layout:
- Top-left: one elongated crystalline MECHANICAL CANNON WING pointing right, platinum/white-gold armored housing, electric cyan crystal energy core, subtle violet accents, unmistakable cannon muzzle plus blade-like fins, strong readable silhouette.
- Top-right: central floating crown reactor/core, a diamond lens with broken crown motifs, platinum-white gold shell, electric cyan glow core, restrained violet accents.
- Bottom-left: tracking-star projectile pointing right, electric-blue diamond comet with white-gold fins, crisp directional silhouette.
- Bottom-right: localized crystalline hit-burst, inward ring with angular crystal shards and cyan/violet energy, compact impact effect.

Style/medium: detailed chunky 16-bit pixel art, nearest-neighbor hard edges, intentional pixel clusters, limited cohesive palette, high contrast, no smoothing, no antialiasing, no 3D rendering, no photorealism.
Composition/framing: orthographic sprite-sheet view, each quadrant isolated, consistent scale and visual language, designed to look impressive at 32–64px displayed size; six copies of the wing will rotate around a hero, so wing silhouette must remain clear.
Lighting/mood: luminous cyan energy against metallic platinum, subtle violet highlights, dramatic but readable.
Scene/backdrop: genuinely transparent alpha background throughout; no background color, no checkerboard baked into the image.
Constraints: 1024x1024 PNG with true transparency; exactly four subjects in the described 2x2 positions; transparent padding between cells; no grid, labels, symbols, text, logo, watermark, border, UI, scene, or extra objects.
Avoid: merged subjects, cropped edges, overlap across cell boundaries, accidental fifth object, blurry edges, gradients that break pixel-art readability, soft shadows, text, watermark.
```
