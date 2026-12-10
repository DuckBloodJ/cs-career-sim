# AGENTS.md — CS 职业生涯模拟器开发总控指令 (V2.0)

本仓库为 **CS 职业生涯模拟器（CS Career Simulator）**。所有在此仓库中工作的 AI Agent（包括 Antigravity 手动会话与 `/automation` 定时会话）必须严格遵守本文件及 `docs/` 下全部文档的约束。

---

## 1. 最高工程准则：`ponytail` 极简主义
本项目全程强制启用 `ponytail` Skill（`DietrichGebert/ponytail`）。编码与架构决策必须始终遵循其核心原则：
- **像最“懒”的资深工程师一样思考**：最好的代码是你没写出来的代码。严禁为了“未来可能扩展”编写多余的抽象工厂、无用中间件或过度设计的继承体系。
- **核心引擎纯 TypeScript 化**：`src/engine/` 严禁导入任何 React、DOM 或浏览器全局 API，必须保持纯函数/可确定性测试（支持传入 PRNG seed），以便 Vitest 与 Monte Carlo 批量脚本毫秒级运行。
- **数据与逻辑彻底解耦**：赛程、赛制、战队阵容、位置权重、天赋、梗事件、固定历史事件、成就全部通过 `src/data/` 下的 JSON/TS 配置表驱动，禁止将具体战队名、赛事名或梗文本硬编码进引擎逻辑。
- **最小依赖原则**：不得擅自引入重型图表库、UI 组件库（如 AntD/MUI）或冗余工具包。

---

## 2. Skill 矩阵与自动安装检查（V2.0 方案 A）
在开始任何开发任务前，Agent 需检查本地/工作区 Antigravity Skills 目录（`.agents/skills/` 或全局 `~/.gemini/antigravity/skills/`）是否已安装以下 Skill。若缺失，先执行对应命令安装后再开工：

```bash
npx skills add emilkowalski/skills --skill emil-design-eng -a antigravity
npx skills add anthropics/skills --skill frontend-design -a antigravity
npx skills add omer-metin/skills-for-antigravity --skill game-ui-design -a antigravity
npx skills add Dammyjay93/interface-design --skill interface-design -a antigravity
npx skills add anthropics/skills --skill canvas-design -a antigravity
npx skills add vercel-labs/agent-skills --skill web-design-guidelines -a antigravity
```

### 各 Skill 的职责边界（严格按场景调用，禁止冲突）
| Skill | 职责范围 | 触发时机 |
| :--- | :--- | :--- |
| **`ponytail`** | 架构极简、防过度封装、代码精简审查 | **全程强制生效** |
| **`frontend-design`** | 主题氛围破局、去 AI 表单味、精简功能性文案 | 开发 `WelcomeView`（欢迎页）及重构页面整体视觉时 |
| **`game-ui-design`** | 游戏 HUD 信息减法、高密度状态瞬间可读性、转盘与决赛交互心智（**豁免手柄优先/Controller-first 规则，仅采用桌面键鼠规范**） | 开发 `SetupView`、转盘组件、`CareerView`、`FinalMatchView` 时 |
| **`interface-design`** | 通过 `.interface-design/system.md` 锁死间距、层级、色盘与组件规范，保证跨会话风格一致 | 开发高密度数据面板、`CareerView` 与本地 `/admin` 后台时 |
| **`emil-design-eng`** | 交互物理与微动效（电报/传真顶部打印推挤动画、转盘减速回弹、决赛局分点亮） | 开发/修复所有交互动效组件时 |
| **`canvas-design`** | 编辑级平面海报排版、字体层级与留白构图 | **仅限**开发/维护 `Top20PosterModal` 与 `SummaryView` 长图导出时 |
| **`web-design-guidelines`** | UI/UX 质检门禁（对齐、字阶、表单、可访问性，输出 `file:line` 级修复清单） | **每次修改 `src/components/` 后、提交 PR 前必须运行一次审查并修复全部阻塞项** |

> **冲突仲裁规则**：若创意类 Skill 的默认偏好与 `docs/DESIGN.md`、`docs/V2_SPEC.md` 或 `docs/PRD_ARCHITECTURE.md` 冲突（例如企图删减业务数据字段、加入 Emoji、使用霓虹发光或彩色圆角胶囊），**一律以项目 `docs/` 文档为最高优先级**。

---

## 3. 必读上下文文档
每次开启新对话认领 Issue 时，按以下顺序快速读取相关文档，禁止凭记忆臆造字段：
1. `docs/V2_SPEC.md` — V2.0 完整修改规范、新 Schema、UI/动效细则、`/admin` 后台与 Monte Carlo 校准标准。
2. `docs/DESIGN.md` — 类 HLTV 极简蓝灰/黑金 UI 视觉红线。
3. `docs/DATA_SCHEMA.md` — L2 静态表 Schema 与公式契约。
4. `.interface-design/system.md`（若已生成）— 跨会话 UI 设计令牌与层级规范。

---

## 4. V2.0 双轨协作与自动化规则（适配 `/automation`）
V2.0 采用 **Stage 0 基座 + 轨道 A（功能/引擎/UI） + 轨道 B（独立数据核查与扩充）** 双轨并行开发：

### 轨道隔离红线
- **轨道 A（`track-a`）**：负责引擎、UI、动效、`/admin` 后台与 Monte Carlo 校准。除最小单测 fixture 外，禁止大规模修改历史年份数据。
- **轨道 B（`track-b` 及细粒度子轨 `track-b-fact` / `track-b-hist` / `track-b-meme` / 后续汇总判别子轨）**：**只允许修改 `src/data/` 或 `data-staging/memes/` 下的数据文件**，严禁修改 `src/engine/`、`src/components/` 或任何构建配置。
  - `track-b-fact`：按单年份（2014–2027）核查修正 `src/data/eras/{year}.json` 赛程/赛制/图池与 `src/data/teams.json` 对应年份阵容快照。
  - `track-b-hist`：按单年份（2014–2027）核查并向 `src/data/historicalEvents.json` 补充该年固定时代与豪门历史大事件。
  - `track-b-meme`：按年份收集 Reddit/Liquipedia 梗，或分批清洗本地 `.cache/sb6657-raw/` 原始数据；**全部只输出到 `data-staging/memes/`，严格只洗不判，严禁直接修改 `src/data/`**。
  - 第 4 子轨（汇总判别子轨）：待 `data-staging/memes/` 清洗完成后再行创建，统一判别合入 `src/data/` 并做 Monte Carlo 回归。
  - **强制联网核查与 PR 溯源**：历年赛制、图池、阵容快照、历史大事件及外网梗必须优先联网检索 **Liquipedia**（次选 HLTV / Reddit）核实，严禁凭模型记忆编造；PR 正文必须列出核查链接或原始语料来源清单。

### Phase A5：Monte Carlo 双 Agent 数值校准与评审协议
所有涉及核心数值计算的模块（评分分布、重尾波动、赛事晋级/夺冠率、HLTV TOP20/TOP1 入选率、转会报价与退役年龄、事件触发频次、成就达成率）必须通过双 Agent 闭环校准：
1. **校准 Agent（Issue 执行轮）**：运行 `npm run sim:balance`（默认 $N = 5000$ 局），生成 `reports/monte-carlo-report.json` 与 `reports/monte-carlo-summary.md`，对照 `docs/V2_SPEC.md` 目标区间调整引擎参数，直至所有核心指标落入目标带后提交 PR（附完整统计摘要）。
2. **评审 Agent（下一轮独立 `/automation` 会话）**：以独立审阅者身份检查 PR 中的统计报告，核验是否存在“躺冠进前十”、“某事件概率畸高”、“死成就（0% 达成）”或“年龄曲线崩溃”等异常；若存在偏差，直接切入 PR 分支微调或留评打回，禁止在未看统计报告的情况下盲目合并。

---

## 5. GitHub Issue / PR / Test 自动化开发流
每次 `/automation` 会话严格执行 **单 Issue 闭环**：
1. **检查、独立审查并自动合并挂起 PR**：
   - `git fetch origin && git checkout main && git pull`
   - `gh pr list --state open --json number,title,headRefName,mergeable`
   - 若存在挂起 PR（取编号最小者 `<PR>`）：
     - 若 `gh pr checks <PR>` 仍在运行，直接结束本轮会话。
     - 执行 `gh pr diff <PR>` 独立审查：代码类 PR 按 `ponytail` + `web-design-guidelines` 审查；数据类 PR 核查 JSON Schema 与 Liquipedia 溯源；校准类 PR 核查 Monte Carlo 统计报告。
     - 有阻塞项则切分支修复、过本地门禁后推送并结束本轮；CI 全绿且无阻塞项则 `gh pr comment` 输出简明结论并 `gh pr merge <PR> --squash --delete-branch`，切回 `main` 拉取最新代码后继续第 2 步。
     - *严禁*自我批准或在同一轮会话内合并自己刚创建的 PR。
2. **认领单个最小编号 Issue**：
   - 若会话指定了具体子轨标签（如 `track-b-fact`、`track-b-hist`、`track-b-meme` 等），仅在该子轨标签下选取编号最小且带 `ready` 标签、未被 PR 占用的 Issue；未指定子轨时按 `stage-0` → `track-a` → `track-b-*` / `track-b` 优先级选取。
   - 评论 `Claiming this issue in automated session.` 并切出分支 `feat/issue-<number>-<short-slug>`。
3. **实现与验证门禁（全部通过方可提 PR）**：
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```
   - 涉及数值或数据批次的 PR，额外执行 `npm run sim:balance -- --runs=1000` 确认无崩溃或极端数值回归。
4. **提交 PR 并干净退出**：
   - 使用 `gh pr create` 提交 PR，正文必须包含 `Closes #<number>`、变更摘要、本地验证结果及对应审查确认。
   - **每次会话严格只完成 1 个 Issue 后立即终止**。