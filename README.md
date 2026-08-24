# Pixel Shooting Adventure

基于 HTML5 Canvas 的像素射击游戏。当前版本已重建为单一入口和 ES Module 模块结构，核心玩法是“玩家移动时世界才会推进”。

当前已完成范围、验证数字和剩余缺口见 [`docs/implementation-progress.md`](docs/implementation-progress.md)。

公开试玩地址：<https://prism-era-time-hunter.bloodsmickey.chatgpt.site>

## 运行环境

- Node.js 18+，当前开发环境已验证 Node.js v24.18.0 可运行测试。
- 浏览器需要支持 ES Module、Canvas、LocalStorage 和 Fetch 基础能力。
- 推荐通过本地 HTTP 服务运行，不建议直接双击 `index.html`。

## 启动

```powershell
npm run serve
```

然后打开：

```text
http://localhost:5173
```

也可以双击 `start-complete-game.bat`，它会打开浏览器并启动本地服务。

`npm run serve` 会同时提供游戏静态文件、`/api/runs` 赛程票和 `/api/leaderboard` 共享榜单接口。榜单默认写入 `.data/leaderboard.json`；部署同一个服务实例的玩家会读取同一份周榜/总榜 Top10。领票按设备限制为每小时 20 次，并叠加每个客户端 IP 每小时 60 次的上限。无法连接 API 时，浏览器自动退回 LocalStorage 本地榜单。公开站点使用 D1 持久化同一套接口。

本地服务默认只监听 `127.0.0.1`。确需让局域网设备访问时，可先设置 `$env:HOST = '0.0.0.0'` 再运行 `npm run serve`。

## 测试

```powershell
npm test
```

当前工作区验证基线为 387 项测试全部通过。

测试覆盖当前规则层和遭遇生成：

- 移动才推进世界时间
- 静止压力
- 威胁等级计算
- 武器升级、多重射击、进化条件
- 宝石升级消耗
- 连击奖励和超时重置
- 主题关卡轮换
- 普通关 / Boss 关生成
- 生存模式敌人数量成长
- 敌人基础属性随关卡缩放
- 护盾伤害吸收和死亡判定
- 宝石掉落、收集和奖励入账
- 稀有遗物掉落、拾取和隐藏武器池入口
- 武器图鉴、灰色未解锁状态、稀有度和多路线进化展示
- 进化路线收益/代价展示，路线会实际改变伤害、冷却、弹数、穿透、爆炸或回旋特性
- 进化后的“极限过载/稳态回路”最终专精二选一，选择不可逆且会影响普通射击和武器技能
- 武器永久解锁、隐藏裂隙进度、稀有保底、发现记录和重复武器共鸣跨局保存
- 13 项长期挑战、主动领取共鸣核、玩家定向投入和有上限的真实武器收益
- 一次性赛程票、轮换周挑战、全球总榜、重复提交拦截和 D1 持久化
- 移动端摇杆、持续发射及七个动作入口，多点触控和 UI/画布指针隔离
- 重炮溅射、散射枪宽角弹幕等武器差异化行为
- 虚空连发器三次命中生成减速牵引裂隙、雷相弓连锁跳伤、奇点莲延迟坍缩等稀有武器终结特性
- 星陨法杖追踪魔弹、棱镜光束持续切割、符文法典地面法阵、灵契魔铃召唤补枪、腐蚀咒瓶诅咒增伤
- 15 把武器使用独立的蓄势、弹道、轨迹、命中和终结形态；普通命中只保留少量碎屑，不再共用大粒子枪口闪光和说明浮字
- 3 个遗物信号永久开启隐藏武器池和战役结局后的镜外裂隙入口，隐藏池带稀有武器保底进度
- 普通模式第 55 关正式结局、生存模式第 56 关边界、三阶段隐藏试炼、押注失败、专属镜像 Boss、隐藏结局和永久奖励
- 局内构筑高光、构筑热度和局后榜单
- 共享 Top10 服务端持久化、多玩家读取、离线回退和可复制 `PRISM-XXXXXXXX` 构筑码
- 1-55 关按 11 套 Boss 生态独立编排；每套 3 种专属小怪，前四关逐步教学并组合，第五关与同体系 Boss 会考
- 第 1-55 关拥有 11 套、共 55 张递进像素场景；花粉、残像、太阳尘、热浪、回声、记忆流、星尘、门阵、熵火、协议扫描和零点碎片只随世界时间运动
- Boss 的热债、旧位置记忆弹幕、重力门、锚点回声和协议轮换等时间规则会实际改变攻击模式
- 录屏净屏模式会隐藏资源、章节、威胁等开发型信息，只保留战斗画面和高光提示；入口仅位于暂停菜单，并要求 `Shift+C`，避免射击时误触隐藏 HUD
- 极限闪避反杀窗口
- 投射物运动、回旋弹、宝石磁吸
- 敌人射击和支援治疗行为
- 静止时玩家弹道仍按实时反馈时钟移动并命中，世界时间保持冻结
- 角色完整状态图集、敌人死亡动画、分裂子体缩放和资源回退路径

## 当前结构

```text
.
├── index.html
├── style.css
├── package.json
├── server.mjs             # 静态服务与共享 Top10 API
├── docs/
│   ├── implementation-progress.md  # 当前实施状态权威快照
│   └── legacy/            # 旧 PRD、演示和历史文档归档
├── tests/                 # Node 自动测试套件
└── js/
    ├── main.js
    ├── core/
    │   ├── combo-tracker.js
    │   ├── math.js
    │   ├── progression.js
    │   ├── threat-system.js
    │   ├── time-controller.js
    │   └── weapon-system.js
    └── game/
        ├── combat-system.js
        ├── enemy-ai-system.js
        ├── encounter-system.js
        ├── game-engine.js
        ├── hidden-trial-system.js
        ├── audio-system.js
        ├── input-manager.js
        ├── leaderboard-client.js
        ├── motion-system.js
        ├── particle-system.js
        ├── resource-system.js
        ├── renderer.js
        ├── ui-controller.js
        └── world-data.js
```

## 控制

- WASD / 方向键：移动
- 雷相弓、逆秒重炮：按住空格或鼠标主键蓄力，松开发射，满蓄力 180ms 后自动释放
- 其他武器：保持按住连射；脉冲步枪内部按三连发节奏释放
- 静止蓄力会按真实帧推进攻击蓄力与世界时间，不能借蓄力保持时间静止
- U：升级菜单
- I：武器图鉴
- Shift+C：录屏净屏
- Q：切换武器
- E：双持
- R：武器技能
- ESC：暂停
- Tab：诊断面板
- L：控制台输出诊断数据
- Shift+L：下载诊断数据
- Shift+R：紧急重启

## 设计取向

当前版本优先把玩法主线收束为：

```text
移动推进时间 -> 观察威胁 -> 射击/技能解局 -> 击杀掉落资源 -> 宝石升级/武器构筑 -> 更高威胁
```

本轮强化重点是把“收集”和“成长”从纯数值升级推进到可见目标：

- 新武器首次入手会继承当前武器等级减一（最低 Lv.1），播放按类型和稀有度变化的揭晓音效，展示独立揭晓图，再写入永久图鉴。
- 图鉴保留灰色未解锁武器、稀有度、解锁提示、重复武器共鸣和进化路线。
- 同一把武器满级时先选择进化路线，再从“极限过载/稳态回路”中锁定最终专精；两阶段都展示收益和代价。
- 普通强化在每次清关后刷新为三选一，强化机会最多储存 3 次；清关只显示“按 U 选择”和 HUD 徽标，不自动打开菜单或打断战斗。
- 升级卡同步展示当前值、升级后值、材料持有/需求、缺口和掉落来源；费用随等级递增，并设置明确上限。
- 武器等级只消耗奥术晶核；重复武器棱核会转化为 1 枚奥术晶核，切换武器不再降低已保存等级。
- 场上武器宝石使用对应武器图标和常驻名称；拾取异武器前会显示当前等级、切换后等级，发生降级时使用红色警告，拾取后的 HUD 消息再次确认等级变化。
- 所有掉落宝石生成时带持续漂移速度，未拾取会沿原方向离开战场并在完整越界后清除；普通资源移动更快，遗物和武器宝石移动更慢，进入磁吸范围后优先飞向玩家。
- 15 把武器使用各自的五级成长表：战斗刃强化刃幅、贯穿与正面清弹，重炮强化爆炸，光束强化宽度，法典强化领域，魔铃强化召唤。
- 棱镜刃幅最多强化 3 次，视觉尺寸会同步增加伤害和贯穿，不再出现“巨大刀刃仍只造成基础伤害”。
- 武器先到 Lv.5、后取得协议密钥时仍可完成进化，且不会重复收取满级锻造费用。
- 遗物密钥累计到 3 个会永久开启隐藏武器池，并跨局保存距离下一次稀有保底还差几次。
- 进化路线、隐藏通道、完美闪避和高连击可以触发构筑高光，例如“隐藏裂变链”。
- 共享 Top10 会展示真实提交的玩家构筑和构筑码，用来形成“再打一局冲榜/讨论构筑”的反馈；网络失败时保留本地历史。
- 武器生态已从 10 把扩展到 15 把，补齐魔法、光束、法阵、召唤、诅咒/持续伤害五类缺口。

本轮传播优化重点是把短视频第一眼从“系统信息”转向“战斗爆点”：

- 暂停菜单按钮或 `Shift+C` 可切换录屏净屏模式；普通 `C` 和战斗 HUD 点击不会隐藏状态栏。
- 玩家轮廓在不扩大碰撞盒的前提下放大；15 把武器各自拥有完整六状态高精度角色图集，原有 75 帧五姿势换装图集保留为加载失败后备，并根据朝向水平翻转。
- 射击、技能、击杀、清场、Boss 死亡和稀有武器命中特性会触发粒子、冲击环、屏幕闪光与短促震屏。
- 项目内包含 75 条原创 WAV：45 条武器射击/命中/特殊音效、24 条战斗/成长/Boss/揭晓/UI 音效和 6 首原创循环背景音乐。Web Audio 通过武器、命中、UI、事件、音乐五个总线播放；菜单、三段战役、Boss 与失败场景会平滑换曲，暂停时降低音乐音量，独立音乐开关会保存到玩家档案。音频加载失败时仍回退程序化提示音。

视觉与音频资产可以从清单稳定重建并独立验证：

```powershell
npm run assets:visual
npm run assets:backgrounds
npm run assets:audio
npm run assets:characters
npm run assets:character-sheet
npm run assets:ecosystem-sheet
npm run assets:verify
npm run assets:signatures
```

高精度角色动画现覆盖全部 15 把玩家武器、43 个普通敌人身份，以及全部 11 场 Boss 遭遇，共 69 张原创 PNG 图集、1411 个声明帧。10 种底层 AI 职责扩展为 33 种 Boss 专属战役小怪；每套生态的小怪与 Boss 共用机制语言、结构轮廓和预警配色。普通敌人的移动、远程预警、开火、接触攻击、受击、分裂和死亡均由真实运行时事件驱动；11 场 Boss 额外接入阶段切换、机制蓄力、攻击、受击和死亡动作。旧精灵回退继续作为资源加载兜底，角色图集不改变碰撞箱与战斗数值。

战场背景已覆盖全部 11 套 Boss 生态和第 1-55 关，共 55 张 400x300 像素底图。构建器从 11 张 GPT Image 高精度五阶段母图裁出安全区，经面积平均缩小、中央低通降饱和和最多 48 色无抖动量化生成 200x150 逻辑像素图，再严格放大为 400x300；高精细纹理不会被最近邻缩小成放大的噪点。每套按抵达、结构加入、系统启动、Boss 侵染和专属竞技场推进，第五关场地会随 Boss 阶段增强。GPT 源图缺失时资产脚本保留原程序化绘制兜底，运行时加载失败则保留本地绘制兜底。完整矩阵见 [`docs/battlefield-background-plan.md`](docs/battlefield-background-plan.md)。

`assets/source/characters/hunter-weaponless-source.png` 保留统一人体比例和六状态排布，作为后续新增武器的原创美术母版；运行时不会加载该模板。

`npm run assets:character-sheet` 生成 `output/character-visual-slice.png` 与 `output/character-visual-slice-silhouettes.png`，用于检查逐帧动作和纯黑轮廓。这两张本地验收图位于已忽略的 `output/`，不进入版本库。

`npm run assets:ecosystem-sheet` 生成 `output/boss-ecosystem-minions.png`，按 11 行并排展示每套生态 3 种小怪的待机与攻击关键帧。

`npm run assets:backgrounds` 从 `assets/source/backgrounds/gpt/` 的 11 张 GPT Image 母图重建 55 张有限色板运行时场景，并生成 `output/battlefield-backgrounds.png` 全战役联络图；同时保留 `output/thorn-court-backgrounds.png` 首套细节验收图。

`npm run assets:signatures` 会生成 `docs/assets/weapon-attack-signatures.png`，以 15 个三阶段格子展示蓄势、弹道和命中签名。

### 敌对攻击反制语言

- 亮青/空心：可由战斗刀等既有弹反能力消除。
- 橙红/实心：重弹、激光与冲锋，只能闪避。
- 紫色/网格：地面区、锚点与移动墙，需要换位或穿过至少 64px 的安全缺口。

44 套敌人攻击覆盖 11 章、55 关。生成验收画廊：`npm run assets:hostile-attacks`；运行重点关卡浏览器验收：先启动 Vite preview，再执行 `npm run qa:hostile-attacks -- http://127.0.0.1:4178`。

平衡审计可单独运行：

```powershell
npm run balance
```

完整验证：

```powershell
npm test
npm run build
npm run qa:mobile -- http://127.0.0.1:4178 output/mobile-qa
npm run assets:backgrounds
npm run assets:characters
npm run assets:character-sheet
npm run assets:verify
npm run assets:signatures
npm run balance
```

旧的多入口 HTML、旧单文件脚本和无关 TypeScript 内容生成代码已移除。
