# AGENTS.md — CS 职业生涯模拟器开发总控指令

本仓库为 **CS 职业生涯模拟器（CS Career Simulator）**。所有在此仓库中工作的 AI Agent（包括 Antigravity 手动会话与 `/automation` 定时会话）必须严格遵守本文件及 `docs/` 下全部文档的约束。

---

## 1. 最高工程准则：`ponytail` 极简主义
本项目已启用 `ponytail` Skill（`DietrichGebert/ponytail`）。编码与架构决策必须始终遵循其核心原则：
- **像最“懒”的资深工程师一样思考**：最好的代码是你没写出来的代码。严禁为了“未来可能扩展”编写多余的抽象工厂、无用中间件或过度设计的继承体系。
- **核心引擎纯 TypeScript 化**：`src/engine/` 严禁导入任何 React、DOM 或浏览器全局 API，必须保持纯函数/可确定性测试（支持传入 PRNG seed），以便 Vitest 毫秒级运行单元测试。
- **数据与逻辑彻底解耦**：赛程、战队、位置权重、天赋、梗事件、成就全部通过 `src/data/` 下的 JSON/TS 配置表驱动，禁止将具体战队名、赛事名或梗文本硬编码进引擎逻辑。
- **最小依赖原则**：除 `PRD_ARCHITECTURE.md` 明确列出的依赖外，不得擅自引入重型图表库、UI 组件库（如 AntD/MUI）或冗余工具包。

---

## 2. Skill 矩阵与自动安装检查
在开始任何开发任务前（尤其是初始化阶段），Agent 需检查本地/工作区 Antigravity Skills 目录（`.agents/skills/` 或全局 `~/.gemini/antigravity/skills/`）是否已安装以下 Skill。若缺失，先执行对应命令安装后再开工：

```bash
npx skills add emilkowalski/skills --skill emil-design-eng -a antigravity
npx skills add miqdadbadjuber/anti-slop -a antigravity
npx skills add anthropics/skills --skill canvas-design -a antigravity
npx skills add vercel-labs/agent-skills --skill web-design-guidelines -a antigravity
```

### 各 Skill 的职责边界（严格按场景调用，禁止冲突）
| Skill | 职责范围 | 触发时机 |
| :--- | :--- | :--- |
| **`ponytail`** | 架构极简、防过度封装、代码精简审查 | **全程强制生效** |
| **`emil-design-eng`** | 交互物理与微动效（电报/传真顶部打印推挤动画、转盘滚动减速回弹、决赛平行四边形局分点亮） | 开发 `CareerView`、`FinalMatchView` 及交互动效组件时 |
| **`anti-slop`** | 消除廉价 AI 模板感，把控类 HLTV 电竞广播的视觉节奏与张力（**必须服从 `docs/DESIGN.md` 的零 Emoji、锐利边框与色盘红线**） | 开发所有常规游戏页面时 |
| **`canvas-design`** | 编辑级平面海报排版、字体层级与留白构图 | **仅限**开发 `Top20PosterModal`（无照片黑金海报）与 `SummaryView`（退役战绩长图导出）时 |
| **`web-design-guidelines`** | UI/UX 质检门禁（对齐、字阶、表单、可访问性，输出 `file:line` 级修复清单） | **每次修改 `src/components/` 后、提交 PR 前必须运行一次审查并修复全部阻塞项** |

> **冲突仲裁规则**：若创意类 Skill 的默认偏好与 `docs/DESIGN.md` 或 `docs/PRD_ARCHITECTURE.md` 冲突（例如企图删减业务数据字段、加入 Emoji、使用霓虹发光或彩色圆角胶囊），**一律以 `docs/DESIGN.md` 与 `docs/PRD_ARCHITECTURE.md` 为最高优先级**。

---

## 3. 必读上下文文档
每次开启新对话认领 Issue 时，按以下顺序快速读取文档，禁止凭记忆臆造字段：
1. `docs/PRD_ARCHITECTURE.md` — 玩法机制、双模式、T/CT 分位、时间跳跃与 LOD、安全防护与部署架构。
2. `docs/DESIGN.md` — 类 HLTV 极简蓝灰/黑金 UI 视觉红线、电报日志流、决赛 HUD 与黑金海报规范。
3. `docs/DATA_SCHEMA.md` — L2 五大静态表 Schema、加权 Roll 与重尾波动公式、Cloudflare Functions 接口契约。

---

## 4. GitHub Issue / PR / Test 自动化开发流（适配 `/automation`）
本项目以 **GitHub Issues** 作为唯一任务看板（Taskboard），配合 Antigravity `/automation` 定期在全新干净上下文中推进单个中等粒度 Issue。

### 每次自动化会话的标准执行步骤（严格单 Issue 闭环）
1. **检查、独立审查并自动合并挂起 PR**：
   - 执行 `git fetch origin && git checkout main && git pull`。
   - 执行 `gh pr list --state open --json number,title,headRefName,mergeable` 检查挂起 PR。
   - 若存在挂起 PR（取编号最小的一个 `<PR>`）：
     - 先检查 `gh pr checks <PR>`：若 CI 仍在运行则直接结束本轮会话。
     - 以独立审阅者身份执行 `gh pr diff <PR>`，按 `ponytail-review` 原则审查逻辑、测试与精简度；若改动包含 `src/components/`，同时对照 `docs/DESIGN.md` 与 `web-design-guidelines` 审查。
     - **若存在 CI 失败、合并冲突或审查发现阻塞问题**：切换到 PR 分支修复问题、通过本地全部验证门禁后推送，在 PR 评论说明修复内容并**立即结束本轮会话**（由下一轮新上下文复审）。
     - **若 CI 全绿且审查通过**：使用 `gh pr comment <PR>` 输出简明审查结论，然后执行 `gh pr merge <PR> --squash --delete-branch` 自动合并并删除远程分支，再执行 `git checkout main && git pull`，随后继续执行第 2 步认领下一个 Issue。
     - *注意*：严禁对自身创建的 PR 执行 `gh pr review --approve`（GitHub 禁止自我批准）；严禁在提交新 PR 的同一轮对话里顺手合并自己刚创建的 PR。
2. **认领单个最小编号 Issue**：
   - 执行 `gh issue list --state open --label "ready" --limit 20`（或按 `phase-*` 顺序），选取编号最小、未被 PR 占用的 Issue。
   - 在 Issue 下评论 `Claiming this issue in automated session.` 并切出新分支：`git checkout -b feat/issue-<number>-<short-slug>`。
3. **实现与自测**：
   - 严格限定在当前 Issue 的验收标准（Acceptance Criteria）内编写代码，禁止顺手重构无关模块。
   - 引擎代码（`src/engine/`）必须配备 Vitest 单元测试，覆盖加权分布、重尾极端值、时间跳跃、低蝴蝶效应收束等边界条件。
   - 数据填充类任务优先保持按年份分文件（`src/data/eras/{year}.json`），确保单文件可读且 diff 干净。
   - 若修改了前端 UI，必须对照 `docs/DESIGN.md` 并执行 `web-design-guidelines` 审查。
4. **验证门禁（全部通过方可提 PR）**：
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```
5. **提交 PR 并干净退出**：
   - 原子化 commit，推送分支。
   - 使用 `gh pr create` 创建 PR，正文必须包含 `Closes #<number>`、变更摘要、本地验证命令输出摘要，以及（如涉及 UI）`web-design-guidelines` 审查通过确认。
   - **每次会话严格只完成 1 个 Issue 后立即终止**，以保证上下文纯净并防止触及额度上限。

---

## 5. 初始拆解 Issue 建议清单（Phase 1 – Phase 10）
首次初始化会话请按以下中等粒度在 GitHub 上批量创建 Issue（带 `phase-1` ~ `phase-10` 与 `ready` 标签）：
1. **Issue #1 [Phase 1]**：初始化 Vite + React 18 + TypeScript + Tailwind + Framer Motion + Zustand + Vitest 工程脚手架，配置 lint/typecheck/test/build 脚本与 GitHub Actions CI，检查并安装全部声明的 Skills。
2. **Issue #2 [Phase 2]**：建立 L2 数据类型定义与核心基础配置表（`roles.json`、`talents.json`、`achievements.json`、4 赛区精选国籍表、初始 `teams.json` 与 `events.json` 种子数据）。
3. **Issue #3 [Phase 3]**：编写历史赛历切片数据（`src/data/eras/2014.json` ~ `2027.json`），覆盖三大邀请时代、Major/IEM 卡托/IEM 科隆与亚太 T2 赛程及真实决赛锚点。
4. **Issue #4 [Phase 4]**：实现 L3 核心模拟引擎（`ratingEngine.ts` 重尾波动与 T/CT+IGL 评分公式、`simulator.ts` 事件驱动时间跳跃与低蝴蝶效应收束、`matchEngine.ts` LOD-1/2/3 与 BO3/BO5 史实 BP 引擎）及完整 Vitest 单元测试。
5. **Issue #5 [Phase 5]**：实现 L4 叙事与梗引擎（`narrative.ts` 动态模板插值、三档防重复冷却锁、社区伪评论生成器、`hltvEngine.ts` 年度加权 Roll Top20）及单元测试，接入 Zustand 状态与 `localStorage` 本地名人堂/成就持久化。
6. **Issue #6 [Phase 6]**：实现全局极简顶栏（含 GitHub 仓库入口、世界线统计、名人堂/图鉴、静音开关）与 **开局创建视图 (`SetupView`)**（掌舵/天命双模式、T/CT 双选位 + IGL 勾选、4 赛区二级国籍、3 年代卡片、匿名上传勾选项与开局转盘滚动演出）。
7. **Issue #7 [Phase 7]**：实现 **生涯主界面 (`CareerView`)**（左侧固定 HLTV 档案与 1–10 原生 SVG 六维雷达图；右侧顶部横向年份回看导航 + `emil-design-eng` 驱动的电报/传真机倒序打印日志流、关键节点转盘演出与掌舵模式抉择弹窗）。
8. **Issue #8 [Phase 8]**：实现 **Major / 顶级大赛决赛实况 (`FinalMatchView`)**（顶部转播 HUD 横条 + BO3/BO5 空心平行四边形局分点亮、左栏 HLTV 地图 BP 与单图双色比分条、右栏关键局实况与战术抉择、底部两队 10 人完整数据表与单图切换）。
9. **Issue #9 [Phase 9]**：基于 `canvas-design` 实现 **无照片黑金 HLTV TOP20 海报 (`Top20PosterModal`)** 与 **退役/现役封神结算页 (`SummaryView`)**，集成 `qrcode` 可选网站二维码开关与 `html-to-image` 一键高清 PNG 导出。
10. **Issue #10 [Phase 10]**：实现 Cloudflare Pages Functions 无账号世界线统计后端（`functions/api/session/start.ts`、`functions/api/worldline.ts`：Turnstile 验证、一次性 HMAC nonce、`>= 20s` 时长校验、白名单成就计数、读写分离缓存与速率软限制），确定 `MAX_ACHIEVEMENTS_PER_RUN` 最终阈值，完成全链路端到端校验与部署文档。
