# CS Career Simulator（CS 职业生涯模拟器）

一款面向 CS 社区的高随机性、快节奏（单局约 3 分钟）文字类职业生涯模拟网页游戏。覆盖 2014–2027 真实 CS:GO / CS2 赛事时间线、T/CT 双位置与 IGL 指挥体系、重尾状态波动与 BO3/BO5 决赛史实 BP 实况、无照片黑金 HLTV TOP 20 海报与战绩长图 PNG 导出，以及基于 Cloudflare Pages Functions + KV 的无账号全服世界线统计。

## 技术栈

- **前端**：React 18 + TypeScript + Vite + Tailwind CSS v4 + Framer Motion + Zustand + 原生 SVG 雷达图 + `html-to-image` + `qrcode`
- **轻量后端**：Cloudflare Pages Functions（`functions/api/*`）+ Cloudflare KV + Cloudflare Turnstile
- **测试**：Vitest

## 快速开始

```bash
npm install
npm run dev
```

常用验证命令：

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## 文档索引

- [PRD 与系统架构总纲](docs/PRD_ARCHITECTURE.md)
- [UI/UX 视觉与交互设计规范](docs/DESIGN.md)
- [数据结构、公式与接口契约](docs/DATA_SCHEMA.md)
- [Cloudflare Pages 部署、WAF 防刷与本地联调指南](docs/DEPLOYMENT.md)
