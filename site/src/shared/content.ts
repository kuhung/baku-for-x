/**
 * 官网用到的全部真实内容：链接、素材、五阶段、隐私、常见问题。
 * 文案来自扩展源码（extension/src）、README 和品牌规范，只写已实现的能力。
 */

export const ASSET = {
  icon: '/assets/baku-icon.png',
  trigger: '/assets/baku-trigger-idle.png',
  triggerAlert: '/assets/baku-trigger-alert.png',
  eatSprite: '/assets/baku-eat-sprite.png',
  toastMunch: '/assets/baku-toast-munch.webp',
  popup: '/assets/popup-dark-v024.png',
  dashboard: '/assets/dashboard-dark-v024.png',
  architecture: '/assets/baku-architecture.png',
}

export const LINKS = {
  chrome:
    'https://chromewebstore.google.com/detail/baku-%E9%9D%99%E8%B2%98-for-x/dkcjdiemeobepaahioaakahjijoigoad',
  edge: 'https://microsoftedge.microsoft.com/addons/detail/aidahmmeijkeljnfamincjidceplhkje',
  github: 'https://github.com/kuhung/baku-for-x',
  privacy: 'https://kuhung.me/baku-privacy/',
  blogReview: 'https://kuhung.me/posts/a-review-for-ai-slop-baku/',
  email: 'hi@kuhung.me',
  site: 'https://baku.kuhung.me/',
}

export const VERSION_NUMBER = __BAKU_VERSION__
export const VERSION = `v${VERSION_NUMBER}`

export const STAGES = [
  { n: 1, name: '幼貘', en: 'Fawn', min: '0', tagline: '刚醒来，正学着认出第一批水帖' },
  { n: 2, name: '寻貘', en: 'Scout', min: '10', tagline: '褪去幼斑，顺着评论区寻味清帖' },
  { n: 3, name: '静貘', en: 'Baku', min: '100', tagline: '黑白成体，静默守候你的时间线' },
  { n: 4, name: '禅貘', en: 'Sage', min: '500', tagline: '吞帖数百，云气渐生，宠辱不惊' },
  { n: 5, name: '栖星', en: 'Astral', min: '2,500', tagline: '踏云栖星，万帖过眼，只留真话' },
]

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
    tag: '01 · 上下文与零输出决策',
    title: '上下文判别「随声附和」',
    body: '同贴文只拼装一次 SharedParentPost 主帖摘要，交由 gemini-decision-1 联合返回概率（noul）与归因（choice），零输出 Token 即可分辨空洞附和与引用吐槽。',
  },
  {
    tag: '02 · 精确率高于召回率',
    title: '宁可漏放，绝不误伤正常人',
    body: '日常判定严格落在单条推文上，评论区与时间线分设不同阈值。漏网水帖留给推文内一击吞帖补充，误拦则在弹窗或管理台一键放行。',
  },
  {
    tag: '03 · 共享飞轮与食梦貘克制',
    title: '一人校验，多人复用',
    body: '同账号净命中 3 条水帖或经多人举报复核后才进公共黑名单；1 次人工放行即可降回单条级。取名「静貘」谐音「静默」，只做页面折叠，不改原生关注与拉黑关系。',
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
      detail: '粗糙但真实的一手排障记录；遇到引用水帖吐槽的正常发言，通过 choice 判别为 QUOTED_ONLY，只处理被引用目标。',
    },
  ],
}

export const ACCURACY_PILLARS: { step: string; title: string; body: string }[] = [
  {
    step: '01 · 离线标注与提示词微调',
    title: '样本外回放过关才上线',
    body: '从真实线上记录中抽取脱敏标注集，用仓库自带的离线评测工具反复校准提示词与阈值，将水帖识别精确率提升至 83.3%，大幅收敛误杀。',
  },
  {
    step: '02 · 数据飞轮与分歧复盘',
    title: '周期性回顾用户与模型的分歧',
    body: '系统会同时保留模型原始打分与你的「放行 / 一击吞帖」反馈。我们定期抽检两者不一致的样本，查清误判边界并迭代规则。',
  },
  {
    step: '03 · 持续跟进新一代模型',
    title: '同套基准评测，更稳才切换',
    body: '面对决策模型的版本迭代，我们会用同一批样本外数据集做线上与离线对照评测，确认新模型在精确率与延迟上都更可靠再逐步切换。',
  },
]

export const FAQ = [
  {
    q: '会把一个账号整个拉黑吗？',
    a: '不会。默认按单条推文判定。同一账号连续命中多条，或被多人屏蔽并经过复核，才会进入共享黑名单。',
  },
  {
    q: '误拦了怎么办？',
    a: '在扩展弹窗的「最近拦截」或管理台里点「放行」，只恢复这一条；点「信任账号」，恢复这个人的全部内容。',
  },
  {
    q: '只扫评论区吗？',
    a: '默认只扫评论区和引用，水帖最集中的地方。想连关注流一起过滤，在管理台「云端与模型」把范围改成「全部时间线与评论区」。',
  },
  {
    q: '支持哪些浏览器？',
    a: 'Chrome、Edge 和其他 Chromium 内核的浏览器，在电脑上的 x.com 生效。手机 App 里不生效。',
  },
  {
    q: '收费吗？',
    a: '免费。代码以 MIT 协议开源在 GitHub，界面支持简体和繁体中文。',
  },
]
