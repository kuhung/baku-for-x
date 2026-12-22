<div align="center">

# 静貘 · Baku

**在 X (Twitter) 网页端静默隐藏评论区与时间线上的 AI 模板回复、复制式捧场和推广引流帖。零配置开箱可用，MIT 开源免费。**

[中文](README.md) | [English](README_EN.md)

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-安装-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/baku-%E9%9D%99%E8%B2%98-for-x/dkcjdiemeobepaahioaakahjijoigoad)
[![Microsoft Edge](https://img.shields.io/badge/Edge%20Add--ons-安装-0078D7?logo=microsoftedge&logoColor=white)](https://microsoftedge.microsoft.com/addons/detail/aidahmmeijkeljnfamincjidceplhkje)
[![Website: baku.kuhung.me](https://img.shields.io/badge/官网-baku.kuhung.me-10b981)](https://baku.kuhung.me/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

</div>

<p align="center">
  <img src="docs/assets/store/01-x-before-after.png" width="720" alt="静貘 Baku 开启前后 X 评论区过滤效果对比" />
</p>

<p align="center">
  <sub>由插件源码真实渲染的 X 评论区过滤对照（演示数据）：默认直接无痕隐藏命中的水帖，只在工具栏图标左上角更新数字与鼻尖星光。</sub>
</p>

---

## 快速安装

安装后打开 `https://x.com` 即可生效，默认已接入公共共享服务，无需注册账号。

| 平台 / 方式 | 说明 | 入口 |
|---|---|---|
| **Chrome 应用商店（推荐）** | 一键安装，自动同步共享黑名单与实时判别 | [**前往 Chrome 商店安装 →**](https://chromewebstore.google.com/detail/baku-%E9%9D%99%E8%B2%98-for-x/dkcjdiemeobepaahioaakahjijoigoad) |
| **Microsoft Edge 扩展商店（推荐）** | Edge / Chromium 桌面端一键安装，零配置即用 | [**前往 Edge 商店安装 →**](https://microsoftedge.microsoft.com/addons/detail/aidahmmeijkeljnfamincjidceplhkje) |
| **官网与交互演示** | 查看产品介绍、五阶段设定与常见问题 | [**访问 baku.kuhung.me →**](https://baku.kuhung.me/) |
| **源码加载（开发者模式）** | 克隆仓库后在 `chrome://extensions/` 加载 `extension/` | [查看加载步骤](#从源码加载开发者模式) |

---

## 设计初衷与技术框架

蓝 V 收益开放后，X 评论区涌入大量逐利型 AI 回复。这类内容贴着原帖主题「随声附和、信息增量为零」，传统关键词屏蔽难以覆盖，逐个点开主页拉黑又成本太高。

静貘按**精确率优先于召回率**原则设计，核心判别由 **Google Gemini Decisions**（[`gemini-decision-1`](worker/src/aiVerifier.js)）完成，采用纯单步决策接口（无 Embedding 向量检索环节，零冗余文本输出）：

<p align="center">
  <img src="docs/assets/baku-architecture.png" width="760" alt="静貘 Baku 四层过滤与反馈飞轮架构图" />
</p>

1. **本地 O(1) 快车道（[`extension/src/content.js`](extension/src/content.js) · [`shared.js`](extension/src/shared.js)）**：在 `document_start` 同步挂载，隔离详情页「发现更多」推荐流；命中小白名单、同步黑名单或单条记录的帖子零请求直接处理，仅把未命中且处于扫描范围内的推文（默认评论区与引用）按最多 25 条分批上送。
2. **边缘缓存与配额防护（[`worker/src/app.js`](worker/src/app.js) · [`flywheelStore.js`](worker/src/flywheelStore.js)）**：Cloudflare Worker 先批量核验共享 L2 黑名单（覆盖作者、转帖与引用账号）与 D1 L1 `post_decisions` 缓存（上限 20,000 条，90 天自动清理文本摘要），未命中推文再受加盐 SHA-256 IP 限流与日配额保护进入模型判别。
3. **上下文决策与防连坐（[`worker/src/aiVerifier.js`](worker/src/aiVerifier.js)）**：同评论区只提取一次 `SharedParentPost` 主帖摘要，结合正文、引用与蓝 V 标识向 `gemini-decision-1` 发起概率评分（`noul`）与归因选择（`choice`）：
   - **判别为 Slop 的三类基准（`true_description`）**：① AI 写作与评论套话（假认同加升华、总分攻略模板、破折号金句、机翻夸大）；② 先共情再推销的软广与惊叹号导流；③ 蓝 V 互关养号与无意义套话。
   - **保护为活人的底线（`false_description`）**：简短口语反应、随手点赞附和、日常吐槽与粗口、社区玩梗、直接反驳提问、艾特 `@grok` 等功能召唤、一手排障记录与正常公告。
   - **门槛与归因**：评论区门槛 `p >= 0.50`、时间线 `p >= 0.55`；引用帖额外区分 `OUTER` 与 `QUOTED_ONLY`，防止转引水帖吐槽的正常账号被误标。
4. **单条先行与飞轮校准（`POST /api/v1/signal`）**：同一账号在 `post_decisions` 净命中 3 条水帖，或经多人举报并通过账号级 3 项指标复核（`is_slop_account` + `severity >= 2.0`）后才升级至公共黑名单；任一用户点击「放行」或「信任」会立即恢复展示，并把自动升级的账号降回单条级、沉淀纠错样本用于校准提示词。

> 更多上线实测数据与思路复盘见作者文章：[《一个 AI Slop 过滤器的复盘回顾：Baku for X AI slop》](https://kuhung.me/posts/a-review-for-ai-slop-baku/)。

---

## 运行模式与隐私对照

在管理台「云端与模型」中可随时切换运行模式，日常默认按单条推文（`TWEET`）判定，同账号累计命中多条或被多人屏蔽并经复核后再升入共享黑名单，避免普通账号因偶发内容被整号误拦。

| 对比维度 | 共享飞轮模式（默认） | 纯本地模式 | BYOK 直连 / 自建 Worker |
|---|---|---|---|
| **配置门槛** | 零配置开箱可用 | 管理台关闭「共享飞轮服务」 | 管理台填入自有 API Key 或 Worker URL |
| **拦截能力** | 本机名单 + 云端共享黑名单 + AI 实时判别 | 仅本机黑白名单 + 手动一键吞帖 | 本机名单 + 自有模型直连或私有飞轮 |
| **默认扫描范围** | 仅评论区与引用（可切为全部时间线） | 仅本机匹配与手动操作 | 仅评论区与引用（可切为全部时间线） |
| **数据与隐私** | 仅发送未命中本机名单的扫描范围内推文摘要；IP 仅存加盐 SHA-256 哈希 | 不发送任何推文或信号到外部服务 | 仅发往你自己配置的接口或私有 Worker（Key 仅存本机） |
| **纠错与回退** | 弹窗或管理台点「放行」立即恢复，并静默校准共享名单 | 本机即时恢复 | 本机即时恢复 |

> **只在当前页面内运行**：静貘只在浏览器当前标签页里收起或遮罩元素，你的 X 登录状态、关注列表和 X 原生屏蔽列表原封不动。

---

## 核心能力

- **无痕隐藏与折叠提示**：默认直接隐藏命中的水帖（`hide`），只在工具栏图标左上角显示无框数字与鼻尖星光；连续隐藏 5 条及以上回复时会在原地留一行可临时展开的折叠提示，也可在管理台切换为毛玻璃遮罩（`mask`）。
- **推文内一键吞帖**：在推文操作栏单击静貘图标即可收起单条水帖，底部提示条提供「拉黑 `@账号`」与「撤销」；右键或按住 Shift 点击可展开完整菜单，支持屏蔽单条、拉黑作者、拉黑转帖或引用账号。
- **单条放行与信任账号**：遇到误拦时，可在弹窗「最近拦截」或管理台点「放行此条」只恢复当前推文，或点「信任 `@账号`」恢复该账号全部内容并写入本机白名单。
- **五阶段进度与备份**：弹窗默认深色主题，简洁貘标识旁的阶段随本机累计拦截条数从「幼貘」到「栖星」（`0 / 10 / 100 / 500 / 2,500`）单向解锁；管理台支持按 `@账号` 或正文搜索记录，并导入导出 `baku-lists-*.json`。
- **防抖与详情页防串线**：内容脚本在 `document_start` 挂载本地快车道，命中本机名单或会话缓存的帖子同步隐藏且不再发请求；隔离 X 详情页「发现更多 / Discover more」推荐流，避免被误标为回复。

<details>
<summary><strong>更多界面截图（一键吞帖、弹窗五阶段、管理台与云端设置）</strong></summary>

<p align="center">
  <img src="docs/assets/store/02-one-click-eat-and-mask.png" width="720" alt="手动一键吞帖与毛玻璃遮罩模式" />
</p>
<p align="center">
  <img src="docs/assets/store/03-popup-and-stages.png" width="720" alt="弹窗最近拦截与五阶段进度" />
</p>
<p align="center">
  <img src="docs/assets/store/04-dashboard-audit.png" width="720" alt="管理台最近拦截检索与放行" />
</p>
<p align="center">
  <img src="docs/assets/store/05-privacy-and-modes.png" width="720" alt="云端与模型设置页" />
</p>

</details>

---

## 从源码加载（开发者模式）

```bash
git clone https://github.com/kuhung/baku-for-x.git
```

1. 在 Chrome 或 Edge 打开 `chrome://extensions/`（Edge 为 `edge://extensions/`），开启右上角「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择仓库里的 `extension` 目录。
3. 打开 `https://x.com` 即可生效。

---

## 自建后端（Cloudflare Worker）

`worker/` 与本地 Node 服务共享同一套判别核心，免费 Cloudflare 账号即可部署：

```bash
# 1. 创建 D1 数据库并初始化表结构（把返回的 database_id 填入 wrangler.toml）
npx wrangler@4 d1 create anti-slop-db
npx wrangler@4 d1 execute anti-slop-db --remote --file=worker/schema.sql --yes

# 2. 配置判别模型密钥
npx wrangler@4 secret put GEMINI_API_KEY
# （可选）配置自定义 IP 哈希盐值
npx wrangler@4 secret put IP_HASH_SALT

# 3. 发布上线
npx wrangler@4 deploy
```

发布后把 Worker URL 填入扩展管理台「云端与模型」即可。若自行打包分发，同步修改 [`extension/src/shared.js`](extension/src/shared.js) 的 `DEFAULT_FLYWHEEL_URL` 与 [`extension/manifest.json`](extension/manifest.json) 的 `host_permissions`。

---

<details>
<summary><strong>本地调试、测试与评测命令（Node.js >= 22.5）</strong></summary>

本地 Node 服务使用内置 `node:sqlite`，接口协议见 [`docs/api-spec.md`](docs/api-spec.md)：

```bash
cp .env.example .env
npm start            # 默认监听 http://127.0.0.1:8787
```

常用测试与回放命令：

```bash
npm test                     # 运行全部扩展与服务端单元测试
npm run pack                 # 校验版本、语言包、文案规则并打包 dist/*.zip
npm run eval                 # 查看本地样本分布（配好密钥可同步跑模型回放）
npm run eval -- --remote     # 拉取线上 D1 样本与统计
npm run logs                 # 查看线上最近判别审计日志与灰区分布
```

</details>

<details>
<summary><strong>仓库结构与文档索引</strong></summary>

- **扩展源码**：[`extension/`](extension/)（`zh_CN` 与 `zh_TW` 双语界面）
- **后端核心**：[`worker/`](worker/)（Cloudflare Worker + D1）、[`server/`](server/)（本地 Node + `node:sqlite` 适配）
- **官网源码**：[`site/`](site/)（部署于 [baku.kuhung.me](https://baku.kuhung.me/)）
- **规范与素材**：[`docs/api-spec.md`](docs/api-spec.md) · [`docs/brand-guidelines.md`](docs/brand-guidelines.md) · [`docs/store-listing.md`](docs/store-listing.md) · [`CHANGELOG.md`](CHANGELOG.md)

</details>

---

## 更多项目与开源协议

- **官网与交互体验**：[baku.kuhung.me](https://baku.kuhung.me/)
- **作者更多内容与工具**：[kuhung.me](https://kuhung.me/)
- 本项目基于 [MIT License](LICENSE) 开源。
