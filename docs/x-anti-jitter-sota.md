# X.com 遮罩与折叠防抖动 SOTA 规范

> **定位**：本文档沉淀「静貘 Baku」在 X.com 虚拟列表环境下消除遮罩、自动折叠与手动吞帖抖动的底层原理、SOTA 实现方案与反模式禁区。后续所有涉及 `extension/src/content.js`、`extension/src/content.css` 的迭代必须遵守本文档，不得以任何“加个平滑动画”或“简化补偿逻辑”的理由回退。

---

## 1. 为什么防抖动是最高优先级体验红线

X.com 的时间线与评论区不是普通文档流，而是 React Native Web 驱动的虚拟列表（Virtual Scroller）：

1. 每条帖子外层是一个 `[data-testid="cellInnerDiv"]`，采用 `position: absolute; transform: translateY(Ypx)` 绝对定位。
2. X 在每个 cell 上挂载 `ResizeObserver`：当某个 cell 高度变化时，下方帖子**不会**靠浏览器原生文档流同步上移，而是滞后 1–10 帧（16ms–300ms）由 React 异步重算并批量改写下方所有 cell 的 `style.transform`。
3. 在这种机制下，任何传统网页的“平滑塌缩动画”或“同步读一次 `getBoundingClientRect` 补滚动”都会制造灾难性的视觉抽搐与回弹，直接破坏用户的核心阅读流。

---

## 2. 遮罩（`mask`）模式防抖动 SOTA

目标：**物理上 0 像素布局变化，0 次触发 X 虚拟列表重排。**

1. **绝不修改原帖尺寸**：`article[data-antislop-state="masked"]` 严禁设置 `height`、`min-height`、`max-height` 或 `block-size`，完整保留原帖自然高度。
2. **脱离文档流覆盖**：遮罩层 `.antislop-mask-overlay` 必须使用 `position: absolute; inset: 0`，仅在合成层做 `opacity` 渐入（`is-entering`），不触碰任何布局属性。
3. **关闭原生锚定与焦点干扰**：被遮罩的 `article` 和覆盖层均设置 `overflow-anchor: none`；原帖内部子元素设为 `inert` + `aria-hidden="true"` 并在遮罩前 `blur()`，防止焦点跳转引起浏览器自动滚动。
4. **纯遮罩批次零补偿**：异步批量全部走 `mask` 时，不安排任何 `requestAnimationFrame` 或 `window.scrollBy` 补偿。
5. **幂等复用**：重扫或存储变更时，已挂载的 `.antislop-mask-overlay` 保持原 DOM 节点不销毁重建。

---

## 3. 隐藏与折叠（`hide` / 手动吞帖）防抖动 SOTA

目标：**最多只触发 X 虚拟列表 1 次原子重排，彻底消灭多帧抽搐与锯齿震荡。**

1. **纯合成层淡出 → 一次性原子隐藏**：
   - 完全在视口内（`rect.top >= 0`）的异步命中，进入 `collapsing` 状态时**只做纯 `opacity: 0` 淡出**（约 110–120ms），高度保持不动（期间 `ResizeObserver` 触发次数 = 0）；淡出结束后一次性原子切为 `display: none`。
   - 手动单击静貘图标吞帖（`eatSingleTweetWithAnimation`）同样遵循「精灵图播完 → 纯 `opacity: 0` 淡出（高度不动）→ 一次性原子 `display: none`」。
2. **跨视口顶部直接原子隐藏**：
   - 位于视口上方（`rect.bottom <= 0`）或跨视口顶部（`rect.top < 0 && rect.bottom > 0`）的异步命中，直接跳过淡出动画，在同一帧内一次性原子隐藏，交由锚点补偿器一次性抵消位移。
   - 若视口内帖子在 120ms 淡出期间被用户滑到了顶部上方（收尾时 `rect.top < 0`），收尾切换 `display: none` 时自动走锚点补偿，并与聚合折叠条更新合并在同一原子块中完成。
3. **深层宿主容器彻底清零**：
   - X 的 `cellInnerDiv` 内部存在多层嵌套 `div`（携带分隔线 `border-bottom`、内边距与最小高度）。CSS 必须同时清零直接子 `> div` 与所有包裹隐藏帖子的深层 `div:has(article[data-antislop-state="hidden"])` 的上下 `border/padding/margin/min-height`，并在宿主 `cellInnerDiv` 与 `article[data-antislop-state="hidden"]` 上统一声明 `overflow-anchor: none !important`，确保隐藏后宿主高度严格为 `0px`。
4. **操作栏入口零增高**：
   - 注入 X 操作栏的 `.antislop-report-wrap.antislop-in-actionbar` 严格锁定高度 `20px`，触发按钮用负纵向外边距（`margin: -4px 0`）吸收点击热区，绝不撑高任何帖子。

---

## 4. 视口锚点补偿引擎 SOTA

核心位置：`extension/src/content.js` 中的 `pickViewportAnchor`、`stabilizeAnchorAcrossFrames`、`withScrollAnchorPreserved`、`applyAsyncSlopDecisionsWithStabilization`。

1. **Paint 前零帧拦截（`MutationObserver` 监听 `anchorCell.style`）**：
   - 选中视口内最靠上的稳定可见帖作为 `anchorEl`，同时锁定其宿主 `anchorCell = anchorEl.closest('[data-testid="cellInnerDiv"], li[data-index]')`。
   - 对 `anchorCell` 单独挂一个轻量 `MutationObserver({ attributes: true, attributeFilter: ['style'] })`。
   - 当 X 虚拟列表异步改写 `anchorCell.style.transform = "translateY(...)"` 时，在**同一帧的 microtask（浏览器 Paint 之前）**立刻计算偏移并调用 `window.scrollBy`，实现人眼 0 帧闪跳。
2. **文档绝对坐标无冲突补偿（解决“边刷边折叠”抢滚动条问题）**：
   - 物理不变量：**用户滑屏/惯性滚动只改 `window.scrollY`，不改 `anchorEl` 的文档绝对坐标 `docY = rect.top + scrollY`；X 虚拟列表塌缩重排只改 `docY`，不改 `scrollY`。**
   - 因此用 `shift = (anchorEl.getBoundingClientRect().top + window.scrollY) - anchorDocY` 计算纯塌缩位移（精度阈值 `> 1px`、安全上限 `<= 4000px`）：
     - 自动拦截折叠、批量拉黑、模式切换等场景下，用户在滑屏过程中产生 `shift = 0`（不抢滚动条），上方塌缩产生 `shift = -ΔH`（1:1 精准抵消）。
     - 仅在用户主动点击「手动吞帖」的 580ms 交互窗口中保留 `respectUserTakeover: true`，允许用户手动滚走直接中止该次动画补偿。
3. **时间窗驱动而非帧数早退（适配 120Hz/240Hz 高刷屏）**：
   - 在尚未捕获到 X 重排位移前，以真实时间窗（`timeoutMs = 450ms`）保持 `MutationObserver` + `rAF` 保底在线，绝不按固定 `2–4` 帧提前退出（高刷屏下 24 帧甚至不足 100ms）。
   - 一旦捕获并补偿完位移，再观察 3 帧确认稳定即自动清理释放。
4. **视口下方变更严格隔离**：
   - `withScrollAnchorPreserved` 通过 `hasTargetAboveAnchor(excludeSet, anchorBeforeTop)` 判定变更目标是否位于锚点上方；纯视口下方的黑名单挂载或隐藏绝不启动跨帧稳定器。
5. **虚拟列表节点复用安全校验**：
   - 每次补偿帧、动画收尾、菜单回调及 Toast 撤销提交前，必须校验 `anchorEl.isConnected` 并通过 `isSameTweetNode` 核对当前 DOM 的实时 `tweetId`，防止虚拟列表复用节点时误伤新帖。

---

## 5. 反模式黑名单（严禁回退）

| 反模式 | 为什么在 X.com 上必然导致抖动 | 正确替代 |
|---|---|---|
| 给 `collapsing` / `eating` 加 `transition: max-height` 或 `height` | 每帧改高度导致 X 的 `ResizeObserver` 连续触发 10+ 次滞后重排，下方卡片疯狂抽搐；跨顶部时更会与补偿器形成锯齿震荡 | 纯 `opacity: 0` 淡出（不改高度）→ 一次性原子 `display: none` |
| 用固定视口坐标 `rect.top - initialTop` 算偏移，且遇 `wheel` 就取消补偿 | 用户 90% 的拦截发生在刷屏时，一动滚轮就放弃补偿，上方塌缩直接把画面拉飞 | 用文档绝对坐标 `rect.top + scrollY` 分离用户滚动与 X 塌缩 |
| 只用 `rAF` 轮询且只跑 `2–4` 帧 | `rAF` 注定比 X 改 `translateY` 慢 1 帧（必然闪跳），且 32ms 窗口根本等不到 X React 重排（120Hz 屏更短） | `MutationObserver(anchorCell, ['style'])` Paint 前拦截 + 450ms 时间窗 `rAF` 保底 |
| 只清零 `cellInnerDiv > div` 第一层子容器 | X 卡片内部多层 `div` 仍残留分隔线和 padding，导致 1–16px 残余空隙和二次跳变 | 同时清零深层 `div:has(article[data-antislop-state="hidden"])` 并加 `overflow-anchor: none` |
| 视口下方隐藏也启动 `stabilizeAnchorAcrossFrames` | 平白增加每帧 `getBoundingClientRect()` 与误拉滚动条风险 | 仅当变更节点在锚点上方或跨顶部时启动 |

---

## 6. 回归验证闸门

1. **自动化契约测试（每次改动必跑）**：
   ```bash
   node --test extension/test/content-anti-jitter.test.js
   ```
   必须覆盖并持续守护：
   - `content.css` 禁止在 `collapsing` / `eating` 中出现 `max-height` 动画、`mask` 禁止改高度、`hidden` 声明 `overflow-anchor: none`；
   - 延迟多帧（X 虚拟列表滞后重排）+ 并发用户滚动时，100% 保留用户滚动量并 100% 抵消上方塌缩；
   - 跨视口顶部异步命中直接原子隐藏，不进入多帧折叠态；
   - 视口下方黑名单挂载触发 `0` 帧滚动稳定器；
   - 手动吞帖期间用户滚动中止补偿、以及虚拟列表节点复用安全中止。
2. **线上真机复核（改动 X 注入逻辑发版前必做）**：
   - 在已登录 Google Chrome 重载本地未打包扩展，打开 X 首页与评论较多的帖子详情页；
   - 实测刷屏中自动折叠、手动吞帖与撤销、以及切换 `hide` / `mask` 模式，确认无闪跳、无抽搐、无残留空隙。
