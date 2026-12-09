# 数据结构、数值公式与接口契约（DATA_SCHEMA.md）

本文件定义 L2 静态配置表 Schema、L3 核心数学公式以及 L1 Cloudflare Pages Functions 接口契约。所有 TypeScript 类型应集中在 `src/types/` 下，作为前后端与测试的唯一类型来源。

---

## 1. L2 静态数据配置表 Schema

### 1.1 `src/data/eras/{year}.json`（2014–2027 按年份拆分）
```ts
export type InviteRule = 'OPEN' | 'PARTNER' | 'VRS';
export type GameVersion = 'CSGO' | 'CS2';
export type Period = 'early' | 'mid' | 'late';
export type TournamentTier = 'MAJOR' | 'T1' | 'T2';
export type RegionScope = 'GLOBAL' | 'EU' | 'CIS' | 'APAC' | 'AM';

export interface TournamentScheduleItem {
  id: string;                     // e.g. "budapest_major_2025"
  name: string;                   // e.g. "StarLadder 布达佩斯 Major"
  month: number;                  // 1 - 12
  period: Period;                 // "early" | "mid" | "late"（仅用于排序与时间跳跃锚点）
  tier: TournamentTier;
  lodLevel: 1 | 2 | 3;            // 1: T2一步出结果 | 2: 常规T1两段式 | 3: Major/卡托/科隆全阶段+决赛实况
  regionScope: RegionScope;
  crossRegionInvite: boolean;     // 允许外赛区强队受邀（如欧洲队打CAC、中国队打BLAST）
  hasQualifier: boolean;          // 未获直邀时是否允许 Roll 预选赛
  finalFormat: 'BO3' | 'BO5';     // 2025.11 布达佩斯 Major 起 Major 决赛为 BO5
  stages: string[];               // e.g. ["Stage1", "Stage2", "Quarterfinal", "Semifinal", "Final"]
  participants: string[];         // 史实参赛 teamId 列表
  realFinalists: [string, string];// 历史锚点，用于低蝴蝶效应收束
  realWinner: string;
}

export interface EraYearConfig {
  year: number;
  gameVersion: GameVersion;
  inviteRule: InviteRule;
  activeMapPool: string[];        // 当年 7 张服役地图
  eraEvents: string[];            // 当年强制检测的时代大事件 ID（如 "cs2_release_2023"）
  schedule: TournamentScheduleItem[];
}
```

### 1.2 `src/data/teams.json`（战队年度快照）
```ts
export interface TeamSnapshot {
  years: [number, number];        // 闭区间 [startYear, endYear]
  tier: 'S' | 'A' | 'B' | 'C';
  basePower: number;              // 0 - 100
  permaban: string;               // 史实永 Ban 图，直接接入决赛 BP
  strongMaps: string[];           // 强图列表
  coreRoster: string[];           // 用于战报与 10 人数据表的真实队友/对手名
  tags: string[];                 // 如 ["银河战舰", "速效救心丸"]
}

export interface TeamConfig {
  id: string;
  name: string;
  shortName: string;              // 3-4 位缩写，用于海报水印与紧凑比分条
  region: 'EU' | 'CIS' | 'APAC' | 'AM';
  countryCode: string;            // ISO 2 位代码，如 "CN", "EU"
  isInternational: boolean;       // 决定是否触发跨语种留洋语言关判定
  snapshots: TeamSnapshot[];
}
```

### 1.3 `src/data/roles.json`（T/CT 双位置与 IGL 权重）
```ts
export type TRole = 'Entry' | 'Trader' | 'Lurker' | 'AWPer' | 'Support';
export type CTRole = 'Anchor' | 'Rotator' | 'AWPer' | 'Support';

export interface AttrWeights {
  aim: number;
  sense: number;
  clutch: number;
  utility: number;
  comms: number;
  mentality: number;
}

export interface RoleConfig {
  id: TRole | CTRole;
  side: 'T' | 'CT';
  displayName: string;
  attrWeights: AttrWeights;       // 权重和为 1.0
  ratingBias: number;             // 个人 Rating 产出系数（AWPer ~1.08, Support ~0.91）
  teamImpactWeight: number;       // 对全队胜率的额外稳定度/上限修正
  cs2Penalty: number;             // CS2 换代时的适应阻力
  decayStartAge: number;          // 瞄准开始自然衰减的年龄阈值
}

export interface IGLModifierConfig {
  ratingDebuffRange: [number, number]; // [-0.15, -0.10]
  teamCeilingBonusFactor: number;      // 基于 (sense + comms + mentality) 转化的全队战力加成
  finalReadBonusProb: number;          // 决赛触发“战术读懂对手”的基础概率
  retirementGraceYears: number;        // 额外延长职业寿命的年数（如 +4）
}
```

### 1.4 `src/data/talents.json`（开局天赋与隐性标签阈值）
```ts
export interface TalentConfig {
  id: string;
  name: string;
  rarity: 'N' | 'R' | 'SR' | 'SSR';
  desc: string;
  exclusiveWith: string[];        // 互斥词条 ID
  hooks: Record<string, number>;  // 如 majorPlayoffMultiplier, softFootProbDelta, auraBonus
}
```

### 1.5 `src/data/events.json`（条件触发梗事件库，兼容未来 `sb6657` 导入）
```ts
export type EventCategory = 'cs_lore' | 'esports_meme' | 'regional' | 'internet' | 'career_turn';
export type CooldownPolicy = 'ONCE_PER_CAREER' | 'COOLDOWN_YEARS' | 'REPEATABLE';

export interface EventChoice {
  id: string;
  label: string;                  // 掌舵模式按钮文案
  autoWeight: number;             // 天命模式加权抽签基础权重
  effects: Record<string, number | boolean | string>;
  outcomeText: string;            // 支持 {id} {team} {opp} {map} {teammate} {rating} 插值
}

export interface GameEventConfig {
  id: string;
  category: EventCategory;
  source?: string;                // 预留字段，例如 "core" | "sb6657"
  cooldownPolicy: CooldownPolicy;
  cooldownYears?: number;
  trigger: {
    minYear?: number;
    maxYear?: number;
    minAge?: number;
    maxAge?: number;
    regions?: string[];
    countries?: string[];
    tRoles?: TRole[];
    ctRoles?: CTRole[];
    isIGL?: boolean;
    teamTiers?: Array<'S' | 'A' | 'B' | 'C'>;
    minRating?: number;
    maxRating?: number;
    baseWeight: number;           // 进入候选池的基础权重
  };
  textTemplate: string;
  choices?: EventChoice[];        // 无 choices 时为纯展示型趣闻/状态变更
  effects?: Record<string, number | boolean | string>;
  communityQuotes?: string[];     // 可选附加伪评论模板
}
```

### 1.6 `src/data/achievements.json`（本地 + 全服世界线成就）
```ts
export interface AchievementConfig {
  id: string;                     // 后端白名单以此 ID 为准
  name: string;
  desc: string;
  scope: 'local' | 'worldline';   // worldline 类型在用户勾选同意后匿名上报计数
  exclusiveGroup?: string;        // 同组互斥校验（如 "loyalty_group"）
}
// 注意：单局上传数量上限常量 MAX_ACHIEVEMENTS_PER_RUN 在 Phase 10 根据最终成就池规模统一锁定，不提前写死。
```

---

## 2. L3 核心数值与加权 Roll 引擎公式

### 2.1 攻防双位置综合个人战力（$P_{base}$）
后台六维取 `0–100`：
$$P_{base} = 0.5 \times \sum (\text{Attr}_i \cdot W^{(T)}_i) + 0.5 \times \sum (\text{Attr}_i \cdot W^{(CT)}_i)$$
$$R_{bias} = 0.5 \times \text{ratingBias}_T + 0.5 \times \text{ratingBias}_{CT} + (\text{isIGL} ? \text{iglDebuff} : 0)$$

### 2.2 重尾分布状态波动（保留软脚与 Life Game）
每场赛事/单张地图计算表现时，先抽样状态乘数 $M_{form}$：
- **基础分布（约 92%~95% 概率）**：均值为 `1.0`，标准差为 `0.09` 的截断正态分布（区间 `[0.82, 1.18]`）。
- **重尾极端分支（约 5%~8% 概率）**：
  - **Life Game 爆种权重**：受 `clutch` 与天赋加成正向微调，乘数落入 `[1.25, 1.48]`（即使 70 分辅助也可单图轰出 `1.50+` Rating）。
  - **软脚犯罪权重**：由 `mentality` 负向调节（心态越高权重越低，但**下限永不低于 `2%`**，确保顶星也有垫底名场面），乘数落入 `[0.55, 0.78]`。

单图/单场玩家 Rating 估算：
$$\text{Rating} = \text{clamp}\left(0.65 + \frac{P_{base}}{100} \times 0.62 \times R_{bias} \times M_{form} \times M_{meta}, \; 0.42, \; 1.85\right)$$

### 2.3 团队综合战力与加权胜率
$$T_{power} = \text{TeamBasePower} \times 0.60 + P_{base} \times M_{form} \times 0.30 + \text{IGL\_Comms\_Bonus} \times 0.10$$
- 两队对阵单图胜率通过 Logistic 函数映射：$P(\text{win}) = \frac{1}{1 + e^{-(T_A - T_B)/12}}$，并强制截断在 `[0.06, 0.94]`，永远保留黑马爆冷空间。
- 任何多分支结果（如转会报价队伍、预选赛出线、退役留队倾向、HLTV 排名区间）均先根据 $T_{power}$、年龄、颜值流量（Aura）和近期 Rating 生成权重数组，再通过统一工具 `weightedPick(items, rng)` 抽取。

### 2.4 HLTV 年度 TOP 20 加权 Roll
每年 1 月结算上年度 `AnnualScore`：
$$\text{AnnualScore} = \text{AvgRating}_{T1} \times 40 + \text{BigEventWeight} \times 35 + \text{MajorBonus} \times 15 + \text{MVP\_EVP\_Bonus} \times 10$$
将 `AnnualScore` 映射为围绕预期排名的加权正态窗口（允许 ±3 名小幅浮动），加权 Roll 出最终 `#1 ~ #20` 或 `未入选`，并基于本年累计比赛统计填充海报所需的 7 项 `PERSONAL STATS` 与 `NOTABLE STATS`。

---

## 3. L1 匿名全服世界线统计接口契约（Cloudflare Pages Functions）

### 3.1 `POST /api/session/start`（开局静默签发一次性令牌）
- **请求**：`{ turnstileToken?: string }`
- **响应**：`200 OK` `{ token: "<base64url(payload)>.<hmac_sha256>" }`
- **说明**：`payload` 包含 `{ nonce: string, startTime: number }`，仅服务端持有 `HMAC_SECRET` 环境变量。

### 3.2 `GET /api/worldline`（拉取全服世界线统计）
- **缓存头**：`Cache-Control: public, max-age=60, s-maxage=60`（边缘缓存 60 秒，狂刷页面零负担）。
- **响应**：
```json
{
  "totalCareers": 184920,
  "achievements": {
    "fix_niko_cologne_2026": 14289,
    "bench_twistzz_no_mountain": 6412,
    "cncs_major_champion": 3108
  }
}
```

### 3.3 `POST /api/worldline`（生涯结束匿名上报）
- **请求**：
```json
{
  "sessionToken": "<token_from_start>",
  "turnstileToken": "<cf_turnstile_token>",
  "achievementIds": ["fix_niko_cologne_2026", "cncs_major_champion"]
}
```
- **服务端强制校验顺序**：
  1. 校验 Cloudflare Turnstile Token（生产环境必填，本地 dev 可通过环境变量开关放行）。
  2. 校验 `sessionToken` HMAC 签名合法性。
  3. 校验 `Date.now() - startTime >= 20_000`（单局最短 20 秒）。
  4. 查询 KV `nonce:<nonce>` 是否已存在；若存在直接返回 `409 Conflict`（防重放）；否则写入 KV 并设 TTL（24h）。
  5. 检查单 IP 小时计数 `rate:<ip_hash>:<hour>`，上限 **45 次/小时**（超出返回 `429 Too Many Requests`）。
  6. 过滤 `achievementIds`：去重 → 仅保留白名单内的 `worldline` 成就 ID → 校验互斥组 → 校验数量 $\le$ `MAX_ACHIEVEMENTS_PER_RUN`。
  7. 对 `totalCareers` 及每个合法成就 ID 在 KV 中原子 `+1`，返回最新统计快照。
