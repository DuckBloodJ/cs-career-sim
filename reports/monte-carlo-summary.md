# CS 职业生涯模拟器 Monte Carlo 数值校准报告

- **模拟样本**：N = 5000 局（seed = `20260501`，耗时 3894 ms，异常数 = 0）
- **采样分布**：掌舵 2500 局 / 转盘 2500 局；IGL 占比 18.50%；均匀覆盖 2014–2025 出道年份与 20 组攻防双位置。
- **总体门禁**：ALL PASS (13/13 通过)

## 1. 核心目标参考带对照表 (`docs/V2_SPEC.md` Phase A5)

| 校验项 | 实测值 | 目标参考带 | 状态 |
| :--- | :--- | :--- | :--- |
| 零异常抛错 | 0 | 0 | PASS |
| 全生涯 Rating 均值 | 1.025 | 1.010–1.050 | PASS |
| 赛事 Rating P95 | 1.240 | 1.200–1.260 | PASS |
| 明星位(非IGL) - 纯IGL 均分差 | 0.066 | 0.050–0.080 | PASS |
| 活跃 T1 赛季 TOP20 入选率 | 14.54% | 12.00%–18.00% | PASS |
| 活跃 T1 赛季 TOP1 入选率 | 0.92% | 0.50%–1.50% | PASS |
| Rating < 1.00 进 TOP20 概率 | 0.11% (10/9126, Top10=0) | < 0.50% | PASS |
| 生涯至少 1 座 Major 冠军占比 | 13.92% | 8.00%–18.00% | PASS |
| 非 2027 截断样本平均退役年龄 | 31.72 岁 (n=1239) | 29.00–33.00 岁 | PASS |
| 抽象结局合计占比 | 1.92% | 1.00%–3.00% | PASS |
| 普通事件最大/中位数比 & 零死事件 | max=2.03x, dead=0 | <= 3.00x & dead = 0 | PASS |
| 零死成就 (0% 达成) | 0 | 0 | PASS |
| 成就达成率区间 (常规 2-35% / 史诗 0.3-5%) | outStd=0, outEpic=0 | outStd=0, outEpic=0 | PASS |

## 2. Rating 分布与位置差异

| 维度 | 样本数 | Mean | P10 | P50 | P90 | P95 | P99 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 全生涯均分 (Career Avg) | 5000 | 1.025 | 0.940 | 1.030 | 1.100 | 1.120 | 1.150 |
| 全正赛单场 (All Events) | 156382 | 1.036 | 0.890 | 1.040 | 1.190 | 1.240 | 1.420 |
| T1 / Major 赛事 (T1 Events) | 117710 | 1.037 | 0.890 | 1.040 | 1.190 | 1.240 | 1.400 |
| 淘汰赛阶段 (Playoff Stages) | 44024 | 1.038 | 0.870 | 1.040 | 1.210 | 1.280 | 1.480 |

- **T 位置均分**：Entry 1.035 · Trader 1.043 · Lurker 1.043 · AWPer 1.046 · Support 1.011
- **CT 位置均分**：Anchor 1.025 · Rotator 1.049 · AWPer 1.054 · Support 1.015
- **IGL 差异**：纯 IGL 0.994 vs 非 IGL 1.055 vs 非 IGL 明星位(AWPer/Trader/Entry) 1.060（差值 0.066）

## 3. HLTV 年度 TOP20 评选统计

- 总赛季数：38532；活跃 T1 赛季（N_T1 >= 2）：28302（含至少 1 场 T1 赛季：34995）
- **TOP20 入选率**：活跃 T1 赛季 14.54%（4116 次）；**TOP10**：4.00%（1133 次）；**TOP1**：0.92%（260 次）
- **生涯覆盖**：至少进 1 次 TOP20 占 36.96%；至少夺 1 次 TOP1 占 3.94%
- **防躺冠审查**：Rating < 1.00 活跃 T1 赛季共 9126 个，进 TOP20 共 10 次（0.11%），进 TOP10 共 0 次

## 4. 赛事晋级、Major 夺冠与 LOD-3 决赛

- 预选赛总通过率：32.96%（49463/150059）— MAJOR 31.27% / T1 33.75% / T2 N/A (直邀)
- **Major 冠军生涯占比**：>=1 冠 13.92% | >=2 冠 4.28% | >=4 T1/Major 王朝 7.34%
- **LOD-3 决赛**：共触发 3427 场，覆盖 32.50% 生涯，决赛胜率 55.59%

## 5. 转会、退役年龄与年龄衰退曲线

- 平均生涯长度：7.71 赛季；平均效力战队数：3.52 支
- 全样本平均结束年龄：28.06 岁；**非 2027 截断样本平均退役年龄**：31.72 岁（n=1239）
- **抽象结局合计占比**：1.92%

| 退役原因 | 局数 | 占比 | 平均年龄 |
| :--- | ---: | ---: | ---: |
| graceful_retirement | 1040 | 20.80% | 32.27 |
| unemployed | 103 | 2.06% | 32.42 |
| timeline_cap_2027 | 3761 | 75.22% | 26.86 |
| abrupt_switch_game | 61 | 1.22% | 25.25 |
| abrupt_vac | 25 | 0.50% | 24.84 |
| abrupt_matchfix | 10 | 0.20% | 24.70 |

| 年龄段 | 赛季数 | 平均 Aim | 平均 P_base | 平均 Rating |
| :--- | ---: | ---: | ---: | ---: |
| 17-20 | 5206 | 67.15 | 63.22 | 0.999 |
| 21-24 | 12963 | 70.37 | 66.48 | 1.021 |
| 25-27 | 10608 | 73.41 | 69.63 | 1.039 |
| 28-30 | 7363 | 74.67 | 72.41 | 1.047 |
| 31-33 | 2375 | 69.73 | 71.58 | 1.044 |
| 34+ | 17 | 58.53 | 69.96 | 1.005 |

## 6. 随机事件触发频次分布

- 普通事件触发中位数：8749.5 次；最高/中位数比：2.03x；死事件数：0

| Event ID | 分类 | 权重 | 冷却 | 总触发 | 单局触发率 | 相对中位数 | 备注 |
| :--- | :--- | ---: | :--- | ---: | ---: | ---: | :--- |
| `meme_tactical_pause_reset` | esports_meme | 11 | COOLDOWN_YEARS | 17772 | 99.78% | 2.03x |  |
| `lore_deagle_whiff` | cs_lore | 12 | COOLDOWN_YEARS | 12944 | 99.74% | 1.48x |  |
| `lore_smoke_criminal` | cs_lore | 11 | COOLDOWN_YEARS | 12834 | 99.88% | 1.47x |  |
| `lore_no_defuse_kit` | cs_lore | 10 | COOLDOWN_YEARS | 12641 | 99.68% | 1.44x |  |
| `lore_team_flash_accident` | cs_lore | 10 | COOLDOWN_YEARS | 12639 | 99.52% | 1.44x |  |
| `net_postmatch_viral_quote` | internet | 9 | COOLDOWN_YEARS | 12508 | 99.40% | 1.43x |  |
| `meme_awkward_handshake` | esports_meme | 12 | REPEATABLE | 12090 | 46.48% | 1.38x |  |
| `lore_map_boost_discovery` | cs_lore | 9 | COOLDOWN_YEARS | 10091 | 99.66% | 1.15x |  |
| `net_viral_highlight_edit` | internet | 9 | COOLDOWN_YEARS | 10031 | 99.42% | 1.15x |  |
| `meme_bootcamp_haircut` | esports_meme | 8 | COOLDOWN_YEARS | 9967 | 99.46% | 1.14x |  |
| `lore_cologne_cathedral` | cs_lore | 11 | COOLDOWN_YEARS | 7532 | 66.78% | 0.86x |  |
| `regional_eu_structured_bootcamp` | regional | 14 | COOLDOWN_YEARS | 6046 | 46.36% | 0.69x |  |
| `turn_giant_poach` | career_turn | 11 | COOLDOWN_YEARS | 5677 | 70.82% | - |  |
| `meme_hltv_bench_rumor` | esports_meme | 10 | COOLDOWN_YEARS | 4828 | 64.70% | 0.55x |  |
| `turn_cs2_transition` | career_turn | 30 | ONCE_PER_CAREER | 4124 | 82.48% | - |  |
| `meme_empty_frag_discourse` | esports_meme | 12 | REPEATABLE | 3986 | 21.42% | 0.46x |  |
| `regional_apac_late_night_support` | regional | 14 | COOLDOWN_YEARS | 3804 | 20.08% | 0.43x |  |
| `regional_am_transatlantic_grind` | regional | 14 | COOLDOWN_YEARS | 2562 | 19.78% | 0.29x |  |
| `turn_star_to_igl` | career_turn | 6 | ONCE_PER_CAREER | 2308 | 46.16% | - |  |
| `turn_international_language_barrier` | career_turn | 15 | ONCE_PER_CAREER | 2239 | 44.78% | - |  |
| `lore_niko_cologne_obsession` | cs_lore | 10 | ONCE_PER_CAREER | 2096 | 41.92% | 0.24x |  |
| `lore_roster_power_struggle` | cs_lore | 9 | ONCE_PER_CAREER | 2087 | 41.74% | 0.24x |  |
| `lore_awp_drop_showboat` | cs_lore | 10 | COOLDOWN_YEARS | 2050 | 20.08% | 0.23x |  |
| `regional_cis_faceit_marathon` | regional | 14 | COOLDOWN_YEARS | 1778 | 13.66% | 0.20x |  |
| `turn_graceful_retirement` | career_turn | 25 | COOLDOWN_YEARS | 0 | 0.00% | - | dedicated_retirement_flow |

## 7. 全成就达成率审计

- 死成就（0%）：0；常规越界：0；史诗越界：0

| Achievement ID | 名称 | Scope | 分级 | 解锁局数 | 达成率 |
| :--- | :--- | :--- | :--- | ---: | ---: |
| `global_mercenary` | 五湖四海雇佣兵 | worldline | standard | 1319 | 26.38% |
| `life_game_hero` | 生涯之战 | local | standard | 1219 | 24.38% |
| `active_legend_2027` | 未完待续：现役封神 | worldline | standard | 1174 | 23.48% |
| `dark_horse_qualifier` | 预选赛黑马 | local | standard | 1143 | 22.86% |
| `graceful_exit` | 急流勇退 | local | standard | 937 | 18.74% |
| `one_club_man` | 一人一城 | worldline | standard | 556 | 11.12% |
| `cs2_era_survivor` | 双版本常青树 | worldline | standard | 446 | 8.92% |
| `language_barrier_cleared` | 留洋破壁 | local | standard | 421 | 8.42% |
| `grand_slam_dynasty` | 王朝时代 | worldline | standard | 367 | 7.34% |
| `bo5_budapest_champion` | BO5 铁血 Major 王 | worldline | standard | 328 | 6.56% |
| `stage_choker_050` | 大舞台犯罪现场 | local | standard | 270 | 5.40% |
| `igl_major_mastermind` | 冠军指挥官 | worldline | epic_hidden | 199 | 3.98% |
| `cs_pension_collector` | CS 养老金领取者 | local | epic_hidden | 198 | 3.96% |
| `hltv_top1_crowned` | 年度世界第一 | worldline | epic_hidden | 197 | 3.94% |
| `empty_frag_king` | 顶级空砍王 | local | epic_hidden | 171 | 3.42% |
| `major_mvp_award` | 殿堂级 MVP | local | epic_hidden | 102 | 2.04% |
| `retired_abstract_ending` | 抽象挂鼠结局 | local | epic_hidden | 96 | 1.92% |
| `bench_twistzz_no_mountain` | 守护玩机器膝盖 | worldline | epic_hidden | 73 | 1.46% |
| `cncs_major_champion` | CNCS 夺得 Major | worldline | epic_hidden | 47 | 0.94% |
| `apac_major_champion` | 亚太奇迹 | worldline | epic_hidden | 25 | 0.50% |
| `fix_niko_cologne_2026` | 修正科隆世界线 | worldline | epic_hidden | 17 | 0.34% |

