# 首屏与分享素材来源

更新于 2026-12-12。[短局插画和生成提示词](quick-realms.md)另列。

## 实机演示

| 文件 | 内容 | 字节 |
| --- | --- | ---: |
| `assets/entry/time-control-demo.mp4` | 800 × 600，6.4 秒，30 fps，H.264 / yuv420p，faststart，无音轨 | 920,115 |
| `assets/entry/time-control-demo.webm` | 同一份 192 帧录制，VP9，无音轨 | 828,591 |
| `assets/entry/time-control-poster.webp` | 第 109 号画面，裂时斩释放后 | 94,634 |

`assets/entry/time-control-demo.vtt` 为四个阶段的中文说明。演示使用本项目的 GameEngine 和 Renderer，操作由脚本完成。隔离存档标记为已学过操作，脚本提前运行 431 帧，靠正常移动和攻击累积能量。画布逐帧录制，未直接指定敌人、血量、分数或充能值。脚本检查实际素材解码、停时期间的世界时间与攻击位置、满血、释放次数和得分变化。录制不领取票据或写入正式存档。

重录时先在本机启动 Vite 开发服务器。运行环境需有 Chrome、项目依赖及 FFmpeg。FFmpeg 不在 PATH 中时，用环境变量 `FFMPEG` 指定可执行文件。录制页仅用于本地开发，输出图像和验收读数位于 `output/entry-demo/`。

```powershell
node scripts/capture-entry-demo.mjs http://127.0.0.1:49511/
if ($LASTEXITCODE -ne 0) { throw 'Capture failed' }
foreach ($name in 'time-control-demo.mp4','time-control-demo.webm','time-control-poster.webp') {
  Copy-Item -LiteralPath "output/entry-demo/$name" -Destination "assets/entry/$name"
}
```

更改战斗规则后应重新检查录制内容、断言与字幕时点，编码器和系统字体可能影响文件字节数。

首页提供原生、可键盘操作的播放器：默认静音、不自动播放、不循环、`preload="none"`。进入游戏或切后台会暂停，回首页不自行恢复；失败时显示操作文字并允许直接开始。海报会加载；“不预载视频”不代表首页没有任何素材请求。

## 品牌概念插画与图标

两张图片均由内置 `imagegen` 以 **generate / 全新生成** 模式生成，无参考图；没有用概念图冒充实机截图。主代理检查并原样复制到项目，未做后期重绘。资产子任务采用 Luna / low；代码与浏览器验收由主代理负责，Luna / medium 只读审核。

| 文件 | 尺寸 | 字节 | 用途 |
|---|---|---:|---|
| `assets/entry/social-preview.png` | 1730×909 | 2,035,550 | OG/Twitter 分享卡，alt 明示品牌概念插画 |
| `assets/entry/favicon.png` | 1254×1254 | 1,151,783 | 浏览器图标的完整生成源图 |
| `assets/entry/favicon-32.png` | 32×32 | 265 | 当前浏览器实际请求的轻量像素沙漏标记 |

2026-09-07 的测量确认旧入口确实请求了 1,151,783 字节的大图标。现入口改用 32×32 的轻量沙漏：由 `scripts/render-entry-icon.mjs` 使用已有 PNG 像素绘制工具确定性生成，运行 `npm run assets:entry-icon` 可重建。它是新绘制的简化 UI 标记，不是将生成源图无损压缩或等比例缩小；原图未被改动，仍随素材包复制，但不再被首页引用。Chrome 实际解码确认新图标为 32×32 PNG、265 字节、7 色。

分享图由社交平台抓取，不在首页作为背景加载。已通过站点元数据核对公开域名，OG URL 不从客户端查询参数或请求 Host 拼接；尚未部署时公开站不会自动获得这些新素材。

## 入口交付预算与测量边界

构建后运行 `npm run budget:entry`，超限或缺失依赖时返回失败；CI 在构建后执行同一检查。统计构建 HTML、全部输出 JS/CSS（含未在 HTML 列出的拆分块）、当前图标、首屏插画及视频海报；同一文件不同路径写法只计一次，大写 HTML 标签也不能漏过外部资源检查。内联图标计入图标/美术上限，但总量不与 HTML 重复计数。

| 项目 | 原始体积上限 | gzip 估算上限 |
|---|---:|---:|
| HTML | 40 KiB | — |
| 全部 JS（gzip 含敌人攻击配置） | 550 KiB | 180 KiB |
| 全部 CSS | 64 KiB | 20 KiB |
| 图标 | 4 KiB | — |
| 图标＋海报＋横幅 | 256 KiB | — |
| 上述固定资源总和 | 1 MiB | 400 KiB |

第三阶段将图鉴文案集中到 `js/core/field-guide.json`。生产构建在战役或生存开始时按需获取这份带哈希的静态资源，首页和轻松短局不请求它。加载失败时显示简短提示，再打开军械库会重试。原生源码和 Node 测试直接导入同一份数据。构建使用的内部属性名单在 `build/client-members.js`，修改时运行 `node --test tests/client-contracts.test.mjs` 并用生产构建复查旧存档、按钮操作及图鉴。

这是本项目的交付上限，不是普适性能标准。gzip 使用 level 9 估算，图片保留原始字节；不代表生产 CDN 实际压缩。它不是全游戏素材包或整个首局的网络预算，不额外遍历 CSS 图片、角色、背景及音频依赖，后者仍须结合实际请求检查。

第二十七轮同一套游戏 JS/CSS 下，固定资源原始总量从 1,904,476 降到 752,975 字节（约减少 60.5%），该轮 gzip 估算总量 366,938 字节。Chrome 152、本机预览、CPU 4 倍降速、150ms 延迟、200,000 B/s 下行、冷缓存，改前后各 3 样本，首次有效操作中位数分别为 4,889.7ms 和 4,876.6ms：13.1ms 的差异很小，不作为明显提速证据。原始记录为 `output/playwright/startup-budget-round27-before/report.json` 和 `startup-budget-round27-after/report.json`；新图标的显式解码检查在计时样本外执行，不把它算作开局时间。第二十八轮加入纪念徽章后，固定体积为 760,339 字节，gzip 估算 369,044 字节，仍满足上限；首操作性能未重新取样。

视频没有提前下载，之后进入游戏的必要资源不被这份体积表遗漏为零成本。Android/iOS/微信真机、生产 CDN 冷/暖启动及真人首屏理解度仍待验收。

### 分享卡的完整生成提示

```text
Use case: ads-marketing
Asset type: original game social sharing preview card, landscape
Primary request: Create an original premium pixel-science-fiction illustration for the game brand “棱镜纪元：时骸猎手”. A prism hourglass controls time, with frozen luminous energy trails suspended around it as the single clear focal point. This is concept artwork, not a real gameplay screenshot.
Scene/backdrop: deep ink green and near-black atmospheric background with subtle abstract temporal geometry
Subject: a large faceted prism hourglass, glowing cyan and emerald, surrounded by stopped arcs and particles of energy
Style/medium: polished high-end pixel sci-fi illustration, crisp readable large Chinese typography integrated into the composition
Composition/framing: wide 1200x630-like social thumbnail; centered-right focal hourglass, generous dark negative space for title on left; title and subtitle remain legible at thumbnail size
Lighting/mood: dramatic cyan/emerald glow, restrained amber danger accents, mysterious premium time-control mood
Color palette: deep ink green, near-black, bright cyan and emerald, very little amber
Materials/textures: crystalline prism facets, pixel-edged light trails, subtle grain
Text (verbatim): “棱镜纪元：时骸猎手” and “你行动，世界才行动”. Render both exactly, with no missing or altered Chinese characters.
Constraints: one clear focal point; preserve exact Chinese text; no extra text
Avoid: complex enemies, characters, interface, buttons, scores, rankings, English placeholder text, watermark, frame, extra marketing promises, fake screenshot aesthetics
```

### 图标的完整生成提示

```text
Use case: logo-brand
Asset type: independent square favicon source image
Primary request: Create a simple, symmetrical high-contrast application icon: a bright cyan prism hourglass emblem on a black/deep ink-green background, expressing time control. No words.
Scene/backdrop: flat black to deep ink-green background
Subject: centered faceted prism hourglass emblem, geometric and symmetrical
Style/medium: premium pixel sci-fi icon, crisp pixel edges, clean minimal silhouette
Composition/framing: square 1024x1024-like canvas; emblem occupies about 80% of canvas; recognizable at 16px
Lighting/mood: bright cyan glow with emerald accents, strong contrast
Color palette: black, deep ink green, bright cyan, emerald
Materials/textures: crystalline facets and pixel-edged highlights, minimal
Text (verbatim): none
Constraints: no text; icon only; centered and symmetric; strong silhouette at tiny size
Avoid: scene, characters, interface, frame, border, watermark, letters, numbers, extra objects
```

## 浏览器回归

`npm run qa:entry -- http://127.0.0.1:4178/` 针对已启动的本机构建预览运行，接入现有 CI，并输出 `output/playwright/entry-experience/report.json` 和截图。

四种尺寸 1280×720、844×390、390×844、320×568 实查主按钮首屏可见、无横向溢出、未预取视频、Tab/Space 播放、真实解码非空画面、无音频请求、开局暂停与画布焦点、回菜单不自动播放、键盘展开故事；另检查媒体网络被阻断仍能开局、390 宽下 200% 文字和合成隐藏事件。QA 同时适配 Vite 带 hash 的资源 URL。

这些是桌面 Chrome 自动化、触控模拟及合成生命周期事件，不是 Android/iOS/微信真机验收或真人理解度数据。
