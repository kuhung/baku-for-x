<div align="center">

<img src="docs/assets/baku-icon.png" width="84" alt="静貘 Baku 图标" />

# 静貘 · Baku

**静貘 · Baku 是 Chrome / Edge 扩展，用来在 X 网页端静默清理时间线与评论区里的 AI 模板回复、水帖和推广引流帖。安装即用，MIT 开源免费。**

打开一条 X 帖子的评论区，前排挤满蓝 V 的「深度认同」「太震撼了」「评论区留 1 领资料」，有内容的回复被挤到后面。装上静貘后，这些模板水帖会自动收起，只留真正在说话的人。

简体中文 | [English](README_EN.md)

[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-安装-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/baku-%E9%9D%99%E8%B2%98-for-x/dkcjdiemeobepaahioaakahjijoigoad)
[![Microsoft Edge](https://img.shields.io/badge/Edge%20Add--ons-安装-0078D7?logo=microsoftedge&logoColor=white)](https://microsoftedge.microsoft.com/addons/detail/aidahmmeijkeljnfamincjidceplhkje)
[![Website: baku.kuhung.me](https://img.shields.io/badge/官网-baku.kuhung.me-1D63DC)](https://baku.kuhung.me/)
[![Version: v0.2.5.2](https://img.shields.io/badge/Version-v0.2.5.2-111418)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[快速安装](#快速安装) · [界面预览](#界面预览) · [日常怎么用](#日常怎么用) · [为什么是现在](#为什么是现在) · [实测数据](#实测观察与数据复盘) · [隐私与运行方式](#隐私与三种运行方式) · [给开发者](#给开发者)

</div>

---

## 快速安装

装好打开 `https://x.com` 即可使用。扩展默认接入公共过滤服务，优先检查水帖最集中的评论区与引用内容，无需注册账号，也不用填写密钥。

| 平台 / 方式 | 说明 | 入口 |
|---|---|---|
| **Chrome 应用商店（推荐）** | 从 Chrome 商店安装，打开 `x.com` 即可使用 | [**前往 Chrome 商店安装 →**](https://chromewebstore.google.com/detail/baku-%E9%9D%99%E8%B2%98-for-x/dkcjdiemeobepaahioaakahjijoigoad) |
| **Microsoft Edge 扩展商店（推荐）** | 从 Edge 商店安装，适用于 Edge 与桌面 Chromium 浏览器 | [**前往 Edge 商店安装 →**](https://microsoftedge.microsoft.com/addons/detail/aidahmmeijkeljnfamincjidceplhkje) |
| **官网在线演示** | 不装扩展先在网页里对照体验 X 评论区过滤效果 | [**访问 baku.kuhung.me →**](https://baku.kuhung.me/) |
| **源码加载（开发者模式）** | 审计代码或加载本地修改版 | [查看加载步骤](#从源码加载开发者模式) |

<details id="从源码加载开发者模式">
<summary><strong>从源码加载步骤（Chrome / Edge 开发者模式）</strong></summary>

```bash
git clone https://github.com/kuhung/baku-for-x.git
```

1. 在 Chrome 打开 `chrome://extensions/`（或 Edge 打开 `edge://extensions/`），开启右上角「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择仓库里的 [`extension/`](extension/) 目录。
3. 打开 `https://x.com` 即可生效。

</details>

---

## 界面预览

<p align="center">
  <img src="docs/assets/baku-x-before-after-light.png" width="780" alt="静貘 Baku 开启前后 X 评论区过滤效果对比" />
</p>
<p align="center">
  <sub>X 评论区过滤前后对照（演示数据）：AI 模板回复与引流帖自动收起，真人回复与推文操作栏里的静貘图标保留在原地。</sub>
</p>

弹窗会显示本页检查结果（正在检查本页回复、已收起几条、暂停或连接异常提示），最近 3 条可当场放行；管理台提供记录检索、黑白名单与运行模式切换：

<table>
  <tr>
    <td width="33%" align="center" valign="top">
      <img src="site/public/assets/popup-light-v025.png" alt="静貘弹窗：本页状态与最近 3 条放行" />
      <br />
      <sub><b>扩展弹窗</b>：查看本页检查结果，最近 3 条可当场放行</sub>
    </td>
    <td width="67%" align="center" valign="top">
      <img src="site/public/assets/dashboard-light-v025.png" alt="静貘管理台：检索最近拦截与名单管理" />
      <br />
      <sub><b>管理台</b>：按账号或正文检索拦截记录，管理名单与设置</sub>
    </td>
  </tr>
</table>

---

## 日常怎么用

| 在 X 上遇到 | 静貘怎么处理 | 实际效果 |
|---|---|---|
| **前排混入 AI 套话与软广** | 主页和零散回复直接收起，不额外插提示；详情页主帖后连续收起 5 条及以上回复时，在末尾留一行可展开的折叠提示 | 保持阅读连贯，需要时点开折叠提示即可临时查看原文 |
| **想核对被收起的帖子** | 在管理台「设置」把收起方式切为「毛玻璃遮罩」，保留原帖高度并在顶部居中显示 `已遮罩 · 点击查看` | 原文还在原来的位置，点开后可选择「遮罩 / 不是 Slop」 |
| **遇到没被自动收起的水帖** | 单击推文操作栏里的静貘图标直接收起这一条，底部提示条提供「拉黑 `@账号`」与「撤销」；右键或 Shift+左键展开完整菜单 | 不用点进对方主页，也能单独拉黑作者、转帖或引用账号 |
| **误收了正常发言** | 在弹窗「最近拦截」或管理台点「放行此条」只恢复当前推文，或点「信任 `@账号`」加入本机白名单 | 放行只恢复这一条，信任才会保留该账号全部内容 |
| **备份名单或调整图标数字** | 管理台可导入导出 `baku-lists-*.json` 备份；工具栏图标支持显示数字（默认）、右下角标或仅显示图标 | 换设备可恢复本机黑白名单与信任名单 |

---

## 为什么是现在

蓝 V 收益开放后，X 评论区里出现大量贴着原帖话题改写观点、并在结尾顺势带上工具或开户链接的回复。这类内容不重复固定敏感词，靠关键词列表拦不住；人工逐个点进主页拉黑又会频繁打断阅读。

按账号整号拉黑还容易误伤偶尔写偏的真人。静貘按单条收起，只有当同一账号多次被收起或经多人标记复核后，才会进入共享黑名单；遇到误收的回复，点一下就能恢复原样。

---

## 实测观察与数据复盘

基于 2026-12-23 至 2026-12-31 连续 9 个完整自然日的 **15,022 条**线上判别记录，结合从已放行回复中抽样复查的漏检情况，推算 X 评论区 AI 水帖占比约在 **10%–18%**；在 12 月未被收起的水帖样本里，**92.0%（81 / 88）** 来自蓝 V 账号。

每次调整判断准则或分数边界前，都会在按时间切开的未参与调参样本与线上已放行回复上复查，先确认正常发言不会被误收，再更新线上规则。

完整数据、计算前提与调优过程见作者文章：

- [静貘 Baku 上线数据复盘（一）：X 评论区 AI 水帖占比 18%，应对与调优](https://kuhung.me/posts/baku-ai-slop-data-iteration/)（2027-01-01）
- [一个 AI Slop 过滤器的复盘回顾：Baku for X AI slop](https://kuhung.me/posts/a-review-for-ai-slop-baku/)（2026-12-08）

---

## 隐私与三种运行方式

在管理台「设置」里可以随时切换运行方式：

| 项目 | 公共过滤服务（默认） | 纯本地模式 | 自有密钥 / 自建服务 |
|---|---|---|---|
| **启用方式** | 安装即用，无需配置 | 关闭「公共过滤服务」开关 | 展开「高级与自建设置」填入接口密钥或服务地址 |
| **过滤能力** | 本机名单 + 共享黑名单 + 云端识别水帖 | 仅本机黑白名单 + 手动一键收起 | 本机名单 + 浏览器直连模型或私有后端 |
| **默认检查范围** | 仅评论区与引用（可切为全部时间线） | 仅本机匹配与手动操作 | 仅评论区与引用（可切为全部时间线） |
| **数据去向** | 只发送检查范围内未命中本机名单的推文摘要；服务器不保存原始 IP，只保存无法还原的摘要用来限制访问频率 | 不发送任何推文或操作记录到外部服务器 | 只发往你配置的接口或自建服务器（密钥只保存在本机浏览器） |
| **误收怎么恢复** | 点「放行」立即恢复，并用来更新共享名单 | 本机即时恢复 | 本机即时恢复 |

> **只在当前页面内运行**：静貘只改变你在当前 X 标签页里看到的内容，你的 X 登录状态、关注列表和 X 原生屏蔽列表保持原样；完整说明见 [隐私政策](https://kuhung.me/baku-privacy/)。

---

## 给开发者

<details>
<summary><strong>工作原理与页面防抖实现</strong></summary>

### 四步过滤流程

```mermaid
flowchart LR
    A["1. 先查本机名单\nextension/src/content.js\n已在本机黑白名单直接处理"] -->|"未命中"| B["2. 查共享黑名单与已有判定\nworker/src/app.js\n复用已判定结果 · 频率限制"]
    B -->|"未命中"| C["3. 云端识别水帖\nworker/src/aiVerifier.js\n同讨论串只读一次主帖 · 区分引用关系"]
    C -->|"单条结果"| D["4. 按设置收起或遮罩\n默认直接收起 / 可选遮罩\n放行与手动收起更新共享名单"]
```

1. **本机名单优先（[`extension/src/content.js`](extension/src/content.js) · [`shared.js`](extension/src/shared.js)）**：在 `document_start` 阶段挂载，已在黑白名单或会话缓存里的帖子打开页面即处理，不发网络请求；同时把详情页「发现更多 / Discover more」推荐流与主帖评论区隔离开，避免推荐帖被错误挂上父帖上下文。
2. **共享黑名单与结果复用（[`worker/src/app.js`](worker/src/app.js) · [`flywheelStore.js`](worker/src/flywheelStore.js)）**：Cloudflare Worker 先批量核对共享 L2 黑名单（覆盖作者、转帖与引用账号）和 D1 单条缓存 `post_decisions`，未命中的帖子经加盐 SHA-256 IP 频率限制与每日配额保护后进入识别。
3. **结合主帖与引用关系识别（[`worker/src/aiVerifier.js`](worker/src/aiVerifier.js)）**：同讨论串仅拼装一次主帖摘要，由云端轻量决策模型只返回判定分数与引用归因（具体模型标识、分数门槛与蓝 V 先验加权见源码与 [docs/api-spec.md](docs/api-spec.md)）：
   - **水帖特征**：AI 模板评论腔（假认同加升华、工整对比拆解、刻意互动追问）、先共情再推销的软广导流，以及蓝 V 互相关注、反复出现的捧场套话。
   - **真人保护**：保留简短口语反应、直白技术答复、凝练观点与吐槽、日常粗口与社区玩梗、呼叫 `@grok` 这类功能回复、一手排障记录与正常公告。
   - **引用关系分开判断**：遇到引用水帖吐槽的回复，会区分问题出在这条回复本身还是它引用的那条帖（`OUTER` / `QUOTED_ONLY`），吐槽水帖的正常回复会留下来。
4. **单条处理与共享名单更新（`POST /api/v1/signal`）**：同一账号多次被收起，或经多人标记复核后，才列入共享黑名单。任一用户点「放行」或「信任」后，该帖会马上恢复显示，自动升级的账号也会降回按单条处理，同时沉淀样本供离线复核。

### 页面防抖实现（[`docs/x-anti-jitter-sota.md`](docs/x-anti-jitter-sota.md)）

收起回复时，下面的帖子保持稳定，页面不会跟着跳：

- **隐藏不改过渡高度**：异步命中与手动收起采用合成层 `opacity` 淡出后一次性切换 `display: none`（视口上方及跨顶部命中直接隐藏），同时清零深层宿主容器边框与边距，避免反复触发 X 虚拟列表 `ResizeObserver` 重排。
- **遮罩保留原帖高度**：`mask` 模式使用 `position: absolute; inset: 0` 覆盖层，配合 `overflow-anchor: none` 与 `inert`。
- **Paint 前锚点补偿**：通过监听锚点 `cellInnerDiv.style` 的 `MutationObserver` 与时间窗 `rAF` 保底，配合文档绝对坐标（`rect.top + scrollY`）抵消上方塌缩位移，同时校验实时 `tweetId` 防止虚拟列表节点复用误伤。

</details>

<details>
<summary><strong>自建 Cloudflare Worker、本地开发与仓库目录（Node.js >= 22.5）</strong></summary>

### 部署私有 Cloudflare Worker

[`worker/`](worker/) 与本地 Node 服务共用同一套后端逻辑，免费 Cloudflare 账号即可部署：

```bash
# 1. 创建 D1 数据库并初始化表结构（把返回的 database_id 填入 wrangler.toml）
npx wrangler@4 d1 create anti-slop-db
npx wrangler@4 d1 execute anti-slop-db --remote --file=worker/schema.sql --yes

# 2. 配置判别模型密钥（环境变量名 GEMINI_API_KEY）
npx wrangler@4 secret put GEMINI_API_KEY
# （可选）配置自定义 IP 哈希盐值
npx wrangler@4 secret put IP_HASH_SALT

# 3. 发布上线
npx wrangler@4 deploy
```

发布后将 Worker URL 填入扩展管理台「设置 → 高级与自建设置」即可。若自行打包分发，同步更新 [`extension/src/shared.js`](extension/src/shared.js) 的 `DEFAULT_FLYWHEEL_URL` 与 [`extension/manifest.json`](extension/manifest.json) 的 `host_permissions`。

### 本地调试与评测命令

本地服务基于内置 `node:sqlite` 运行，接口协议见 [`docs/api-spec.md`](docs/api-spec.md)：

```bash
cp .env.example .env
npm start                    # 启动本地服务端，默认监听 http://127.0.0.1:8787
npm test                     # 运行服务端、Worker 与扩展全部单元测试（含防抖契约检查）
npm run pack                 # 校验版本、语言包、对外文案规则并生成 dist/*.zip
npm run sync:samples         # 增量拉取线上纠错样本至本地评测集
npm run eval:suite           # 运行按时间切开的离线评测套件（baseline-v1 / dev / holdout）
npm run logs                 # 查看线上最近判别审计日志
```

### 仓库结构

- **扩展源码**：[`extension/`](extension/)（内置 `zh_CN` 与 `zh_TW` 商店清单及简体中文界面）
- **Cloudflare Worker 后端**：[`worker/`](worker/)（Cloudflare Worker + D1 存储与接口实现）
- **本地服务与评测**：[`server/`](server/)（Node HTTP 适配、样本同步与离线评测工具）
- **官网源码**：[`site/`](site/)（React + Vite，部署于 [baku.kuhung.me](https://baku.kuhung.me/)）
- **文档与规范**：[`docs/api-spec.md`](docs/api-spec.md) · [`docs/brand-guidelines.md`](docs/brand-guidelines.md) · [`docs/x-anti-jitter-sota.md`](docs/x-anti-jitter-sota.md) · [`docs/store-listing.md`](docs/store-listing.md) · [`CHANGELOG.md`](CHANGELOG.md)

</details>

---

## 安装入口、贡献与许可

- **安装扩展**：[Chrome 应用商店](https://chromewebstore.google.com/detail/baku-%E9%9D%99%E8%B2%98-for-x/dkcjdiemeobepaahioaakahjijoigoad) · [Microsoft Edge 扩展商店](https://microsoftedge.microsoft.com/addons/detail/aidahmmeijkeljnfamincjidceplhkje) · [官网 baku.kuhung.me](https://baku.kuhung.me/)
- **隐私与作者**：[隐私政策](https://kuhung.me/baku-privacy/) · [kuhung.me](https://kuhung.me/)
- **参与贡献**：欢迎提交漏判或误收样本 Issue，或发起 Pull Request。涉及 [`extension/src/content.js`](extension/src/content.js) 或 [`content.css`](extension/src/content.css) 的改动，请先阅读 [`docs/x-anti-jitter-sota.md`](docs/x-anti-jitter-sota.md)；提交前运行 `npm test` 与 `npm run pack` 确认全部通过。
- **开源许可**：[MIT License](LICENSE)
