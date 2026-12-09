# CS 职业生涯模拟器 V2.0 完整技术与设计细化规范

本文档为 V2.0 迭代的最高实现基准，拆分为 **Stage 0（契约基座）**、**轨道 A（A1–A5 功能/引擎/UI/后台/校准）** 与 **轨道 B（B1–B3 史实核查与内容扩充）**。

---

## Stage 0：契约与规范冻结

### 0.1 赛事赛制 Schema 升级（`src/types/` & `src/data/eras/*.json`）
为根治“2026 科隆 Major 小组赛出局”等赛制事实错误，在 `TournamentScheduleItem` 中新增显式赛制字段：
```ts
export type TournamentFormat =
  | 'swiss'          // 瑞士轮（如 Major / PGL / 近年 IEM 阶段）
  | 'gsl_groups'     // GSL 双败小组赛（如经典 IEM 卡托/科隆小组赛）
  | 'double_elim'    // 全程双败淘汰
  | 'single_elim'    // 全程单败淘汰
  | 'round_robin'    // 循环赛小组（如部分 EPL 赛季）
  | 'play_in_gsl';   // Play-In + GSL 小组赛
```
- 引擎与叙事层根据 `format` 动态映射淘汰阶段文案（例如 `swiss` 出局显示“瑞士轮 1-3 / 2-3 止步”，禁止统称“小组赛出局”）。
- 兼容默认值：在轨道 B 完成全年份核查前，未显式标注的旧数据按 `tier === 'MAJOR' && year >= 2017 ? 'swiss' : 'gsl_groups'` 降级回退。

### 0.2 固定时代事件 & 特定战队历史事件 Schema（`src/data/historicalEvents.json`）
新增独立表 `historicalEvents.json`，用于承载每年固定时代事件与豪门专属历史事件（如 2020 Heroic Hunden 教练 Bug 事件、2014 iBP 假赛、2023 CS2 发售切换等）：
```ts
export interface HistoricalEraEvent {
  id: string;
  year: number;
  month: number;
  period: Period;
  scope: 'era_global' | 'team_specific';
  targetTeamIds?: string[];       // scope === 'team_specific' 时必填
  title: string;
  /** 玩家在涉事队伍中（或全局事件涉事）时触发：掌舵模式弹抉择，转盘模式走转盘加权抽取 */
  involvedPrompt: string;
  involvedChoices: Array<{
    id: string;
    label: string;
    autoWeight: number;
    resultText: string;
    effects: Record<string, number | boolean | string>;
  }>;
  /** 玩家不在涉事队伍时触发：按真实历史静默播报为次级新闻动态 */
  observerNewsText: string;
  sourceUrl?: string;             // Liquipedia / HLTV 核查来源
}
```

### 0.3 设计令牌冻结（`.interface-design/system.md`）
Stage 0 同步生成 `.interface-design/system.md`，固化：
- 零 Emoji、锐利边框（`rounded-none` 或 `2px`）、深蓝灰底色 + 黑金高光红线。
- 精简文案原则：移除所有说明性长段落，仅保留短标签（2–6 字）与数值指标。

---

## 轨道 A：功能重构、引擎调优、UI 升级与 Monte Carlo 校准

### Phase A1：引擎修复 + 新 HLTV TOP20 公式 + 赛制与历史事件引擎接入

#### 1. 新版 HLTV TOP20 评选公式（重写 `src/engine/hltvEngine.ts`）
彻底废除旧版“绝对 Rating 乘数 + 无限累加出场次”公式，改为贴近真实 CS 评选标准的**超额评分 × 样本衰减 × 个人贡献加权荣誉**模型：

1. **T1/Major 样本量衰减系数**（防止单场爆种空降前十）：
   $$S_{\text{sample}} = \min\!\left(1,\; \frac{N_{T1}}{5}\right)^{0.75}$$
   其中 $N_{T1}$ 为当年实际参加的 `MAJOR` + `T1` 赛事数（不含预选赛出局）。若 $N_{T1} < 2$，直接无缘 TOP20。
2. **个人超额 Rating 核心分**（以 $1.00$ 为基准，对 $< 1.04$ 施加陡峭惩罚，封堵工具人躺冠）：
   $$R_{\text{eff}} = 0.65 \cdot \text{AvgRating}_{T1} + 0.35 \cdot \text{AvgRating}_{\text{Playoff}}$$
   （若当年无淘汰赛样本，则 $\text{AvgRating}_{\text{Playoff}} = \text{AvgRating}_{T1} - 0.04$）
   $$P_{\text{rating}} = \begin{cases} (R_{\text{eff}} - 1.00) \times 220, & R_{\text{eff}} \ge 1.04 \\ (R_{\text{eff}} - 1.04) \times 380 + 8.8, & R_{\text{eff}} < 1.04 \end{cases}$$
3. **个人贡献加权的 Top-$K$ 赛事荣誉分**（仅取当年最佳 $K=6$ 场 T1/Major 战绩，且每场名次分必须乘以该场个人表现系数 $C_i = \text{clamp}\!\left(\frac{\text{Rating}_i - 0.85}{0.30},\; 0.15,\; 1.35\right)$）：
   $$P_{\text{events}} = \sum_{i \in \text{Top } 6} \text{PlacementPts}_i \times C_i$$
   $$P_{\text{awards}} = \sum_{i} \left(\text{MVP}_i \times 14 + \text{EVP}_i \times 5.5\right) \times (\text{isMajor}_i ? 1.45 : 1.0)$$
4. **总分与排名映射**：
   $$\text{AnnualScore} = S_{\text{sample}} \times \left(P_{\text{rating}} + P_{\text{events}} + P_{\text{awards}}\right)$$
   - 初始基准线（将在 Phase A5 由 Monte Carlo 精细校准）：`UNRANKED_CUTOFF = 32`、`SCORE_FOR_TOP20 = 38`、`SCORE_FOR_TOP1 = 108`；高斯抽样窗口收紧为 $\pm 2$ 位（$\sigma = 0.85$）。

#### 2. 赛制与固定历史事件接入（`src/engine/simulator.ts` & `matchEngine.ts`）
- 淘汰阶段文案与 `TournamentRecord` 绑定 `tournament.format`。
- 在 `stepCareer` 时间跳跃推进期间，扫描落在 `(prevDate, targetDate]` 区间内的 `historicalEvents.json`：
  - 若玩家在 `targetTeamIds` 内（或 `scope === 'era_global'`），触发 `involvedChoices`（掌舵模式暂停弹窗；转盘模式走转盘加权抽取）。
  - 若玩家不在涉事队伍内，直接向 `gapEvents` 写入一条 `observerNewsText` 次级历史新闻动态。

---

### Phase A2：欢迎页 + 双模式专属开局 + 转盘动画与流程修复

1. **独立欢迎页（`src/components/WelcomeView.tsx`）**：
   - 应用启动默认进入欢迎页，不再直接进入捏人表单。
   - 视觉采用 `frontend-design` + `docs/DESIGN.md` 电竞广播大屏风格：主标题 + 极简氛围背景 + 两个核心入口卡片：**掌舵模式（STEER）** 与 **天命转盘模式（ROULETTE）**。
   - 将原建档页右侧占屏的 `WORLDLINE TELEMETRY` 侧栏移出，改为顶栏「全服世界线」弹窗入口，彻底释放建档区横向空间。
2. **精简冗余文案**：
   - 删去所有“跳过繁琐构筑，一键启动……”“01~06 步骤说明卡”等说明书式长文案，用紧凑的标签、图标与数值直接表达。
3. **掌舵模式开局修复（`SetupView`）**：
   - 天赋十连重抽增加上限：**最多重抽 3 次**（按钮显示 `重抽 (3/3)`，归零后禁用）。
   - 每次点击重抽，**自动清空当前已勾选的天赋**，防止残留旧池 ID。
4. **转盘模式专属开局与真实转盘动画（`RouletteSetupView` & `RouletteWheelModal`）**：
   - 修复“开局随机数据闪现半秒直接进游戏”的 BUG，改为严格三步流：
     1. 玩家进入转盘模式专属开局页，点击 **`启动命运转盘`** 按钮。
     2. 触发真实**物理减速滚动转盘/老虎机滚轮动画**（由 `emil-design-eng` 驱动，支持“跳过动画”按钮），依次抽取并锁定：`游戏 ID` → `国籍/赛区` → `T/CT 位置与 IGL` → `出道年代与首发战队` → `3 项天赋` → `60 点六维分配`。
     3. 全部抽完后**停留在结果展示界面**，待玩家看完面板并手动点击 **`进入职业赛场`** 按钮后才正式进入 `CareerView`。
   - 生涯中的转盘随机决策（转会、关键历史事件、命运分支）复用同一套真实滚轮/转盘动效组件，不再瞬间出结果。

---

### Phase A3：视觉资产补全 + 生涯页动效与时间轴层级修复

1. **真实 SVG 国旗**：
   - 引入轻量级 SVG 国旗方案（或按 `COUNTRIES` 清单内置标准 4:3 矢量 SVG 国旗组件 `CountryFlag.tsx`），全面替换国籍选择、左侧选手档案、决赛比分板与 TOP20 海报中的 `[UA]`/`[CN]` 字母代码。
2. **选手人像剪影占位（`PlayerSilhouette.tsx`）**：
   - 设计简洁、高辨识度的**胸部以上黑色/深灰电竞选手剪影 SVG**（头戴监听耳机轮廓，极简几何线条），嵌入左侧玩家属性栏头像框与 `Top20PosterModal` 主视觉占位处。
3. **战队 LOGO 与无图降级盾牌（`TeamLogo.tsx`）**：
   - 为主要豪门战队配置 `public/logos/{teamId}.svg`（或轻量矢量图标映射），无图时自动降级为**带战队主色与缩写字母的极简几何盾牌 SVG**。
   - 接入左侧玩家属性面板当前战队栏、转会报价项以及 `FinalMatchView` 顶部与比分板双方战队处。
4. **时间轴主次层级重构（`CareerView`）**：
   - **主赛事节点**（Major / T1 / T2 / 预选赛战报）：占满时间轴主列全宽，左侧带强色标竖条。
   - **次级动态消息**（赛场名场面、队内热议、社区热评、旁观历史新闻）：左侧边界**向右缩进 `24px–32px`（如 `ml-7`）**，辅以细弱左侧连接竖线与更紧凑的字号/内边距，一眼区分主次。
5. **电报/传真打印机动画修复（`CareerView`）**：
   - 排查并修复当前点击“下一节点”直接闪现的问题：使用 Framer Motion `AnimatePresence initial={false}` + 容器内已有卡片 `layout="position"` + 新插入顶部卡片 `initial={{ opacity: 0, y: -28, scaleY: 0.92 }}` → `animate={{ opacity: 1, y: 0, scaleY: 1 }}`（配合 `emil-design-eng` 弹簧曲线），确保**已有卡片平滑整体下移，新事件从顶部打印推出**。
6. **自动推进倍速补齐**：
   - 将原单一 `自动 2x` 按钮升级为状态循环或分段切换：**`暂停` / `1x` / `2x`**（`1x` 约 `1600ms/步`，`2x` 约 `800ms/步`），确保与电报打印动画时长匹配、不互相打断。

---

### Phase A4：本地后台数据管理（Vite Dev 中间件 `/admin`）

1. **架构约束（仅限本地开发态）**：
   - 在 `vite.config.ts` 注册自定义插件 `localAdminPlugin`（`apply: 'serve'`，生产构建完全剥离，零线上安全风险）。
   - 提供 REST 接口：
     - `GET /api/admin/data`：读取 `src/data/` 下三类 JSON 数据。
     - `PUT /api/admin/data/:category`：先通过 TypeScript/JSON 结构校验，再以 2 空格格式化写回对应 `src/data/` 文件。
2. **前端可视化管理页（`/admin` 路由，仅 `import.meta.env.DEV` 可见）**：
   - 遵循 `.interface-design/system.md` 高密度后台风格，提供三大标签页与实时搜索/年份筛选/新增/编辑/删除/保存：
     1. **赛事与阵容库**：历年赛程、赛制 (`format`)、现役图池 (`activeMapPool`)、战队历年阵容快照 (`teams.json` snapshots)。
     2. **烂梗与成就库**：社区评论模板、普通随机事件、成就配置。
     3. **历史大事件库**：`historicalEvents.json`（固定时代事件 + 特定战队专属历史事件的双分支编辑）。

---

### Phase A5：全量数值 Monte Carlo 校准与双 Agent 数据评审

1. **批量模拟脚本（`scripts/monte-carlo.ts`，注册 `npm run sim:balance`）**：
   - 直接调用纯 TS 引擎 `src/engine/`，默认运行 $N = 5000$ 局完整生涯（均匀覆盖 2014–2025 出道年份、掌舵随机与转盘模式、各攻防位置与 IGL 比例）。
   - 输出机器可读的 `reports/monte-carlo-report.json` 与人类/评审 Agent 可读的 `reports/monte-carlo-summary.md`。
2. **必须纳入校准的全量核心指标与目标参考带**：
   | 维度 | 核心统计指标 | 目标参考带（真实 CS 体感） |
   | :--- | :--- | :--- |
   | **Rating 分布** | 全生涯 / T1 / 淘汰赛 Rating 均值、P10/P50/P90/P99、各位置均值差 | 均值 $1.01\text{–}1.05$，P95 $\approx 1.20\text{–}1.26$，纯 IGL 略低于狙击/明星步枪约 $0.05\text{–}0.08$ |
   | **HLTV TOP20** | 活跃 T1 赛季 TOP20 / TOP10 / TOP1 入选率；Rating $< 1.00$ 选手进榜率 | TOP20 占 T1 活跃赛季 $12\%\text{–}18\%$；TOP1 占 $0.5\%\text{–}1.5\%$；Rating $< 1.00$ 进 TOP20 概率 $< 0.5\%$ |
   | **赛事与晋级** | 预选赛通过率、Major 夺冠生涯占比、LOD-3 决赛触发率 | 生涯至少 1 座 Major 冠军占 $8\%\text{–}18\%$（避免全员大满贯或无人能夺冠） |
   | **转会与寿命** | 平均退役年龄、各类退役原因占比（体面/失业/2027 封顶/抽象结局） | 非 2027 截断样本平均退役年龄 $29\text{–}33$ 岁；抽象结局合计 $1\%\text{–}3\%$ |
   | **事件与成就** | 每个随机事件的单局触发率、每项成就的达成率、0% 死条目检测 | 无单一普通事件占比畸高（超过中位数 $3\times$ 需下调权重）；常规成就达成率 $2\%\text{–}35\%$，隐藏/史诗成就 $0.3\%\text{–}5\%$，**0 个死条目** |
3. **双 Agent 闭环**：
   - **Issue A5-1（执行与校准 Agent）**：编写脚本 → 跑 $5000$ 局基线 → 校准引擎常量与事件权重 → 再跑 $5000$ 局确认全部达标 → 提交含完整报告的 PR。
   - **Issue A5-2（独立评审 Agent）**：在下一轮全新上下文中审阅报告与代码，交叉复跑验证，确认无过拟合或数值漏洞后合并。

---

## 轨道 B：独立数据核查与内容扩充（`/automation` 定时任务轨）

### 通用执行铁律
- **严禁触碰代码**：仅修改 `src/data/` 下的 JSON 文件。
- **强制联网核查**：优先检索 `liquipedia.net/counterstrike`，次选 `hltv.org`。每条纠偏或新增历史事件必须可溯源，PR 正文附核查链接清单。
- **防复读与回归**：每批数据修改完成后，执行 `npm test` 与 `npm run sim:balance -- --runs=1000` 校验无 Schema 报错与权重畸变。

### 批次划分
1. **Phase B1（史实与赛制纠偏，4 批）**：
   - `B1-1`：2014–2017 年赛程、赛制、图池、战队阵容快照核查修正。
   - `B1-2`：2018–2021 年核查修正。
   - `B1-3`：2022–2024 年核查修正（重点修正 2024 HEROIC cadiaN 离队时间、CS2 图池切换等）。
   - `B1-4`：2025–2027 年核查修正（重点修正 2026 科隆 Major 赛制与参赛队、2027 Spirit chopper 阵容、2027 图池 Overpass 等）。
2. **Phase B2（固定时代事件与战队专属历史事件，4 批）**：
   - `B2-1`：丹麦/北欧与 Heroic/Astralis 专题（含 2020 Heroic Hunden 教练 Bug 等）。
   - `B2-2`：CIS 赛区与 NaVi/Spirit/VP 专题（含 s1mple 时代、donk 崛起等）。
   - `B2-3`：欧洲国际纵队 FaZe/G2/Vitality/MOUZ 专题。
   - `B2-4`：美洲与 APAC/CNCS 专题（含 iBP、Liquid 大满贯、TYLOO/LVG/The MongolZ 高光等）。
3. **Phase B3（烂梗库与评论池大扩充，2 批）**：
   - `B3-1`：社区伪评论模板大幅扩容（按战绩区间、爆冷/翻盘/低迷/高光细分，根治连刷同条评论问题）。
   - `B3-2`：普通随机事件与新成就扩容，并运行 Monte Carlo 终局回归检查。