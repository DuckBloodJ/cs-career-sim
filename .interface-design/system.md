# CS Career Simulator — V2 Interface Design System (`system.md`)

> Cross-session source of truth for V2 UI, interactive components, and the local `/admin` console. Every decision below is locked to `docs/DESIGN.md` and `docs/V2_SPEC.md`. In any conflict with generic creative defaults, **this file and `docs/` win unconditionally**.

---

## 1. Domain, Intent & Feel

- **Human & Task**: A Counter-Strike esports player/fan piloting or rolling a 2014–2027 pro career (or curating historical era JSON in `/admin`). They scan dense tournament brackets, HLTV ratings, map vetoes, transfer offers, and community reactions in milliseconds.
- **Domain Vocabulary**: HLTV match page, broadcast HUD, BO3/BO5 map veto, Swiss `2-3` / GSL decider, teletype wire feed, tactical timeout, Major trophy black-gold archive.
- **Feel**: Cold, authoritative esports broadcast desk meets mechanical match-wire terminal. Dense like a live stats feed; razor-sharp edges; zero toy/SaaS fluff.

### Five Product Signatures
1. **Teletype / Fax Reverse-Chronological Wire (`CareerView`)**: Newest node prints from the top slot (`y: -28, scaleY: 0.92` → `0, 1`) while existing cards shift downward via `layout="position"`; secondary items indent `28px` (`ml-7`) behind a hairline vertical connector.
2. **Broadcast HUD Skewed Map-Point Indicators (`FinalMatchView`)**: Outlined `skewX(-20deg)` parallelograms beneath each team that fill solid upon map victory, paired with a 10-player tabular scoreboard.
3. **Mechanical Deceleration Fate Reel (`RouletteSetupView` & career roulette)**: Physical slot/wheel deceleration sequentially locking handle → country → roles → era/team → talents → 60-pt attributes, dwelling on the locked loadout until manual confirm.
4. **Vector Esports Identity Primitives**: `CountryFlag` (crisp 4:3 SVG flags, never emoji), `PlayerSilhouette` (minimalist upper-torso pro with headset outline SVG), and `TeamLogo` (vector emblem degrading cleanly to a team-tinted geometric monogram shield SVG).
5. **Photo-Free Black-Gold Editorial Poster (`Top20PosterModal`)**: `#0c0d0f` → `#1a1610` canvas, `rgba(201, 162, 75, 0.35)` rules, `#e5c97b` champagne rank typography, and 7 horizontal `PERSONAL STATS` bars bisected by an `AVERAGE` reference line.

### Rejected Defaults
- Generic SaaS rounded cards (`rounded-xl`, drop shadows, pill tags) → `0px–2px` borders-only terminal panels.
- Onboarding paragraphs & "Step 01–06" explanatory prose → 2–6 character labels + raw `tabular-nums` metrics.
- Instant state jump on random rolls or log append → tactile mechanical reel deceleration & top-down paper feed.

---

## 2. Non-Negotiable Redlines (V2 §0.3 & `DESIGN.md` §1)

1. **Zero Unicode Emoji**: Strictly `0` emoji characters across JSX, copy, flags, buttons, alerts, comments, and `/admin`. Icons must be `1.5px` geometric stroke SVGs or vector flags/shields.
2. **Sharp Geometry Only (`0px–2px`)**:
   - Allowed radii: `--radius-sharp: 0px` (`rounded-none`), `--radius-sm: 2px` (`rounded-[2px]`).
   - Forbidden: `rounded-md`, `rounded-lg`, `rounded-full` pill badges, `backdrop-filter` glassmorphism, neon glow shadows, purple/rainbow gradients.
3. **Concise Copy Redline**:
   - Strip all instructional paragraphs, verbose subtitles, and helper essays from `WelcomeView`, `SetupView`, `RouletteSetupView`, modals, and `/admin`.
   - Express state via short labels (2–6 CJK chars / 1–2 uppercase EN tokens) and numeric readouts (`重抽 (3/3)`, `1x`, `2x`, `暂停`).
4. **Tabular Numerics Everywhere**:
   - Every number (Rating, K-D, ADR, KAST, Swing, score, year, age, percentage, weight, reroll count) MUST carry `.font-num` (`font-variant-numeric: tabular-nums` + monospace stack).

---

## 3. Color & Surface Tokens (`src/index.css`)

Single cool-slate hue shifting only in lightness; **borders-only depth strategy** (no drop shadows on dark surfaces). ~60/30/10 neutral-to-accent ratio.

### Standard HLTV Dark Slate Surfaces & Borders
| Token | Value | Role |
| :--- | :--- | :--- |
| `--bg-base` | `#12161b` | Root canvas, fixed left `PlayerSidebar`, and inset text/search inputs |
| `--bg-panel` | `#191f26` | Primary cards, log entries, modal bodies, `/admin` table containers |
| `--bg-elevated` | `#202832` | Interactive buttons, table headers, segmented controls, hover/selected rows |
| `--border-subtle` | `#2a333f` | `1px solid` structural dividers, card outlines, table gridlines |
| `--border-strong` | `#3a4656` | `1px solid` active control edges, input focus/hover borders |

### Text Hierarchy
| Token | Value | Role |
| :--- | :--- | :--- |
| `--text-primary` | `#e6ebf1` | Hero figures, player IDs, headings, active controls |
| `--text-secondary` | `#9aa7b5` | Body copy, standard table cells, inactive tabs |
| `--text-muted` | `#677585` | `11px` uppercase column headers, timestamps, secondary connectors |

### Semantic Accents (Data Status & Primary Action Only)
| Token | Value | Role |
| :--- | :--- | :--- |
| `--accent-blue` | `#3b7db5` | Primary CTA, active year/tab underline, focus ring (`2px`), CT-side score |
| `--accent-gold` | `#c9a24b` | Major / LOD-3 border accent, Life Game, SSR rarity, T-side score |
| `--accent-green` | `#4a9d6b` | Rating `>= 1.05`, positive Round Swing, qualification / win |
| `--accent-red` | `#c45353` | Rating `< 0.90`, negative Round Swing, soft-foot choke, elimination / bench |

### Black-Gold Poster Exclusive Palette (`Top20PosterModal` Only)
- `--poster-bg-start`: `#0c0d0f` → `--poster-bg-end`: `#1a1610`
- `--poster-gold`: `#e5c97b` · `--poster-border`: `rgba(201, 162, 75, 0.35)`

---

## 4. Typography Scale (Locked 6 Tiers)

Hierarchy is driven by **weight + color token + tabular alignment** before size jumps. Do not introduce intermediate pixel sizes.

| Token | Size | Typical Weight / Tracking | Usage |
| :--- | :--- | :--- | :--- |
| `--text-xs` | `11px` | `500–600`, `tracking-wider` uppercase | Badges, table headers, `[贴吧热评]` / `[HLTV 网友]` prefixes, timestamps |
| `--text-sm` | `12px` | `400–500` | Buttons, dense scoreboard/admin cells, secondary indented timeline cards |
| `--text-base` | `13px` | `400`, `leading-[1.5]` | Default match report prose & form controls |
| `--text-md` | `15px` | `600` | Panel titles, tournament names, team headers |
| `--text-lg` | `20px` | `700`, tight tracking | Player ID, active season year, modal titles |
| `--text-display` | `28px+` | `700–800`, `.font-num` | Broadcast live score (`11 : 11`), TOP20 `#RANK`, hero career ratings |

---

## 5. Spatial Grid, Proportions & Component Patterns

- **Spacing Base Unit**: `4px` (`4 / 8 / 12 / 16 / 24 / 32px`). Dense workbench rhythm: `12px–16px` panel padding; `8px 12px` dense rows.
- **Global TopBar**: `44px` height (`h-11`), `--bg-panel` with `1px` `--border-subtle` bottom rule. Houses `全服世界线` modal trigger (never place a right-hand telemetry sidebar inside `SetupView`).
- **`WelcomeView`**: Centered broadcast launchpad with title block + 2 high-contrast mode entry cards (`掌舵模式 STEER` / `天命转盘模式 ROULETTE`). No prose walls.
- **`SetupView` & `RouletteSetupView`**:
  - Steer mode talent 10-pull: max **3 rerolls** (`重抽 (3/3)` → `(0/3)` disabled), clearing selected talents on every reroll.
  - Roulette mode: explicit 3-stage flow (`启动命运转盘` → sequential deceleration lock with `跳过动画` escape → dwell on summary until manual `进入职业赛场`).
- **`CareerView` Layout & Timeline Indentation**:
  - Left `PlayerSidebar`: `300px` fixed width on desktop (`--bg-base` + right `--border-subtle`), embedding `PlayerSilhouette`, `CountryFlag`, `TeamLogo`, KV metrics, and native SVG hex radar.
  - Primary Tournament Nodes (Major / T1 / T2 / Qualifier): full column width, `2px–3px` left semantic border (`--accent-gold` / `--accent-blue` / `--border-strong` / `--accent-red`), `12px 14px` padding.
  - Secondary Dynamic Nodes (gap events, community quotes, observer historical news): **indented `28px` from left (`ml-7`)**, `1px` `--border-subtle` vertical guide line, compact `12px` text and `8px 12px` padding.
  - Playback Controls: segmented `暂停` / `1x` (`1600ms`) / `2x` (`800ms`) + manual `下一节点`.
- **Local `/admin` Data Workbench (`import.meta.env.DEV` only)**:
  - Full-width dense console (`max-w-[1440px]`), 3 top tabs (`赛事与阵容库` / `烂梗与成就库` / `历史大事件库`), sticky filter bar (`32px` height inset search + year filter), split master-table (`tabular-nums`) + structured editor pane, explicit schema-check & write-back status banner.

---

## 6. Motion & Interactive States (`emil-design-eng`)

- **Curves**: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` for entrances/controls; `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` for layout shifts. Never `ease-in`; never `transition: all`.
- **Interactive States**: Every control defines `default`, `hover` (`--bg-elevated` / `--border-strong`), `active` (`scale(0.98)` over `100ms`), `focus-visible` (`2px solid var(--accent-blue)`), and `disabled` (`opacity-45 cursor-not-allowed`).
- **Teletype Feed Physics**: `AnimatePresence initial={false}` + sibling `layout="position"` + top card `initial={{ opacity: 0, y: -28, scaleY: 0.92 }}` → `animate={{ opacity: 1, y: 0, scaleY: 1 }}` (`220ms–280ms`, finishing cleanly inside the `800ms` `2x` step budget).
- **Reduced Motion**: Under `prefers-reduced-motion: reduce`, collapse translations/reel spins into instant opacity fades.
