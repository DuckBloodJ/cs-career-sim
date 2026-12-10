# CS 职业生涯模拟器 Monte Carlo 数值校准报告

- **模拟样本**：N = 5000 局（seed = `20260501`，耗时 4077 ms，异常数 = 0）
- **采样分布**：掌舵 2504 局 / 转盘 2496 局；IGL 占比 18.50%；均匀覆盖 2014–2025 出道年份与 20 组攻防双位置。
- **总体门禁**：ALL PASS (13/13 通过)

## 1. 核心目标参考带对照表 (`docs/V2_SPEC.md` Phase A5)

| 校验项 | 实测值 | 目标参考带 | 状态 |
| :--- | :--- | :--- | :--- |
| 零异常抛错 | 0 | 0 | PASS |
| 全生涯 Rating 均值 | 1.027 | 1.010–1.050 | PASS |
| 赛事 Rating P95 | 1.240 | 1.200–1.260 | PASS |
| 明星位(非IGL) - 纯IGL 均分差 | 0.065 | 0.050–0.080 | PASS |
| 活跃 T1 赛季 TOP20 入选率 | 15.16% | 12.00%–18.00% | PASS |
| 活跃 T1 赛季 TOP1 入选率 | 0.97% | 0.50%–1.50% | PASS |
| Rating < 1.00 进 TOP20 概率 | 0.03% (3/9267, Top10=0) | < 0.50% | PASS |
| 生涯至少 1 座 Major 冠军占比 | 15.88% | 8.00%–18.00% | PASS |
| 非 2027 截断样本平均退役年龄 | 31.85 岁 (n=1210) | 29.00–33.00 岁 | PASS |
| 抽象结局合计占比 | 1.88% | 1.00%–3.00% | PASS |
| 普通事件最大/中位数比 & 零死事件 | max=1.98x, dead=0 | <= 3.00x & dead = 0 | PASS |
| 零死成就 (0% 达成) | 0 | 0 | PASS |
| 成就达成率区间 (常规 2-35% / 史诗 0.3-5%) | outStd=0, outEpic=0 | outStd=0, outEpic=0 | PASS |

## 2. Rating 分布与位置差异

| 维度 | 样本数 | Mean | P10 | P50 | P90 | P95 | P99 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 全生涯均分 (Career Avg) | 5000 | 1.027 | 0.950 | 1.030 | 1.100 | 1.120 | 1.150 |
| 全正赛单场 (All Events) | 162992 | 1.038 | 0.890 | 1.040 | 1.190 | 1.240 | 1.420 |
| T1 / Major 赛事 (T1 Events) | 124215 | 1.038 | 0.890 | 1.040 | 1.190 | 1.240 | 1.390 |
| 淘汰赛阶段 (Playoff Stages) | 50541 | 1.036 | 0.870 | 1.030 | 1.210 | 1.280 | 1.490 |

- **T 位置均分**：Entry 1.035 · Trader 1.046 · Lurker 1.045 · AWPer 1.046 · Support 1.015
- **CT 位置均分**：Anchor 1.028 · Rotator 1.049 · AWPer 1.057 · Support 1.016
- **IGL 差异**：纯 IGL 0.992 vs 非 IGL 1.052 vs 非 IGL 明星位(AWPer/Trader/Entry) 1.057（差值 0.065）

## 3. HLTV 年度 TOP20 评选统计

- 总赛季数：38681；活跃 T1 赛季（N_T1 >= 2）：29460（含至少 1 场 T1 赛季：35514）
- **TOP20 入选率**：活跃 T1 赛季 15.16%（4467 次）；**TOP10**：4.09%（1206 次）；**TOP1**：0.97%（286 次）
- **生涯覆盖**：至少进 1 次 TOP20 占 39.00%；至少夺 1 次 TOP1 占 4.36%
- **防躺冠审查**：Rating < 1.00 活跃 T1 赛季共 9267 个，进 TOP20 共 3 次（0.03%），进 TOP10 共 0 次

## 4. 赛事晋级、Major 夺冠与 LOD-3 决赛

- 预选赛总通过率：34.26%（49529/144580）— MAJOR 32.44% / T1 35.10% / T2 N/A (直邀)
- **Major 冠军生涯占比**：>=1 冠 15.88% | >=2 冠 4.04% | >=4 T1/Major 王朝 8.36%
- **LOD-3 决赛**：共触发 3747 场，覆盖 36.62% 生涯，决赛胜率 52.92%

## 5. 转会、退役年龄与年龄衰退曲线

- 平均生涯长度：7.74 赛季；平均效力战队数：3.64 支
- 全样本平均结束年龄：28.09 岁；**非 2027 截断样本平均退役年龄**：31.85 岁（n=1210）
- **抽象结局合计占比**：1.88%

| 退役原因 | 局数 | 占比 | 平均年龄 |
| :--- | ---: | ---: | ---: |
| graceful_retirement | 1019 | 20.38% | 32.36 |
| unemployed | 97 | 1.94% | 32.29 |
| timeline_cap_2027 | 3790 | 75.80% | 26.89 |
| abrupt_switch_game | 49 | 0.98% | 25.63 |
| abrupt_vac | 35 | 0.70% | 25.37 |
| abrupt_matchfix | 10 | 0.20% | 28.10 |

| 年龄段 | 赛季数 | 平均 Aim | 平均 P_base | 平均 Rating |
| :--- | ---: | ---: | ---: | ---: |
| 17-20 | 5207 | 67.10 | 63.27 | 1.003 |
| 21-24 | 12964 | 70.37 | 66.53 | 1.024 |
| 25-27 | 10637 | 73.42 | 69.68 | 1.042 |
| 28-30 | 7456 | 74.66 | 72.48 | 1.051 |
| 31-33 | 2402 | 69.67 | 71.68 | 1.045 |
| 34+ | 15 | 63.63 | 72.18 | 1.030 |

## 6. 随机事件触发频次分布

- 普通事件触发中位数：9024.5 次；最高/中位数比：1.98x；死事件数：0

| Event ID | 分类 | 权重 | 冷却 | 总触发 | 单局触发率 | 相对中位数 | 备注 |
| :--- | :--- | ---: | :--- | ---: | ---: | ---: | :--- |
| `meme_tactical_pause_reset` | esports_meme | 11 | COOLDOWN_YEARS | 17880 | 99.72% | 1.98x |  |
| `lore_deagle_whiff` | cs_lore | 12 | COOLDOWN_YEARS | 13029 | 99.76% | 1.44x |  |
| `lore_smoke_criminal` | cs_lore | 11 | COOLDOWN_YEARS | 12798 | 99.72% | 1.42x |  |
| `lore_no_defuse_kit` | cs_lore | 10 | COOLDOWN_YEARS | 12720 | 99.56% | 1.41x |  |
| `lore_team_flash_accident` | cs_lore | 10 | COOLDOWN_YEARS | 12690 | 99.38% | 1.41x |  |
| `net_postmatch_viral_quote` | internet | 9 | COOLDOWN_YEARS | 12536 | 99.28% | 1.39x |  |
| `meme_awkward_handshake` | esports_meme | 12 | REPEATABLE | 10740 | 44.62% | 1.19x |  |
| `lore_map_boost_discovery` | cs_lore | 9 | COOLDOWN_YEARS | 10151 | 99.54% | 1.12x |  |
| `net_viral_highlight_edit` | internet | 9 | COOLDOWN_YEARS | 10127 | 99.46% | 1.12x |  |
| `meme_bootcamp_haircut` | esports_meme | 8 | COOLDOWN_YEARS | 10014 | 99.24% | 1.11x |  |
| `lore_cologne_cathedral` | cs_lore | 11 | COOLDOWN_YEARS | 8035 | 70.22% | 0.89x |  |
| `regional_eu_structured_bootcamp` | regional | 14 | COOLDOWN_YEARS | 6098 | 46.38% | 0.68x |  |
| `turn_giant_poach` | career_turn | 11 | COOLDOWN_YEARS | 5658 | 71.06% | - |  |
| `meme_hltv_bench_rumor` | esports_meme | 10 | COOLDOWN_YEARS | 4745 | 64.14% | 0.53x |  |
| `meme_empty_frag_discourse` | esports_meme | 12 | REPEATABLE | 4190 | 21.48% | 0.46x |  |
| `turn_cs2_transition` | career_turn | 30 | ONCE_PER_CAREER | 4127 | 82.54% | - |  |
| `regional_apac_late_night_support` | regional | 14 | COOLDOWN_YEARS | 3819 | 20.06% | 0.42x |  |
| `regional_am_transatlantic_grind` | regional | 14 | COOLDOWN_YEARS | 2584 | 19.74% | 0.29x |  |
| `turn_international_language_barrier` | career_turn | 15 | ONCE_PER_CAREER | 2453 | 49.06% | - |  |
| `lore_niko_cologne_obsession` | cs_lore | 10 | ONCE_PER_CAREER | 2333 | 46.66% | 0.26x |  |
| `turn_star_to_igl` | career_turn | 6 | ONCE_PER_CAREER | 2296 | 45.92% | - |  |
| `lore_roster_power_struggle` | cs_lore | 9 | ONCE_PER_CAREER | 2261 | 45.22% | 0.25x |  |
| `lore_awp_drop_showboat` | cs_lore | 10 | COOLDOWN_YEARS | 1954 | 19.04% | 0.22x |  |
| `regional_cis_faceit_marathon` | regional | 14 | COOLDOWN_YEARS | 1819 | 13.66% | 0.20x |  |
| `turn_graceful_retirement` | career_turn | 25 | COOLDOWN_YEARS | 0 | 0.00% | - | dedicated_retirement_flow |

## 7. 全成就达成率审计

- 死成就（0%）：0；常规越界：0；史诗越界：0

| Achievement ID | 名称 | Scope | 分级 | 解锁局数 | 达成率 |
| :--- | :--- | :--- | :--- | ---: | ---: |
| `global_mercenary` | 五湖四海雇佣兵 | worldline | standard | 1411 | 28.22% |
| `active_legend_2027` | 未完待续：现役封神 | worldline | standard | 1328 | 26.56% |
| `life_game_hero` | 生涯之战 | local | standard | 1310 | 26.20% |
| `dark_horse_qualifier` | 预选赛黑马 | local | standard | 1274 | 25.48% |
| `graceful_exit` | 急流勇退 | local | standard | 917 | 18.34% |
| `language_barrier_cleared` | 留洋破壁 | local | standard | 515 | 10.30% |
| `cs2_era_survivor` | 双版本常青树 | worldline | standard | 490 | 9.80% |
| `one_club_man` | 一人一城 | worldline | standard | 463 | 9.26% |
| `grand_slam_dynasty` | 王朝时代 | worldline | standard | 418 | 8.36% |
| `bo5_budapest_champion` | BO5 铁血 Major 王 | worldline | standard | 361 | 7.22% |
| `stage_choker_050` | 大舞台犯罪现场 | local | standard | 319 | 6.38% |
| `igl_major_mastermind` | 冠军指挥官 | worldline | epic_hidden | 234 | 4.68% |
| `hltv_top1_crowned` | 年度世界第一 | worldline | epic_hidden | 218 | 4.36% |
| `empty_frag_king` | 顶级空砍王 | local | epic_hidden | 214 | 4.28% |
| `cs_pension_collector` | CS 养老金领取者 | local | epic_hidden | 198 | 3.96% |
| `major_mvp_award` | 殿堂级 MVP | local | epic_hidden | 107 | 2.14% |
| `retired_abstract_ending` | 抽象挂鼠结局 | local | epic_hidden | 94 | 1.88% |
| `bench_twistzz_no_mountain` | 守护玩机器膝盖 | worldline | epic_hidden | 58 | 1.16% |
| `cncs_major_champion` | CNCS 夺得 Major | worldline | epic_hidden | 53 | 1.06% |
| `apac_major_champion` | 亚太奇迹 | worldline | epic_hidden | 23 | 0.46% |
| `fix_niko_cologne_2026` | 修正科隆世界线 | worldline | epic_hidden | 20 | 0.40% |

