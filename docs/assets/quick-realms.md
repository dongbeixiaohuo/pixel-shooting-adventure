# 轻松短局原画和画面验收

2026-12-12。以下三组原创像素插画用内置 ImageGen 生成，由 FFmpeg 缩放并编码为 WebP。角色、飞刃、命中判定和组合特效由现有图集和 Canvas 程序驱动。守关者使用项目战役中已有的三张角色图集。

| 资源 | 尺寸 | 字节 | 使用时机 |
| --- | --- | ---: | --- |
| [猎手横幅](../../assets/entry/hunter.webp) | 1080 × 360 | 85,996 | 主菜单，标题和按钮是独立 HTML |
| [四个场景](../../assets/backgrounds/quick-realms.webp) | 1448 × 1086 | 359,804 | 普通短局进入战场。左上到右下为月影林庭、沉星水殿、熔火工坊、终时星台 |
| [强化图标](../../assets/sprites/quick-paths.webp) | 432 × 144 | 23,520 | 强化卡出现时，从左到右为焰轮、弧电、镜甲 |

场景缺图时使用原关卡背景。减少背景动态时停用漂浮光粒，减少闪光时保留金翼和斩击提示。每日挑战、战役和生存模式继续使用原地图。实机视频与字幕的重录方法见[首屏素材说明](entry-media.md)。

## 复查短局

运行 `node --test tests/timebreak.test.mjs tests/quick-synergy.test.mjs` 覆盖蓄能、停时、跨帧命中、组合技、守关者变招、印记、减效和场景加载。运行 `node scripts/quick-feel-sim.mjs --paths --fps=60`，可比较三种操作方式，并用同一套移动和停时策略交叉验证 27 种升级顺序和 3 位守关者。可将帧率切为 20、30 或 120 进行对照。每种守关者使用固定种子，`fullSignatures` 统计完成全部出招动作并进入恢复阶段的场次。这些模拟不能推算真人通关率或留存。

以独立的浏览器存档进入轻松短局。集满五格，松开移动与发射，等金翼展开后侧移或开火。检查裂时斩只释放一次，最多斩击四个不同目标。连续三局分别核对结算预告与实际守关者。星庭执政官用交叉连招开场，日冕之眼用弹雨开场，潮汐星锚先展开弹墙。普通攻击能磨掉生命，裂时斩与完美反击能破金盾。

清掉最后一个敌人时继续按住空格。松开后强化卡仍应留在屏幕上，按 Tab 选卡、空格确认，或直接点击。连续擦过多颗弹时，角色身边只显示一个反击提示，召回和折射提示使用底栏，不能遮挡弹道。

启动本地服后可运行 `python scripts/gameplay-flow-audit.py http://127.0.0.1:49561/ --guardian null_regent`。另外两位的参数为 `solar_sniper_array` 和 `seventh_anchor`。脚本只预置独立存档的教学标记和已玩局数，使用键盘完成整局，检查升级顺序、二阶段招式期间实际画布上的标题像素、印记和重开。

再次进入普通短局时，各守关者生命降到 75% 时进入第二阶段。停时会冻结变身和预警。星庭执政官记录停步位置，日冕之眼留下扇形缺口，潮汐星锚的前后两波分别适合格挡、侧移。击败后核对本机印记，重打同一守关者不会重复计数。战报图由玩家点击保存，包含实际升级顺序，不含代号。

| 升级组合 | 实战检查 |
| --- | --- |
| 焰轮和弧电 | 雷火双星在爆炸刃出手时追加两颗追踪星，召回飞刃时追踪星继续追击 |
| 焰轮和镜甲 | 巡日焰灵随世界时间环绕，单独走位也能攻击，停时暂停发射 |
| 弧电和镜甲 | 镜返星雨在格挡、护盾抵伤或裂时斩时反击，短时间连续触发只发射一组 |
| 三条路线各一次 | 三相共鸣同时保留上述三种效果 |

## 第三阶段的普通短局

完成或跳过教学后，新开的普通短局启用以下规则。首次带教学的整局、手动重播教学、每日挑战、战役和生存沿用原规则。接受朋友的同局挑战会直接进入对应的普通短局。局中开启测试模式会退出这些挑战，不保存战绩。

| 玩家操作 | 观察结果 |
| --- | --- |
| 连续击破敌人，间隔小于 580 毫秒 | 第三次起出现连破提示，碎片和音高随击破变化。裂时斩、反击、焰轮或连破可触发星爆，向 220 像素内的敌人接力，单次最多传三次。换阵时不把伤害带给新敌人 |
| 让敌弹擦身而过，触发完美闪避 | 五格能量蓄满。接下来 0.95 秒行动时间中，世界以 32% 速度运转，猎手和己方投射物保持原速。停时不耗这段机会，连续触发不叠加 |
| 第二或第三波出现一名金冠敌人 | 4.1 秒世界时间内将其击破，星核自动飞向玩家，蓄满五格并让下一次裂时斩附带一种觉醒效果。错过仍可正常通关。已经觉醒的流派优先使用自己的大招 |
| 焰轮、弧电或镜甲连续选三次 | 分别觉醒「赤焰天陨」「万雷归一」「千镜幻影」。观察陨石扩散、三次追雷、两道分身交叉突进 |
| 三种各选一次 | 三相共鸣追加「时空主宰」，依次触发镜像、落雷、陨星。两种搭配保留对应的双路线能力 |

觉醒后进入守关战直接蓄满。松开移动和射击至少 180 毫秒，等金翼完全展开，再行动释放。每次蓄满都可再用。场景中的萤火、水滴、余烬和星尘随世界停下。减少背景动态、减少闪光时仍需读得清金冠、蓄能和守关者起手。

通关后按无伤、有效游玩时间不超过 60 秒、单次连破至少 5 敌、格挡至少 3 次计星。0 到 4 星分别对应 B、A、S、SS、SSS。每局单独标出其中一个目标。暂停、切到后台、强化选择不计入用时，停下来观察战场仍计时。战报和结算向上取整到秒，未通关不授评级。短局成绩仅留本机。

### 回看与同局挑战

仅在本局内以每 80 毫秒一帧采集游戏画布，长时间静止时暂停采样。保留最近 15 帧和一段最多 26 帧的高光，复用 400 × 300 的画布，原始像素合计不超过 19 MiB。高光优先保留整组 8 连破，其次是自己的觉醒招式。保存视频由玩家点击触发，浏览器支持时导出 WebM 或 MP4，无音轨，不采集麦克风、网页或桌面。关闭回看可以取消导出。重开后上一局的回看失效。

结算页的重开按钮默认获得焦点。前 260 毫秒忽略该按钮上的空格，避免最后一次射击误触重开。回车、Tab 导航和点击可立即使用。

同局链接的片段 `#rift1=<阵型>.<种子>` 只含两个三十六进制数。访问链接不自动开局。走位会影响出生安全距离，玩家选择和操作仍能改变过程与结果。剪贴板不可用时可手动复制链接。链接不传递成绩、账号或设备标识。

运行 `node --test tests/quick-rush.test.mjs tests/client-contracts.test.mjs` 检查触发条件、跨阵清理、停时、评级、回看缓存和构建兼容性。上面的 `--guardian` 浏览器流程还会检查窄屏视频导出和实际解码、关闭后键盘焦点、禁用剪贴板时复制链接的备用入口，以及全新浏览器档案接受挑战后的配置。使用本地地址，接口请求已隔离。

## 生成提示词

提示词保留原文。生成器可能返回不同尺寸，交付大小以表中的实际文件为准。

### 猎手横幅

```text
Use case: stylized-concept. A single ultra-wide panoramic 3:1 landscape PIXEL ART game title illustration with no typography, original premium arcade game key art for a fantasy time-freeze pixel action game. Strict layout: entire left 48 percent very dark nearly empty ink-blue night gradient, distant barely visible silhouettes of ruined gothic clocktowers and stars only. All action and light in the RIGHT HALF. On the right, a dynamic close-up of a mysterious fleet time hunter lit by a huge pale turquoise crescent moon and fractured astronomical brass rings behind them, windswept hood and long blue scarf blowing to far right, deep midnight navy tattered cloak, blue-gray layered leather, tiny gold armor trims, FACE IN SHADOW except a thin fiery amber eye slit. Facing left in three-quarter view, one gloved hand outstretched toward the viewer conjuring a luminous double crescent throwing blade with a brilliant cyan crystal core and a streak of bright gold, shards of turquoise time crystal and flying sparks suspended in midair. Intense rim light around the silhouette, bold impactful anime composition, diagonal momentum, cinematic, readable silhouette at small sizes. Pixel-perfect ambitious old-school 32-bit console title screen, chunky square pixel clusters, hand placed intentional stair-step contours in the cloak and scarf, limited custom palette deep navy, saturated peacock teal, old gold and icy mint, deep darks and jewel lighting. The image bleeds edge to edge. One figure only. The character's face must be fully inside frame near x=73% y=38%. No text, no lettering, no logo, no badges, no UI, no watermark, absolutely no frame. Not smooth digital painting, no blur, not 3D rendered.
```


### 四个场景

```text
Use case: stylized-concept. Asset type: 2048x1536, 4:3 landscape 2x2 SPRITE ATLAS of four original high-end hand-clustered 16-bit pixel art arena floor backgrounds, designed as in-game biomes of a time-freeze action RPG. Exact 2x2 grid. Each quarter a COMPLETE distinct screen, all four EXACT same width and height, meet at exact central seams, absolutely NO gutters, no frames, no padding, no text or marks. Every quarter is a 4:3 horizontal rectangle. Perfectly top-down FLAT overhead orthographic view of the floor. All four share the same scale, pixel density, and composition. No sky, horizon or perspective. An expansive WALKABLE FLOOR fills the entire screen up to every edge. The central 84 percent of each rectangle is open, low contrast, dark enough for vivid characters to be drawn later, beautiful but quiet with very subtle irregular natural stone paving, a faint broken ancient geometric prism floor inlay, clusters of subtle texture with generous calm areas and soft directional shadows. Put ALL the exciting high-contrast environmental storytelling, tiny warm lights, dense detailed pixel foliage/ruins, and dimensional lighting at the outermost 8 percent margins especially cropped in the corners, as if looking down at a fragment of a much larger world. Avoid thick walls. Avoid busy playable areas. An impressive sense of depth and mysterious atmosphere.
TOP LEFT: Moonlit overgrown forest shrine. Intense emerald and deep blue-green, dreamy diagonal moonbeams through leaves on a very dark teal mossy stone clearing. Lush ferns, tiny amber lanterns, gnarled roots and blue luminous flowers in the four edges.
TOP RIGHT: Sunken sapphire temple at blue hour, exquisite blue-violet floor tiles partially covered with shallow reflecting indigo water, moon reflections. Lavender water lilies and chipped carved stone steps only at the margins, tiny cyan glimmers.
BOTTOM LEFT: Atmospheric abandoned blacksmith's forge, dark desaturated plum basalt and brick, burnt copper metal corner ornaments, light of orange-gold rivulets of lava glowing from broken edges at far corners. Splashes of amber light through a grate at the edges only. Keep the playing field dark and clean.
BOTTOM RIGHT: End of time celestial observatory. Vast deep midnight blue weathered floor with a very faint ancient broken brass astrolabe motif inlaid flush with the floor, subtle hints of purple nebula void stars, floating chunks of broken clockwork at far outer edges lit by brilliant magenta and blue crystal glow.
Crisp deliberate square pixel clusters, virtuoso pixel art game environment, controlled color ramps and visual hierarchy. No actors, no monsters, no props on playable floor, no interface, no writing, no borders around scenes, no oversized glowing symbols, no crosshair, no diagrams, no blur, no numbers, no firing effects.
```


### 强化图标

```text
Use case: stylized-concept. A single horizontal 3:1 exact pixel-art sprite strip. THREE separate original premium 16-bit action RPG ability icons of equal size and weight. NO letters or text, no icons touching. Three invisible square cells in one row with exact centers at 1/6, 1/2 and 5/6 of width, all centered vertically. Each glyph fits within the middle 80 percent of its square, no clipping. Pure solid midnight navy (#081425) canvas fills all negative space seamlessly, no dividers or frames. Consistent bold crisp chunky 48x48-style hand-drawn square pixels with thick bevels, high-contrast dark ink outlines, jewel-like specular highlights and restrained pixel glints, dramatic curved action motion. Left icon: a spinning circular crescent of bright yellow-orange flame around a sharp double-ended burning curved blade, rich red and gold. Middle icon: a forked violet purple and white lightning strike leaping between a trio of floating amethyst diamond crystals, electric lilac trails. Right icon: a faceted emerald mint-green and teal crystal shield, ornate symmetrical geometric wing-like bright silver rim, shining mint diamond at center, a few tiny glints. Three distinct silhouettes, easy to read when downscaled to 72px. NO other subjects. No text, no captions, no people, no interface elements, no panel backgrounds. Pure pixel art, no 3d, no blur.
```
