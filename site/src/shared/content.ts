/**
 * 官网用到的全部真实内容：链接、素材、隐私、判别原则与常见问题。
 * 文案来自扩展源码（extension/src）、README 和品牌规范，只写已实现的能力。
 */

export const ASSET = {
  icon: '/assets/baku-icon.png?v=025',
  trigger: '/assets/baku-trigger-idle.png?v=025',
  triggerAlert: '/assets/baku-trigger-alert.png?v=025',
  eatSprite: '/assets/baku-eat-sprite.png?v=025',
  toastMunch: '/assets/baku-toast-munch.webp?v=025',
  popup: '/assets/popup-light-v025.png',
  dashboard: '/assets/dashboard-light-v025.png',
  architecture: '/assets/baku-architecture.png',
}

export const LINKS = {
  chrome:
    'https://chromewebstore.google.com/detail/baku-%E9%9D%99%E8%B2%98-for-x/dkcjdiemeobepaahioaakahjijoigoad',
  edge: 'https://microsoftedge.microsoft.com/addons/detail/aidahmmeijkeljnfamincjidceplhkje',
  github: 'https://github.com/kuhung/baku-for-x',
  privacy: 'https://kuhung.me/baku-privacy/',
  blogReview: 'https://kuhung.me/posts/a-review-for-ai-slop-baku/',
  blogDataIteration: 'https://kuhung.me/posts/baku-ai-slop-data-iteration/',
  email: 'hi@kuhung.me',
  site: 'https://baku.kuhung.me/',
}

export const VERSION_NUMBER = __BAKU_VERSION__
export const VERSION = `v${VERSION_NUMBER}`

export const PRIVACY_FACTS: { title: string; body: string; link?: { label: string; href: string } }[] = [
  {
    title: '只改显示，不碰账号',
    body: '只在当前标签页里收起内容。你的登录状态、关注列表和 X 自带的屏蔽列表都不变。',
  },
  {
    title: '只发判别需要的字段',
    body: '默认开启共享判别：只发送扫描范围内、没命中本机名单的推文正文、作者和引用摘要。你的吞帖和放行作为匿名信号帮大家校准名单。',
  },
  {
    title: 'IP 只存哈希',
    body: '服务端限流只用加盐 SHA-256 后的 IP 摘要，原始 IP 不落盘。',
  },
  {
    title: '不想联网也行',
    body: '在管理台关掉共享判别，只用本机黑白名单和手动吞帖；或者用仓库自带的 Cloudflare Worker 部署自己的判别服务，密钥只存在本机浏览器。',
    link: { label: '部署说明', href: 'https://github.com/kuhung/baku-for-x#自建后端cloudflare-worker' },
  },
]

export const PRINCIPLES: { tag: string; title: string; body: string }[] = [
  {
    tag: '01 · 上下文与单步决策',
    title: '结合原帖上下文分辨「随声附和」',
    body: '同贴文只拼装一次主帖摘要，交由云端轻量决策模型联合返回判别概率与引用归因，无需生成长文本即可分辨空洞附和与引用吐槽。',
  },
  {
    tag: '02 · 精确率优先于召回率',
    title: '宁可漏放，绝不误伤正常人',
    body: '日常判定严格落在单条推文上，评论区与时间线分开校准。漏网水帖可随时在推文内一击吞帖，误拦则在弹窗或管理台一键放行。',
  },
  {
    tag: '03 · 共享校准与静默克制',
    title: '一人校验，多人复用',
    body: '同账号连续命中多条水帖或经多人复核后才进公共黑名单；1 次人工放行即可降回单条级。只做页面折叠，不改你的原生关注与拉黑关系。',
  },
]

export const PROMPT_CRITERIA: Record<'slop' | 'human', { title: string; detail: string }[]> = {
  slop: [
    {
      title: 'AI 写作与评论套话',
      detail: '假认同加总结升华（「最认同的一点」「同感。真正危险的是…」）、工整总分攻略模板、破折号金句收尾、机翻夸大资讯腔与长段说教。',
    },
    {
      title: '先共情再推销的软广引流',
      detail: '先附和痛点或吐槽竞品，再顺势推销插件、API、开户返佣或大师课；带感叹号与👇手势的夸张导流帖、假新闻搬运。',
    },
    {
      title: '蓝 V 养号与互关水军',
      detail: '带 #蓝V互关、#真诚交友 等互粉涨粉标签的账号，以及脱离原帖上下文、批量复制的空洞捧场和引战话术。',
    },
  ],
  human: [
    {
      title: '简短口语与真实情绪',
      detail: '随口反应、日常吐槽与粗口、真切赞同或附和、社区原生玩梗，以及直接干脆的短反驳与追问。',
    },
    {
      title: '平台功能与实用交互',
      detail: '艾特 @grok、@bot 等功能性召唤，以及开发者或产品官方账号发布的正常更新说明与公告。',
    },
    {
      title: '一手经验与引用吐槽',
      detail: '粗糙但真实的一手排障记录；遇到引用水帖吐槽的正常发言，只处理被引用的水帖，保留引用者自己的评论。',
    },
  ],
}

export const ACCURACY_PILLARS: { step: string; title: string; body: string }[] = [
  {
    step: '01 · 离线标注与提示词微调',
    title: '样本外回放过关才上线',
    body: '从真实线上记录中抽取脱敏标注集，用仓库自带的离线评测工具反复校准判别准则与边界，在上线前验证精确率并收敛误杀。',
  },
  {
    step: '02 · 分歧样本定期复盘',
    title: '持续校准误判边界',
    body: '系统会记录模型原始打分与「放行 / 一击吞帖」反馈。我们定期抽检两者不一致的脱敏样本，查清误判边界并迭代规则。',
  },
  {
    step: '03 · 同基准对照更新',
    title: '更稳才切换，不盲目追新',
    body: '每次调整判别规则或更新云端模型前，都会在同一批样本外数据集上做对照评测，确认精确率与延迟都更可靠后再上线。',
  },
]

export const REVIEW_ARTICLES: { date: string; tag: string; title: string; summary: string; href: string }[] = [
  {
    date: '2027-01-01',
    tag: '数据迭代',
    title: '静貘 Baku 上线数据复盘（一）：X 评论区 AI 水帖占比 18%，应对与调优',
    summary: '基于 15,022 条线上判别记录估算评论区水帖比例，记录提示词消融与蓝 V 误漏调优过程。',
    href: LINKS.blogDataIteration,
  },
  {
    date: '2026-12-08',
    tag: '三周回顾',
    title: '一个 AI Slop 过滤器的复盘回顾：Baku for X AI slop',
    summary: '为什么做静貘、单条先行与四层过滤的设计取舍，以及上线前三周的实测观察。',
    href: LINKS.blogReview,
  },
]

export const FAQ = [
  {
    q: '会把一个账号整个拉黑吗？',
    a: '默认按单条推文判定，不会因为一条误判就把整个账号拉黑。同一账号连续命中多条，或被多人屏蔽并经过复核，才会进入共享黑名单。',
  },
  {
    q: '误拦了怎么办？',
    a: '在扩展弹窗的「最近拦截」或管理台里点「放行」，只恢复这一条；点「信任账号」，恢复这个人的全部内容。',
  },
  {
    q: '只扫评论区吗？',
    a: '默认只扫评论区和引用，水帖最集中的地方。想连关注流一起过滤，在管理台「设置」把过滤范围改成「全部时间线与评论区」。',
  },
  {
    q: '支持哪些浏览器？',
    a: 'Chrome、Edge 和其他 Chromium 内核的浏览器，在电脑上的 x.com 生效。手机 App 里不生效。',
  },
  {
    q: '收费吗？',
    a: '免费。代码以 MIT 协议开源在 GitHub，商店介绍支持简体和繁体中文，插件界面当前为简体中文。',
  },
]
