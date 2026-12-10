# CS 职业生涯模拟器 Monte Carlo 数值校准报告

- **模拟样本**：N = 5000 局（seed = `20260501`，耗时 4099 ms，异常数 = 0）
- **采样分布**：掌舵 2504 局 / 转盘 2496 局；IGL 占比 18.50%；均匀覆盖 2014–2025 出道年份与 20 组攻防双位置。
- **总体门禁**：ALL PASS (13/13 通过)

## 1. 核心目标参考带对照表 (`docs/V2_SPEC.md` Phase A5)

| 校验项 | 实测值 | 目标参考带 | 状态 |
| :--- | :--- | :--- | :--- |
| 零异常抛错 | 0 | 0 | PASS |
| 全生涯 Rating 均值 | 1.027 | 1.010–1.050 | PASS |
| 赛事 Rating P95 | 1.240 | 1.200–1.260 | PASS |
| 明星位(非IGL) - 纯IGL 均分差 | 0.063 | 0.050–0.080 | PASS |
| 活跃 T1 赛季 TOP20 入选率 | 14.66% | 12.00%–18.00% | PASS |
| 活跃 T1 赛季 TOP1 入选率 | 0.96% | 0.50%–1.50% | PASS |
| Rating < 1.00 进 TOP20 概率 | 0.04% (4/9236, Top10=0) | < 0.50% | PASS |
| 生涯至少 1 座 Major 冠军占比 | 16.74% | 8.00%–18.00% | PASS |
| 非 2027 截断样本平均退役年龄 | 31.83 岁 (n=1211) | 29.00–33.00 岁 | PASS |
| 抽象结局合计占比 | 1.76% | 1.00%–3.00% | PASS |
| 普通事件最大/中位数比 & 零死事件 | max=2.54x, dead=0 | <= 3.00x & dead = 0 | PASS |
| 零死成就 (0% 达成) | 0 | 0 | PASS |
| 成就达成率区间 (常规 2-35% / 史诗 0.3-5%) | outStd=0, outEpic=0 | outStd=0, outEpic=0 | PASS |

## 2. Rating 分布与位置差异

| 维度 | 样本数 | Mean | P10 | P50 | P90 | P95 | P99 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 全生涯均分 (Career Avg) | 5000 | 1.027 | 0.950 | 1.030 | 1.100 | 1.120 | 1.150 |
| 全正赛单场 (All Events) | 162815 | 1.037 | 0.890 | 1.040 | 1.190 | 1.240 | 1.420 |
| T1 / Major 赛事 (T1 Events) | 124040 | 1.037 | 0.890 | 1.040 | 1.180 | 1.240 | 1.390 |
| 淘汰赛阶段 (Playoff Stages) | 50695 | 1.035 | 0.870 | 1.030 | 1.210 | 1.280 | 1.500 |

- **T 位置均分**：Entry 1.033 · Trader 1.044 · Lurker 1.045 · AWPer 1.046 · Support 1.016
- **CT 位置均分**：Anchor 1.027 · Rotator 1.047 · AWPer 1.055 · Support 1.017
- **IGL 差异**：纯 IGL 0.992 vs 非 IGL 1.051 vs 非 IGL 明星位(AWPer/Trader/Entry) 1.055（差值 0.063）

## 3. HLTV 年度 TOP20 评选统计

- 总赛季数：38667；活跃 T1 赛季（N_T1 >= 2）：29362（含至少 1 场 T1 赛季：35522）
- **TOP20 入选率**：活跃 T1 赛季 14.66%（4305 次）；**TOP10**：4.05%（1189 次）；**TOP1**：0.96%（281 次）
- **生涯覆盖**：至少进 1 次 TOP20 占 38.34%；至少夺 1 次 TOP1 占 4.26%
- **防躺冠审查**：Rating < 1.00 活跃 T1 赛季共 9236 个，进 TOP20 共 4 次（0.04%），进 TOP10 共 0 次

## 4. 赛事晋级、Major 夺冠与 LOD-3 决赛

- 预选赛总通过率：34.18%（49409/144536）— MAJOR 32.30% / T1 35.06% / T2 N/A (直邀)
- **Major 冠军生涯占比**：>=1 冠 16.74% | >=2 冠 4.42% | >=4 T1/Major 王朝 8.84%
- **LOD-3 决赛**：共触发 3835 场，覆盖 36.62% 生涯，决赛胜率 53.90%

## 5. 转会、退役年龄与年龄衰退曲线

- 平均生涯长度：7.73 赛季；平均效力战队数：3.65 支
- 全样本平均结束年龄：28.08 岁；**非 2027 截断样本平均退役年龄**：31.83 岁（n=1211）
- **抽象结局合计占比**：1.76%

| 退役原因 | 局数 | 占比 | 平均年龄 |
| :--- | ---: | ---: | ---: |
| graceful_retirement | 1013 | 20.26% | 32.35 |
| unemployed | 110 | 2.20% | 32.20 |
| timeline_cap_2027 | 3789 | 75.78% | 26.89 |
| abrupt_switch_game | 47 | 0.94% | 25.09 |
| abrupt_vac | 30 | 0.60% | 25.57 |
| abrupt_matchfix | 11 | 0.22% | 25.73 |

| 年龄段 | 赛季数 | 平均 Aim | 平均 P_base | 平均 Rating |
| :--- | ---: | ---: | ---: | ---: |
| 17-20 | 5207 | 67.17 | 63.35 | 1.003 |
| 21-24 | 12964 | 70.44 | 66.72 | 1.025 |
| 25-27 | 10636 | 73.42 | 69.91 | 1.043 |
| 28-30 | 7460 | 73.54 | 71.98 | 1.047 |
| 31-33 | 2385 | 65.72 | 69.11 | 1.030 |
| 34+ | 15 | 51.73 | 63.51 | 0.926 |

## 6. 随机事件触发频次分布

- 普通事件触发中位数：7111 次；最高/中位数比：2.54x；死事件数：0

| Event ID | 分类 | 权重 | 冷却 | 总触发 | 单局触发率 | 单局峰值 | 相对中位数 | 备注 |
| :--- | :--- | ---: | :--- | ---: | ---: | ---: | ---: | :--- |
| `meme_tactical_pause_reset` | esports_meme | 11 | COOLDOWN_YEARS | 18055 | 99.78% | 7 | 2.54x |  |
| `lore_deagle_whiff` | cs_lore | 12 | COOLDOWN_YEARS | 13080 | 99.78% | 5 | 1.84x |  |
| `lore_smoke_criminal` | cs_lore | 11 | COOLDOWN_YEARS | 12889 | 99.74% | 5 | 1.81x |  |
| `lore_no_defuse_kit` | cs_lore | 10 | COOLDOWN_YEARS | 12826 | 99.72% | 5 | 1.80x |  |
| `lore_team_flash_accident` | cs_lore | 10 | COOLDOWN_YEARS | 12808 | 99.64% | 5 | 1.80x |  |
| `net_postmatch_viral_quote` | internet | 9 | COOLDOWN_YEARS | 12696 | 99.42% | 5 | 1.79x |  |
| `lore_map_boost_discovery` | cs_lore | 9 | COOLDOWN_YEARS | 10241 | 99.62% | 4 | 1.44x |  |
| `net_viral_highlight_edit` | internet | 9 | COOLDOWN_YEARS | 10191 | 99.62% | 4 | 1.43x |  |
| `meme_bootcamp_haircut` | esports_meme | 8 | COOLDOWN_YEARS | 10130 | 99.44% | 4 | 1.42x |  |
| `lore_cologne_cathedral` | cs_lore | 11 | COOLDOWN_YEARS | 8112 | 70.50% | 7 | 1.14x |  |
| `regional_eu_structured_bootcamp` | regional | 14 | COOLDOWN_YEARS | 6110 | 46.40% | 5 | 0.86x |  |
| `turn_giant_poach` | career_turn | 11 | COOLDOWN_YEARS | 5665 | 71.36% | 4 | - |  |
| `meme_hltv_bench_rumor` | esports_meme | 10 | COOLDOWN_YEARS | 4859 | 65.46% | 5 | 0.68x |  |
| `turn_cs2_transition` | career_turn | 30 | ONCE_PER_CAREER | 4139 | 82.78% | 1 | - |  |
| `regional_apac_late_night_support` | regional | 14 | COOLDOWN_YEARS | 3833 | 20.06% | 7 | 0.54x |  |
| `meme_awkward_handshake` | esports_meme | 12 | COOLDOWN_YEARS | 3638 | 45.66% | 6 | 0.51x |  |
| `regional_am_transatlantic_grind` | regional | 14 | COOLDOWN_YEARS | 2601 | 19.76% | 5 | 0.37x |  |
| `turn_international_language_barrier` | career_turn | 15 | ONCE_PER_CAREER | 2470 | 49.40% | 1 | - |  |
| `lore_niko_cologne_obsession` | cs_lore | 10 | ONCE_PER_CAREER | 2349 | 46.98% | 1 | 0.33x |  |
| `turn_star_to_igl` | career_turn | 6 | ONCE_PER_CAREER | 2318 | 46.36% | 1 | - |  |
| `lore_roster_power_struggle` | cs_lore | 9 | ONCE_PER_CAREER | 2269 | 45.38% | 1 | 0.32x |  |
| `lore_awp_drop_showboat` | cs_lore | 10 | COOLDOWN_YEARS | 1955 | 19.10% | 4 | 0.27x |  |
| `regional_cis_faceit_marathon` | regional | 14 | COOLDOWN_YEARS | 1826 | 13.66% | 5 | 0.26x |  |
| `meme_empty_frag_discourse` | esports_meme | 12 | COOLDOWN_YEARS | 1450 | 20.98% | 5 | 0.20x |  |
| `turn_graceful_retirement` | career_turn | 25 | COOLDOWN_YEARS | 0 | 0.00% | 0 | - | dedicated_retirement_flow |

## 7. 全成就达成率审计

- 死成就（0%）：0；常规越界：0；史诗越界：0

| Achievement ID | 名称 | Scope | 分级 | 解锁局数 | 达成率 |
| :--- | :--- | :--- | :--- | ---: | ---: |
| `global_mercenary` | 五湖四海雇佣兵 | worldline | standard | 1453 | 29.06% |
| `active_legend_2027` | 未完待续：现役封神 | worldline | standard | 1346 | 26.92% |
| `dark_horse_qualifier` | 预选赛黑马 | local | standard | 1290 | 25.80% |
| `life_game_hero` | 生涯之战 | local | standard | 1269 | 25.38% |
| `graceful_exit` | 急流勇退 | local | standard | 929 | 18.58% |
| `language_barrier_cleared` | 留洋破壁 | local | standard | 521 | 10.42% |
| `cs2_era_survivor` | 双版本常青树 | worldline | standard | 458 | 9.16% |
| `one_club_man` | 一人一城 | worldline | standard | 458 | 9.16% |
| `grand_slam_dynasty` | 王朝时代 | worldline | standard | 442 | 8.84% |
| `bo5_budapest_champion` | BO5 铁血 Major 王 | worldline | standard | 397 | 7.94% |
| `stage_choker_050` | 大舞台犯罪现场 | local | standard | 323 | 6.46% |
| `igl_major_mastermind` | 冠军指挥官 | worldline | epic_hidden | 233 | 4.66% |
| `empty_frag_king` | 顶级空砍王 | local | epic_hidden | 226 | 4.52% |
| `hltv_top1_crowned` | 年度世界第一 | worldline | epic_hidden | 213 | 4.26% |
| `cs_pension_collector` | CS 养老金领取者 | local | epic_hidden | 172 | 3.44% |
| `major_mvp_award` | 殿堂级 MVP | local | epic_hidden | 111 | 2.22% |
| `retired_abstract_ending` | 抽象挂鼠结局 | local | epic_hidden | 88 | 1.76% |
| `bench_twistzz_no_mountain` | 守护玩机器膝盖 | worldline | epic_hidden | 71 | 1.42% |
| `cncs_major_champion` | CNCS 夺得 Major | worldline | epic_hidden | 62 | 1.24% |
| `apac_major_champion` | 亚太奇迹 | worldline | epic_hidden | 26 | 0.52% |
| `fix_niko_cologne_2026` | 修正科隆世界线 | worldline | epic_hidden | 17 | 0.34% |

