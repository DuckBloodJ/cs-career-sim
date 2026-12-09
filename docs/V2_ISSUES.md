# V2.0 GitHub Issue 自动化任务清单

以下 Issue 可直接按顺序在 GitHub 创建，供 Antigravity `/automation` 逐个认领执行。
**标签约定**：`stage-0`、`track-a`、`track-b`、`ready`、`data-only`、`calibration`。

---

## Stage 0：契约与规范冻结（必须最先完成）

### Issue #V2-01 `[stage-0]` 冻结 V2 Schema 契约、升级 Skill 矩阵与设计令牌
- **Labels**: `stage-0`, `ready`
- **任务内容**：
  1. 按 `AGENTS.md` 检查并安装方案 A 全部 Skills（`frontend-design`、`game-ui-design`、`interface-design`、`emil-design-eng`、`canvas-design`、`web-design-guidelines`）。
  2. 在 `src/types/` 中新增 `TournamentFormat` 与 `HistoricalEraEvent` 类型定义，并创建空的 `src/data/historicalEvents.json` 种子文件及导出。
  3. 使用 `interface-design` 生成 `.interface-design/system.md`，固化 V2 视觉令牌与精简文案红线。
- **验收标准**：`npm run typecheck && npm run lint && npm test && npm run build` 全绿；新类型可被引擎正常导入。

---

## 轨道 A：功能重构、引擎调优、UI 升级与 Monte Carlo 校准

### Issue #V2-02 `[track-a / A1]` 重写 HLTV TOP20 公式并接入赛制字段与历史事件双分支引擎
- **Labels**: `track-a`, `ready`
- **依赖**: `#V2-01`
- **任务内容**：
  1. 按 `docs/V2_SPEC.md` Phase A1 重写 `src/engine/hltvEngine.ts`（样本衰减、超额 Rating 与 `< 1.04` 陡峭惩罚、Top-6 个人贡献加权赛事分、Playoff 权重）。
  2. 更新 `src/engine/simulator.ts` 与 `matchEngine.ts`，支持按 `tournament.format` 输出准确赛制淘汰阶段文案。
  3. 接入 `historicalEvents.json` 扫描逻辑：玩家在涉事队伍触发抉择/转盘，玩家无关则播报真实历史次级新闻。
  4. 补充完整 Vitest 单元测试（验证 0.92 工具人躺冠无法进 TOP20、瑞士轮不出现“小组赛出局”、历史事件双分支正确触发）。
- **验收标准**：全部单测通过，4 项验证门禁全绿。

### Issue #V2-03 `[track-a / A2]` 新增独立欢迎页、精简文案、天赋重抽上限与转盘开局流修复
- **Labels**: `track-a`, `ready`
- **依赖**: `#V2-01`
- **任务内容**：
  1. 使用 `frontend-design` + `game-ui-design` 实现 `WelcomeView`（简洁有氛围，仅保留「掌舵模式」与「天命转盘模式」双入口）；将 `WORLDLINE TELEMETRY` 侧栏移至顶栏弹窗。
  2. 精简建档页所有冗余解释性文案。
  3. 掌舵模式天赋十连改为**最多重抽 3 次**，每次重抽自动清空已选天赋。
  4. 重构转盘模式专属开局页与通用转盘/滚轮动效组件（`emil-design-eng`）：`点击随机按钮` → `依次滚动抽取并锁定各项数据` → `停留展示` → `玩家手动点击开始进入游戏`；生涯内转盘决策同步接入该动画。
- **验收标准**：通过 `web-design-guidelines` 审查；双模式完整流程手动/测试验证无闪跳 BUG；4 项验证门禁全绿。

### Issue #V2-04 `[track-a / A3]` 补齐真实 SVG 国旗/选手剪影/战队 LOGO、修复电报动效与时间轴缩进及 1x/2x 倍速
- **Labels**: `track-a`, `ready`
- **依赖**: `#V2-03`
- **任务内容**：
  1. 实现 `CountryFlag.tsx`（真实 SVG 国旗）、`PlayerSilhouette.tsx`（胸部以上黑色剪影 SVG）、`TeamLogo.tsx`（战队 LOGO + 无图降级盾牌 SVG），接入建档页、左侧档案栏、`FinalMatchView` 比分板与 `Top20PosterModal`。
  2. `CareerView` 时间轴次级动态（新闻/评论/随机事件）左侧边界向右缩进，明确区分主赛事节点与次级动态。
  3. 使用 Framer Motion `AnimatePresence` + `layout` + `emil-design-eng` 修复电报/传真“旧卡整体下移 + 新卡顶部打印推出”动效。
  4. 自动推进补齐 **暂停 / 1x / 2x** 切换。
- **验收标准**：通过 `web-design-guidelines` 审查；无图片 404（缺图正常降级盾牌）；4 项验证门禁全绿。

### Issue #V2-05 `[track-a / A4]` 实现本地 Vite Dev `/admin` 数据可视化管理后台
- **Labels**: `track-a`, `ready`
- **依赖**: `#V2-01`
- **任务内容**：
  1. 在 `vite.config.ts` 中新增仅开发环境生效（`apply: 'serve'`）的 `/api/admin/data` 读写中间件（写回前做结构校验）。
  2. 使用 `interface-design` 实现 `/admin` 可视化页面，支持三类数据（赛程赛制图池阵容 / 烂梗评论随机事件成就 / 固定时代与战队历史事件）的浏览、搜索、修改、新增与写回 `src/data/`。
- **验收标准**：`npm run build` 产物不包含 `/admin` 写接口；开发态读写 `src/data/` 正常且格式整洁；4 项验证门禁全绿。

### Issue #V2-06 `[track-a / A5-1]` 编写 Monte Carlo 批量模拟脚本并执行全量数值校准
- **Labels**: `track-a`, `calibration`, `ready`
- **依赖**: `#V2-02`
- **任务内容**：
  1. 编写 `scripts/monte-carlo.ts` 并在 `package.json` 注册 `npm run sim:balance`，支持并发/高速模拟 $N=5000$ 局完整生涯。
  2. 统计并输出 `reports/monte-carlo-report.json` 与 `reports/monte-carlo-summary.md`，覆盖 Rating 分布、TOP20/TOP10/TOP1 入选率、赛事夺冠与预选赛通过率、退役年龄与原因分布、全部事件触发频次与成就达成率。
  3. 对照 `docs/V2_SPEC.md` Phase A5 目标参考带，校准引擎参数与基础权重直至全部核心指标达标，并在 PR 中附完整统计摘要。
- **验收标准**：5000 局模拟无异常抛错；TOP20/TOP1、Rating、事件频次与成就分布全部落入目标带；4 项验证门禁全绿。

### Issue #V2-07 `[track-a / A5-2]` 独立 Agent 执行 Monte Carlo 校准报告数据 Review 与复核
- **Labels**: `track-a`, `calibration`, `ready`
- **依赖**: `#V2-06`
- **任务内容**：
  1. 在全新上下文中独立复跑 `npm run sim:balance -- --runs=5000 --seed=202609`，对比核验 `#V2-06` 报告稳定性。
  2. 逐项审计是否存在“低 Rating 躺冠进前十”“某剧情/事件概率畸高”“0% 死成就”或“年龄曲线崩溃”。
  3. 若发现偏差则直接微调并重跑验证；若全部合理则输出 `reports/monte-carlo-review.md` 评审结论。
- **验收标准**：独立复核结论明确，所有异常项清零，4 项验证门禁全绿。

---

## 轨道 B：独立数据核查与内容扩充（强制联网 Liquipedia，仅改 `src/data/`）

### Issue #V2-08 `[track-b / B1-1]` 联网核查修正 2014–2017 年赛程、赛制、图池与阵容快照
- **Labels**: `track-b`, `data-only`, `ready`
- **依赖**: `#V2-01`
- **任务内容**：强制检索 Liquipedia，逐年核对并修正 `2014.json` ~ `2017.json` 的赛事 `format`、现役图池、参赛名单与 `teams.json` 对应年份阵容快照。PR 正文附核查链接。

### Issue #V2-09 `[track-b / B1-2]` 联网核查修正 2018–2021 年赛程、赛制、图池与阵容快照
- **Labels**: `track-b`, `data-only`, `ready`
- **依赖**: `#V2-01`
- **任务内容**：强制检索 Liquipedia，逐年核对并修正 `2018.json` ~ `2021.json` 的赛事 `format`、现役图池、参赛名单与 `teams.json` 对应年份阵容快照。PR 正文附核查链接。

### Issue #V2-10 `[track-b / B1-3]` 联网核查修正 2022–2024 年赛程、赛制、图池与阵容快照
- **Labels**: `track-b`, `data-only`, `ready`
- **依赖**: `#V2-01`
- **任务内容**：强制检索 Liquipedia，核对修正 `2022.json` ~ `2024.json` 及阵容快照（重点修正 2024 HEROIC cadiaN 离队时间、CS2 图池更替等）。PR 正文附核查链接。

### Issue #V2-11 `[track-b / B1-4]` 联网核查修正 2025–2027 年赛程、赛制、图池与阵容快照
- **Labels**: `track-b`, `data-only`, `ready`
- **依赖**: `#V2-01`
- **任务内容**：强制检索 Liquipedia，核对修正 `2025.json` ~ `2027.json` 及阵容快照（重点修正 2026 科隆 Major 赛制与参赛队、2027 Spirit chopper 阵容、2027 图池 Overpass 等）。PR 正文附核查链接。

### Issue #V2-12 `[track-b / B2-1]` 扩充固定历史事件：丹麦/北欧与 Heroic/Astralis 专题
- **Labels**: `track-b`, `data-only`, `ready`
- **依赖**: `#V2-02`
- **任务内容**：联网核查史实，向 `src/data/historicalEvents.json` 新增 6–10 条丹麦/北欧赛区固定历史事件（必含 2020 Heroic Hunden 教练 Bug 事件、Astralis 王朝与人员变动等），每条补齐玩家涉事抉择与旁观史实双分支及 Liquipedia 链接。

### Issue #V2-13 `[track-b / B2-2]` 扩充固定历史事件：CIS 与 NaVi/Spirit/VP 专题
- **Labels**: `track-b`, `data-only`, `ready`
- **依赖**: `#V2-02`
- **任务内容**：联网核查史实，新增 6–10 条 CIS 豪门固定历史事件（含 NaVi 2021 斯德哥尔摩全胜、Spirit 2024 卡托/上海 Major 崛起等），补齐双分支与来源链接。

### Issue #V2-14 `[track-b / B2-3]` 扩充固定历史事件：欧洲国际纵队 FaZe/G2/Vitality 专题
- **Labels**: `track-b`, `data-only`, `ready`
- **依赖**: `#V2-02`
- **任务内容**：联网核查史实，新增 6–10 条欧洲国际纵队固定历史事件（含 FaZe 波士顿/安特卫普、G2 NiKo 悲情线、Vitality 巴黎/2025 王朝等），补齐双分支与来源链接。

### Issue #V2-15 `[track-b / B2-4]` 扩充固定历史事件：美洲与 APAC/CNCS 专题
- **Labels**: `track-b`, `data-only`, `ready`
- **依赖**: `#V2-02`
- **任务内容**：联网核查史实，新增 6–10 条美洲与亚太/CNCS 固定历史事件（含 iBP、Liquid 63 天大满贯、TYLOO/LVG/The MongolZ 关键节点等），补齐双分支与来源链接。

### Issue #V2-16 `[track-b / B3-1]` 大幅扩充社区伪评论模板库（根治高频率复读）
- **Labels**: `track-b`, `data-only`, `ready`
- **依赖**: `#V2-01`
- **任务内容**：按“夺冠/爆冷晋级/常规发挥/关键局拉胯/预选出局/转会官宣”等场景，扩充至少 80+ 条贴吧/HLTV 风格高质量社区评论模板，并检查去重冷却配置。

### Issue #V2-17 `[track-b / B3-2]` 扩充随机梗事件与成就库 + Monte Carlo 终局回归校验
- **Labels**: `track-b`, `data-only`, `calibration`, `ready`
- **依赖**: `#V2-07`, `#V2-16`
- **任务内容**：新增 25+ 条高质量随机梗事件与 8–12 个新成就；完成后运行 `npm run sim:balance -- --runs=3000` 确认新增事件与成就无权重畸高或 0% 死条目，并在 PR 中附回归摘要。