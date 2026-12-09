# 部署与安全运维指南（DEPLOYMENT.md）

本项目采用 **Cloudflare Pages（静态构建） + Cloudflare Pages Functions（`/api/*`） + Cloudflare KV（世界线计数与防重放） + Cloudflare Turnstile** 的零服务器成本架构。即使后端接口离线、未绑定 KV 或触达免费额度上限，前端仍保持 **100% 离线流畅可玩** 并静默降级显示“全服统计暂离线”。

---

## 1. 架构与接口清单

| 路径 | 方法 | 职责 | 缓存策略 |
| :--- | :--- | :--- | :--- |
| `/api/session/start` | `POST` | 签发一次性 HMAC-SHA256 令牌（`<base64url(payload)>.<hmac_sha256>`，含 `nonce` 与 `startTime`） | `Cache-Control: no-store` |
| `/api/worldline` | `GET` | 读取全服总推演生涯数（`totalCareers`）与全部白名单世界线成就计数 | `Cache-Control: public, max-age=60, s-maxage=60` |
| `/api/worldline` | `POST` | 严格按 7 步安全链路校验并原子 `+1` 更新计数，返回最新统计快照 | `Cache-Control: no-store` |

---

## 2. `MAX_ACHIEVEMENTS_PER_RUN` 阈值定稿说明

常量 `MAX_ACHIEVEMENTS_PER_RUN` 定义于 `src/data/worldlineAchievements.ts`，前后端共享同一份 `src/data/achievements.json` 数据源。

当前定稿成就池盘点结果：
- 全部 `scope === "worldline"` 成就总数：**12 项**
  - 无互斥组的独立世界线成就（**10 项**）：
    1. `fix_niko_cologne_2026`
    2. `bench_twistzz_no_mountain`
    3. `cncs_major_champion`
    4. `apac_major_champion`
    5. `grand_slam_dynasty`
    6. `hltv_top1_crowned`
    7. `igl_major_mastermind`
    8. `bo5_budapest_champion`
    9. `cs2_era_survivor`
    10. `active_legend_2027`
  - 含 `exclusiveGroup` 的互斥组（**1 组 / 2 项**）：
    - `loyalty_group`：`one_club_man`（一人一城）与 `global_mercenary`（五湖四海雇佣兵），单局至多触发 1 项。
- **单局理论最大合法同时解锁数**：`10 + 1 = 11`（例如：中国籍 IGL 选手 2022 年前在亚太队出道夺 Major 与 CSGO Top 20，后辗转 Liquid 宫走 Twistzz 及多支跨赛区豪门，在 2025/2026 斩获 BO5 Major 与 2026 科隆并搭档 NiKo 夺冠、达成 4+ S 冠、HLTV #1、CS2 Top 20 并于 2027 现役封神）。
- **最终锁定值**：`MAX_ACHIEVEMENTS_PER_RUN = 11`。

后端校验顺序严格遵循 `docs/DATA_SCHEMA.md` §3.3：
1. Cloudflare Turnstile 校验（生产环境强制，本地仅在显式配置 `ALLOW_DEV_TURNSTILE_BYPASS="true"` 时放行）。
2. 恒定时间（constant-time）验证 `sessionToken` 的 HMAC-SHA256 签名。
3. 校验单局时长 `Date.now() - startTime >= 20_000ms`（且 `< 23h`，早于 KV 24h Nonce TTL 过期，杜绝 TTL 后重放）。
4. 查询 KV `nonce:<nonce>`：已存在立即返回 `409 Conflict`；否则立即写入并设置 `expirationTtl: 86400`。
5. 单 IP 小时软限流：使用 `SHA-256(HMAC_SECRET + ":" + clientIp)` 生成单向摘要（不落盘明文 IP），键名 `rate:<ip_hash>:<utc_hour>`，上限 **45 次/小时**，超出返回 `429 Too Many Requests` 与 `Retry-After`。
6. 过滤与校验 `achievementIds`（严禁客户端传入数量）：去重 → 仅保留 `scope === "worldline"` 白名单 ID → 校验 `exclusiveGroup` 冲突（冲突返回 `400`）→ 校验数量 `<= MAX_ACHIEVEMENTS_PER_RUN`（超限返回 `400`）。
7. 更新 KV 中 `stats:totalCareers` 与对应 `stats:ach:<id>` 各 `+1`，返回最新统计快照。

---

## 3. 环境变量与密钥配置

### Cloudflare Pages 后台（Production / Preview）

| 变量名 | 类型 | 必填 | 说明 |
| :--- | :--- | :--- | :--- |
| `WORLDLINE_KV` | KV Namespace Binding | 是 | 绑定至创建的 Workers KV 命名空间，用于存储计数、Nonce 与小时限流 |
| `HMAC_SECRET` | Encrypted Secret | 是 | 至少 32 字节高熵随机串（如 `openssl rand -hex 32`），用于签名会话令牌与哈希 IP |
| `TURNSTILE_SECRET_KEY` | Encrypted Secret | 是 | Cloudflare Turnstile 站点对应的服务端 Secret Key |
| `VITE_TURNSTILE_SITE_KEY` | Build Environment Variable | 是 | Cloudflare Turnstile 前端 Site Key（Invisible / Managed 模式，Vite 构建期注入） |
| `ALLOW_DEV_TURNSTILE_BYPASS` | 仅本地 `.dev.vars` | **生产禁止设置** | 仅本地开发可设为 `"true"` 跳过远程 Turnstile 校验；生产环境必须留空/不配置 |

---

## 4. Cloudflare Pages 部署步骤

1. **创建 KV 命名空间**：
   ```bash
   npx wrangler kv namespace create WORLDLINE_KV
   npx wrangler kv namespace create WORLDLINE_KV --preview
   ```
   取消注释 `wrangler.toml` 中的 `[[kv_namespaces]]` 代码块，并将返回的真实 `id` 与 `preview_id` 填入其中。
   > 说明：当仓库根目录存在带 `pages_build_output_dir` 的 `wrangler.toml` 时，Cloudflare Pages 会以该文件作为绑定唯一真源并锁定控制台 **Settings → Bindings** 为只读；保留 `[[kv_namespaces]]` 注释状态可直接开箱部署（前端自动离线降级），若希望改由 Pages 控制台手动管理绑定，可删除仓库中的 `wrangler.toml`。

2. **创建 Turnstile 站点**：
   - 在 Cloudflare Dashboard → **Turnstile** 新建 Widget，模式推荐 **Managed** 或 **Invisible**，添加 `*.pages.dev` 与正式自定义域名。
   - 记录 `Site Key`（写入 `VITE_TURNSTILE_SITE_KEY`）与 `Secret Key`（写入 `TURNSTILE_SECRET_KEY`）。

3. **关联 GitHub 仓库并配置构建**：
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
   - **Node version**: `22`（`NODE_VERSION=22`）
   - Pages 会自动检测根目录 `functions/` 并将 `functions/api/session/start.ts` 与 `functions/api/worldline.ts` 部署为边缘函数。

4. **配置自定义域名（上线阶段）**：
   - 开发期使用免费 `*.pages.dev` 域名；正式上线可在 Cloudflare Registrar 购入域名并在 Pages **Custom domains** 中绑定，并同步更新 Turnstile 允许域名列表。

---

## 5. Cloudflare WAF 速率限制规则（抗 DDoS / 防刷）

配合 Worker 内的单 IP **45 次/小时**软限流（兼顾连刷玩家与校园网共用 IP），建议在绑定自定义域名后于 Cloudflare Dashboard → **Security → WAF → Rate limiting rules** 添加一条免费规则保护写入端点：

- **Rule name**: `Rate limit POST /api/worldline`
- **Expression**:
  ```text
  (http.request.method eq "POST" and http.request.uri.path eq "/api/worldline")
  ```
- **Characteristics**: `IP`
- **Requests**: `5` requests per `10` seconds
- **Action**: `Block`（持续 10 秒）或 `Managed Challenge`

> `GET /api/worldline` 已配置 `Cache-Control: public, max-age=60, s-maxage=60`，高频刷新页面由 Cloudflare 边缘缓存直接响应，不消耗 KV 读取额度，也不会触发限流。

---

## 6. 本地开发与联调

### 方式 A：纯前端静态开发（自动离线降级）
```bash
npm run dev
```
此时 `/api/*` 不存在，前端自动优雅降级为“全服统计暂离线”，本地模拟、名人堂、成就图鉴与 PNG 导出 100% 正常工作。

### 方式 B：全栈 Pages Functions + 本地模拟 KV 联调
```bash
# 1. 复制本地环境变量模板
cp .dev.vars.example .dev.vars
cp .env.example .env.local

# 2. 构建前端产物
npm run build

# 3. 使用 Wrangler 启动本地 Pages + Functions + 本地 KV 仿真
npx wrangler pages dev dist --kv WORLDLINE_KV
```
在 `.dev.vars` 中保留 `ALLOW_DEV_TURNSTILE_BYPASS="true"` 时，本地可完整联调开局签发 `POST /api/session/start`、游玩 20 秒后结算上报 `POST /api/worldline` 以及 `GET /api/worldline` 实时刷新。

---

## 7. 验证与质检命令

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
