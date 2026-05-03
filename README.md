# Pixel Shooting Adventure

基于 HTML5 Canvas 的像素射击游戏。当前版本已重建为单一入口和 ES Module 模块结构，核心玩法是“玩家移动时世界才会推进”。

## 运行环境

- Node.js 18+，当前开发环境已验证 Node.js v24.11.1 可运行测试。
- 浏览器需要支持 ES Module、Canvas、LocalStorage 基础能力。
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

## 测试

```powershell
npm test
```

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
- 投射物运动、回旋弹、宝石磁吸
- 敌人射击和支援治疗行为

## 当前结构

```text
.
├── index.html
├── style.css
├── package.json
├── docs/
│   └── legacy/            # 旧 PRD、演示和历史文档归档
├── tests/
│   └── core.test.mjs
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
        ├── input-manager.js
        ├── motion-system.js
        ├── particle-system.js
        ├── resource-system.js
        ├── renderer.js
        ├── ui-controller.js
        └── world-data.js
```

## 控制

- WASD / 方向键：移动
- 空格 / 鼠标：射击
- U：升级菜单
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

旧的多入口 HTML、旧单文件脚本和无关 TypeScript 内容生成代码已移除。
