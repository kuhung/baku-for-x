# 静貘 Baku

指标定义、版本验收和复盘统一读取 [.cursor/rules/metrics-standard.mdc](.cursor/rules/metrics-standard.mdc)。从 L1 新安装、L2 首次自动收起、L3 周获益终端、L4 W1 再获益到 L5 持续使用，按同一可观测范围统计。

形象、配色、前端、看板、官网和商店素材改动都要先写清用户任务、现有证据、Mobbin 实例与借鉴点、预期行为、主指标、保护指标和停止条件。遵循 [版本计划](docs/v0.2.5-plan.md) 的验证顺序。未经验证的设计保留为假设。不得为统计改变纯本地、自托管或共享关闭时的隐私边界。

共同贡献指标只保留「近 7 天共同贡献终端」，正常浏览自动参与即计入；可同区展示云端黑名单账号与已识别水帖数等防护规模，但不暴露连接状态、同步时间或服务地址等运维诊断。其他改动也先做减法，能用现有界面解决就不增入口，删掉后不影响阅读、恢复或理解的设计不做。

## X 页面注入红线（防抖动与视觉统一）

1. **禁止圆角与位移微动**：`extension/src/content.css` 内不得新增非零 `border-radius`、胶囊底按钮或 `:hover`/`:active` 位移缩放（`translateY` / `scale`）；操作栏与折叠条按钮保持扁平文字链接风格，对齐 X 原生行内交互。
2. **默认静音折叠、遮罩极简降噪**：`hide` 模式下主页与 1–4 条零散回复保持彻底静音，仅详情页主帖后、`发现更多` 之前连续收起 ≥ 5 条回复时显示一行聚合折叠条且不放「不是 Slop」；`mask` 模式保留原帖自然高度（单层模糊 + `overflow-anchor: none`），未展开遮罩仅显示顶部居中轻提示 `已遮罩 · 点击查看`，展开后再提供「遮罩 / 不是 Slop」。
3. **X 虚拟列表防抖动 SOTA 铁律（详见 [X 防抖动 SOTA 规范](docs/x-anti-jitter-sota.md)）**：
   - **严禁多帧高度动画**：`hide` 模式自动收起与手动吞帖一律采用「纯合成层 `opacity` 淡出（高度不动）→ 一次性原子 `display: none`」，严禁使用 `transition: max-height/height` 与 X 虚拟列表的 `ResizeObserver` 打架；跨视口顶部（`rect.top < 0`）的异步命中直接原子隐藏。
   - **遮罩零重排**：`mask` 模式严禁改动原帖高度，仅用 `position: absolute; inset: 0` 覆盖层 + `overflow-anchor: none` + `inert`；纯遮罩批次严禁触发滚动补偿。
   - **Paint 前零帧拦截 + 文档坐标无冲突补偿**：所有改变视口上方或跨顶部帖子高度的路径必须先解除聚焦、清零深层宿主包裹边距边框并设 `overflow-anchor: none`，然后通过「监听锚点 `cellInnerDiv.style` 的 `MutationObserver`（Paint 前同帧拦截）+ 450ms 时间窗 `rAF` 保底 + 文档绝对坐标 `rect.top + scrollY` 差值补偿」稳住视口（刷屏时不抢滚动条、高刷屏不早退、视口下方变化不误触发）；手动吞帖阶段保留用户主动滚动接管取消；动画、菜单与 Toast 必须绑定原帖 `tweetId` 并在提交前重读实时 DOM 防止虚拟列表节点复用误伤。
   - **回归闸门**：任何触及 `content.js` / `content.css` 的改动必须全量通过 `node --test extension/test/content-anti-jitter.test.js`，禁止删弱防抖动契约断言。
