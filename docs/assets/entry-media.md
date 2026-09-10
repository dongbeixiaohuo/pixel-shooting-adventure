# 首屏与分享素材来源

更新于 2026-09-08，本地优化分支；尚未发布。

## 实机演示

- `assets/entry/time-control-demo.mp4`：800×600，H.264 / yuv420p，约 6.267 秒，397,597 字节，无音轨，faststart。
- `assets/entry/time-control-demo.webm`：同一录制的 VP9 原片，约 6.265 秒，704,720 字节，无音轨。
- `assets/entry/time-control-poster.png`：原片 1.8 秒位置的静止帧，196,245 字节。
- `assets/entry/time-control-demo.vtt`：四个阶段的中文说明，与画面内的操作提示对应。

这是实际 `GameEngine` 和 `Renderer` 的脚本操作录制，不是 AI 生成的视频，也不是真人游玩或整局时长。隔离样例指定玩家与首敌位置、首敌就绪状态；保留真实预警、攻击、世界时钟、投射物和碰撞。演示按实际时间推进约 30 次更新/秒，包含行动、停住观察、向侧面避开和边移动边开火。捕获脚本断言冻结时存在实际威胁、世界时间及威胁位置不变、全程未受伤、首敌由真实投射物击败。没有领取票据或写入档案/公网榜。

重录只在本机 Vite 开发预览进行；捕获入口位于 `tests/browser-fixtures/`，不打包到公开站。当前原始证据是 `output/entry-demo/readback.json` 与 `source.webm`（本地生成产物，不提交）。命令在项目目录执行：

```powershell
node scripts/capture-entry-demo.mjs http://127.0.0.1:49511/
ffmpeg -y -hide_banner -i output/entry-demo/source.webm -an -vf fps=30 -c:v libx264 -crf 23 -preset medium -pix_fmt yuv420p -movflags +faststart assets/entry/time-control-demo.mp4
ffmpeg -y -hide_banner -i output/entry-demo/source.webm -ss 1.8 -frames:v 1 assets/entry/time-control-poster.png
Copy-Item -LiteralPath output/entry-demo/source.webm -Destination assets/entry/time-control-demo.webm
```

这些命令只替换本任务的演示文件。战斗规则更新后应重新检查录制断言、画面和字幕时点，不把旧片当成新规则证据。字体/浏览器调度会让重录时长略有差异；不是逐字节可重建的素材。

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

构建后运行 `npm run budget:entry`，超限或缺失依赖时返回失败；CI 在构建后执行同一检查。统计构建 HTML、全部输出 JS/CSS（含未在 HTML 列出的拆分块）、当前图标及视频海报；同一文件不同路径写法只计一次，大写 HTML 标签也不能漏过外部资源检查。内联图标计入图标/美术上限，但总量不与 HTML 重复计数。

| 项目 | 原始体积上限 | gzip 估算上限 |
|---|---:|---:|
| HTML | 40 KiB | — |
| 全部 JS | 550 KiB | 180 KiB |
| 全部 CSS | 64 KiB | 20 KiB |
| 图标 | 4 KiB | — |
| 图标＋海报 | 256 KiB | — |
| 上述固定资源总和 | 1 MiB | 400 KiB |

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
