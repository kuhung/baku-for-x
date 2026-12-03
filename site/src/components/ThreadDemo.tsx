/**
 * 演示：X 网页端的帖子详情页（Dim 深蓝灰主题），交互照扩展源码 extension/src/content.js 与 content.css 的 Dim 样式。
 * - 自动收起：命中的回复直接隐藏；连续收起 5 条及以上，原地留一行折叠提示条。
 * - 一击吞帖：推文操作栏末尾的 19px 静貘图标；单击播 6 帧吞噬动画，推文收起，底部 Toast。
 * - 误拦放行：毛玻璃遮罩模式，推文压到 64px、内容模糊，上面「Slop @账号」+「展开」「不是 Slop」。
 * 放在首页的霁青色带里：左边「开启前 / 开启静貘」和三步，右边 X 页面（不画浏览器外框）。
 * 点击不跳：X 页面高度固定，变化都在里面；Toast 和菜单浮在上面；三步的说明一直都在，选中只换底色。
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  BadgeCheck,
  BarChart2,
  Bell,
  Bookmark,
  Heart,
  Home,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Search,
  Share,
  User,
} from 'lucide-react'

import { ASSET } from '../shared/content'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

type Step = 'auto' | 'eat' | 'allow'
type RowState = 'shown' | 'hidden' | 'masked' | 'expanded'

type Reply = {
  id: string
  name: string
  handle: string
  verified?: boolean
  avatar: string
  time: string
  text: string
  /** 静貘自动判为 Slop 的 */
  slop?: boolean
  /** 漏网的：自动判别没拦，演示「一击吞帖」用 */
  leak?: boolean
  stats: [string, string, string, string]
}

type Toast = {
  key: number
  text: string
  actions: { label: string; primary?: boolean; run: () => void }[]
}

export default function ThreadDemo({ compact = false }: { compact?: boolean }) {
  const [enabled, setEnabled] = useState(true)
  const [step, setStep] = useState<Step>('auto')
  const [eaten, setEaten] = useState<Set<string>>(new Set())
  const [eating, setEating] = useState<string | null>(null)
  const [allowed, setAllowed] = useState<Set<string>>(new Set())
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [menuUp, setMenuUp] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)
  const scroller = useRef<HTMLDivElement>(null)

  const mode = step === 'allow' ? 'mask' : 'hide'

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  useEffect(() => {
    if (menuFor === null) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuFor(null)
    }
    function onPointerDown(e: PointerEvent) {
      const target = e.target as HTMLElement | null
      if (!target) return
      if (target.closest('[data-allow-menu]') || target.closest('[data-allow-trigger]')) return
      setMenuFor(null)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown)
    }
  }, [menuFor])

  // X 页面只有一屏高：打开时滚到正文，切到哪一步就滚到那一步要看的推文（只滚页面内部，官网不动）
  useIsomorphicLayoutEffect(() => {
    const box = scroller.current
    if (!box) return
    const target = { auto: 'post-text', eat: 'row-sarah', allow: 'row-alex' }[step]
    const el = box.querySelector<HTMLElement>(`[data-anchor="${target}"]`)
    if (el) box.scrollTo({ top: Math.max(0, el.offsetTop - 58), behavior: step === 'auto' ? 'auto' : 'smooth' })
  }, [step])

  function showToast(t: Omit<Toast, 'key'>) {
    window.clearTimeout(toastTimer.current)
    setToast({ ...t, key: Date.now() })
    toastTimer.current = window.setTimeout(() => setToast(null), 5000)
  }

  const add = (set: Set<string>, ids: string[]) => {
    const next = new Set(set)
    ids.forEach((id) => next.add(id))
    return next
  }
  const remove = (set: Set<string>, id: string) => {
    const next = new Set(set)
    next.delete(id)
    return next
  }

  function eat(r: Reply) {
    if (!enabled || eating) return
    setEating(r.id)
    window.setTimeout(() => {
      setEating(null)
      setEaten((s) => add(s, [r.id]))
      showToast({
        text: '已吞掉这条',
        actions: [
          {
            label: `拉黑 @${r.handle}`,
            primary: true,
            run: () => showToast({ text: `已拉黑 @${r.handle}`, actions: [{ label: '撤销', run: () => setToast(null) }] }),
          },
          {
            label: '撤销',
            run: () => {
              setEaten((s) => remove(s, r.id))
              setToast(null)
            },
          },
        ],
      })
    }, 560)
  }

  function allow(r: Reply, trust: boolean) {
    setMenuFor(null)
    setAllowed((s) => add(s, [r.id]))
    showToast({
      text: trust ? `已信任 @${r.handle}` : '已放行此条推文',
      actions: [
        {
          label: '撤销',
          run: () => {
            setAllowed((s) => remove(s, r.id))
            setToast(null)
          },
        },
      ],
    })
  }

  function stateOf(r: Reply): RowState {
    if (!enabled) return 'shown'
    if (eaten.has(r.id)) return 'hidden'
    if (!r.slop || allowed.has(r.id)) return 'shown'
    if (mode === 'hide' && !revealed.has(r.id)) return 'hidden'
    return expanded.has(r.id) ? 'expanded' : 'masked'
  }

  const states = REPLIES.map(stateOf)
  const count = states.filter((s) => s !== 'shown').length

  // 连续收起 5 条及以上：在这一串的末尾留一行折叠提示
  const streakEnds = new Map<number, string[]>()
  let run: string[] = []
  REPLIES.forEach((r, i) => {
    if (states[i] === 'hidden') run.push(r.id)
    if (states[i] !== 'hidden' || i === REPLIES.length - 1) {
      const end = states[i] === 'hidden' ? i : i - 1
      if (run.length >= 5) streakEnds.set(end, run)
      run = []
    }
  })

  function pickStep(s: Step) {
    setStep(s)
    setEnabled(true)
    setMenuFor(null)
    setExpanded(new Set())
    setRevealed(new Set())
  }

  /* 开启前 / 开启静貘：胶囊分段控件，选中的是白底 */
  const toggle = (
    <div role="radiogroup" aria-label="静貘开关" className="inline-flex rounded-full bg-ink/10 p-1">
      {[
        { on: false, label: '开启前' },
        { on: true, label: '开启静貘' },
      ].map((o) => {
        const active = enabled === o.on
        return (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setEnabled(o.on)}
            className={`h-10 rounded-full px-5 text-[15px] font-semibold transition-colors ${
              active ? 'bg-pill text-ink' : 'text-field-muted hover:text-ink'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )

  /* 工具栏图标：左上角纯黑安全区里的亮霁青计数，关闭时灰掉 */
  const toolbar = (
    <p role="status" className="flex items-center gap-3 text-[15px] font-semibold text-field-muted">
      <span className="tabular-nums">本页已收起 {count} 条</span>
      <span className="relative h-8 w-8 shrink-0">
        <img
          src={ASSET.icon}
          alt="静貘工具栏图标"
          width={32}
          height={32}
          className={`h-8 w-8 rounded-[8px] transition-opacity ${enabled ? '' : 'opacity-50 grayscale'}`}
        />
        <span
          aria-hidden
          className={`absolute top-[1px] left-[3px] font-mono text-[11px] leading-none font-bold text-glow transition-opacity ${
            count > 0 ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {count}
        </span>
      </span>
    </p>
  )

  const xPage = (
    <div className={`relative overflow-hidden rounded-[20px] bg-x-bg font-x text-x-ink shadow-2xl ${compact ? 'h-[460px]' : 'h-[580px]'}`}>
      <div className="flex h-full">
        {/* X 左侧图标栏 */}
        <nav aria-hidden className="hidden w-[60px] shrink-0 flex-col items-center gap-5 pt-4 sm:flex">
          <Home size={22} />
          <Search size={22} />
          <Bell size={22} />
          <Mail size={22} />
          <Bookmark size={22} />
          <User size={22} />
        </nav>

        <div ref={scroller} data-scroller className="relative h-full min-w-0 flex-1 overflow-y-auto border-x-line pb-40 sm:border-l">
          {/* 顶栏 */}
          <div className="sticky top-0 z-[1] flex h-[50px] items-center gap-6 bg-x-bg/85 px-4 backdrop-blur">
            <ArrowLeft size={19} />
            <span className="text-[19px] font-bold">帖子</span>
          </div>

          <MainPost />

          {/* 回复框 */}
          <div className="flex items-center gap-3 border-b border-x-line px-4 py-3">
            <Avatar label="我" className="bg-x-me" />
            <span className="flex-1 text-[17px] text-x-dim">发布你的回复</span>
            <span className="rounded-full bg-x-chip/50 px-4 py-1.5 text-[14px] font-bold text-x-chip-ink">回复</span>
          </div>

          {REPLIES.map((r, i) => (
            <React.Fragment key={r.id}>
              <ReplyRow
                reply={r}
                state={states[i]}
                eating={eating === r.id}
                enabled={enabled}
                hint={step === 'eat' && enabled && !!r.leak && !eaten.has(r.id)}
                menuOpen={menuFor === r.id}
                menuUp={menuUp}
                onEat={() => eat(r)}
                onExpand={() => setExpanded((s) => add(s, [r.id]))}
                onMask={() => setExpanded((s) => remove(s, r.id))}
                onMenu={(up) => {
                  setMenuUp(up)
                  setMenuFor((m) => (m === r.id ? null : r.id))
                }}
                onAllow={(trust) => allow(r, trust)}
              />
              {streakEnds.has(i) && (
                <div className="flex min-h-9 items-center justify-between gap-3 border-b border-x-line px-4 py-2 text-[12px] text-x-dim">
                  <span className="truncate">静貘已静默收起 {streakEnds.get(i)!.length} 条 Slop 回复</span>
                  <XBtn onClick={() => setRevealed((s) => add(s, streakEnds.get(i)!))}>临时切换遮罩查看</XBtn>
                </div>
              )}
            </React.Fragment>
          ))}
        </div>
      </div>

      {toast && (
        <div
          key={toast.key}
          role="status"
          className="toast-in absolute bottom-5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-3 rounded-[10px] border border-x-ink/20 bg-x-toast py-2 pr-3 pl-2 text-[13px] font-medium whitespace-nowrap text-x-toast-ink shadow-lg"
        >
          <img src={ASSET.toastMunch} alt="" width={28} height={28} className="h-7 w-7" />
          <span>{toast.text}</span>
          <span className="flex items-center gap-1.5">
            {toast.actions.map((a) => (
              <button
                key={a.label}
                type="button"
                onClick={a.run}
                className={`rounded-[6px] border px-2 py-0.5 text-[12px] transition-colors ${
                  a.primary
                    ? 'border-x-mint/70 bg-x-mint/15 text-x-mint-ink hover:bg-x-mint/25'
                    : 'border-x-ink/35 hover:bg-x-ink/15'
                }`}
              >
                {a.label}
              </button>
            ))}
          </span>
        </div>
      )}
    </div>
  )

  if (compact) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          {toggle}
          {toolbar}
        </div>
        {xPage}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-center gap-16">
      <div>
        <h2 className="text-[42px] leading-[1.12] font-semibold tracking-[-0.02em]">拨一下，水帖就没了。</h2>
        <div className="mt-8">{toggle}</div>
        <ol className="mt-8 flex flex-col gap-1.5">
          {STEPS.map((s) => {
            const active = s.id === step
            return (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => pickStep(s.id)}
                  className={`w-full rounded-[20px] px-5 py-4 text-left transition-colors ${
                    active ? 'bg-pill' : 'hover:bg-pill/35'
                  }`}
                >
                  <span className="block text-[20px] font-semibold text-ink">{s.title}</span>
                  <span className={`mt-1 block text-[15px] leading-relaxed text-pretty ${active ? 'text-muted' : 'text-field-muted'}`}>
                    {s.body}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>

      <div className="min-w-0">
        <div className="mb-4 flex justify-end">{toolbar}</div>
        {xPage}
      </div>
    </div>
  )
}

function MainPost() {
  return (
    <article className="border-b border-x-line px-4 pt-3">
      <div className="flex items-center gap-3">
        <Avatar label="林" className="bg-x-blue" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="flex items-center gap-1 text-[15px] font-bold">
            林一｜独立开发
            <Verified />
          </p>
          <p className="text-[15px] text-x-dim">@indie_lin</p>
        </div>
        <span className="rounded-full bg-x-chip px-4 py-1.5 text-[14px] font-bold text-x-chip-ink">关注</span>
        <MoreHorizontal size={18} className="text-x-dim" />
      </div>
      <p data-anchor="post-text" className="mt-3 text-[17px] leading-[1.45]">
        做独立开发第三年，这个月 MRR 第一次过了 1 万美元。没有融资，没有团队，一个人写代码、做设计、回邮件。说几个真实的体会：
      </p>
      <p className="mt-3 pb-3 text-[15px] text-x-dim">
        下午 3:12 · 2026年12月2日 · <span className="font-bold text-x-ink">18.6万</span> 查看
      </p>
      <div className="flex h-12 items-center justify-between border-t border-x-line px-1 text-[13px] text-x-dim">
        <Stat icon={<MessageCircle size={19} />} n="286" />
        <Stat icon={<Repeat2 size={20} />} n="1,204" />
        <Stat icon={<Heart size={19} />} n="5,831" />
        <Stat icon={<Bookmark size={19} />} n="2,310" />
        <Share size={19} />
      </div>
    </article>
  )
}

function ReplyRow({
  reply,
  state,
  eating,
  enabled,
  hint,
  menuOpen,
  menuUp,
  onEat,
  onExpand,
  onMask,
  onMenu,
  onAllow,
}: {
  reply: Reply
  state: RowState
  eating: boolean
  enabled: boolean
  hint: boolean
  menuOpen: boolean
  menuUp: boolean
  onEat: () => void
  onExpand: () => void
  onMask: () => void
  onMenu: (up: boolean) => void
  onAllow: (trust: boolean) => void
}) {
  const hidden = state === 'hidden'
  const masked = state === 'masked'
  const articleRef = useRef<HTMLElement>(null)
  // 菜单朝 X 页面里空间大的一侧弹出，不被顶栏或底边裁掉
  const openMenu = () => {
    const el = articleRef.current
    const box = el?.closest('[data-scroller]')?.getBoundingClientRect()
    const rect = el?.getBoundingClientRect()
    onMenu(!!box && !!rect && rect.top - box.top > box.height / 2)
  }
  return (
    <div
      data-anchor={`row-${reply.id}`}
      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
        hidden ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'
      }`}
    >
      <div className={`min-h-0 ${menuOpen ? 'overflow-visible' : 'overflow-hidden'}`}>
        <article
          ref={articleRef}
          className={`relative border-b border-x-line transition-colors hover:bg-x-hover ${masked ? 'h-16' : ''} ${
            menuOpen ? 'z-10' : ''
          }`}
        >
          <div className={`flex gap-3 px-4 pt-3 ${masked ? 'pointer-events-none opacity-[0.18] blur-[7px] select-none' : ''}`}>
            <Avatar label={reply.avatar} className={AVATAR_BG[reply.id]} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 text-[15px] leading-5">
                <span className="truncate font-bold">{reply.name}</span>
                {reply.verified && <Verified />}
                <span className="truncate text-x-dim">
                  @{reply.handle} · {reply.time}
                </span>
                <MoreHorizontal size={17} className="ml-auto shrink-0 text-x-dim" />
              </p>
              <p className="mt-0.5 text-[15px] leading-5 whitespace-pre-line">{reply.text}</p>

              {/* 操作栏：X 原生四组 + 书签分享，静貘图标插在最后 */}
              <div className="mt-1 flex h-9 items-center text-[13px] text-x-dim">
                <span className="flex max-w-[400px] flex-1 items-center justify-between pr-4">
                  <Stat icon={<MessageCircle size={17} />} n={reply.stats[0]} />
                  <Stat icon={<Repeat2 size={18} />} n={reply.stats[1]} />
                  <Stat icon={<Heart size={17} />} n={reply.stats[2]} />
                  <Stat icon={<BarChart2 size={17} />} n={reply.stats[3]} />
                </span>
                <span className="flex items-center gap-3">
                  <Bookmark size={17} className="hidden sm:block" />
                  <Share size={17} className="hidden sm:block" />
                  {state === 'expanded' ? (
                    <span className="flex items-center gap-2">
                      <XBtn onClick={onMask}>遮罩</XBtn>
                      <XBtn allowTrigger onClick={openMenu}>
                        不是 Slop
                      </XBtn>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={onEat}
                      disabled={!enabled}
                      title="喂给静貘：单击吞掉这条，右键更多选项"
                      className={`group relative -mr-1.5 flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-x-mint/12 disabled:cursor-not-allowed disabled:opacity-40 ${
                        hint ? 'bg-x-mint/12 ring-2 ring-x-mint/35' : ''
                      }`}
                    >
                      <img src={ASSET.trigger} alt="静貘" width={19} height={19} className="h-[19px] w-[19px] group-hover:hidden" />
                      <img src={ASSET.triggerAlert} alt="" width={19} height={19} className="hidden h-[19px] w-[19px] group-hover:block" />
                    </button>
                  )}
                </span>
              </div>
            </div>
          </div>

          {eating && (
            <div className="pointer-events-none absolute right-2 bottom-0 flex items-center">
              <span className="relative h-8 w-16">
                <i className="sparkle" style={{ left: 2, top: 6, animationDelay: '20ms' }} />
                <i className="sparkle" style={{ left: 16, top: 18, width: 7, height: 7, animationDelay: '70ms' }} />
                <i className="sparkle" style={{ left: 30, top: 8, animationDelay: '110ms' }} />
              </span>
              <span className="baku-eat" style={{ backgroundImage: `url(${ASSET.eatSprite})` }} />
            </div>
          )}

          {masked && (
            <div
              onClick={onExpand}
              className="absolute inset-0 flex cursor-pointer items-center justify-between gap-3 bg-x-bg/85 px-4 text-[12px] text-x-dim backdrop-blur-[4px]"
            >
              <span className="flex min-w-0 items-center gap-2 font-medium whitespace-nowrap">
                <span className="font-semibold text-x-ink">Slop</span>
                <span className="truncate">@{reply.handle}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2" onClick={(e) => e.stopPropagation()}>
                <XBtn onClick={onExpand}>展开</XBtn>
                <XBtn allowTrigger onClick={openMenu}>
                  不是 Slop
                </XBtn>
              </span>
            </div>
          )}

          {menuOpen && (
            <div
              data-allow-menu
              className={`absolute right-4 z-20 w-[232px] rounded-xl bg-x-bg py-1.5 text-x-ink shadow-xl ring-1 ring-x-ink/10 ${
                menuUp ? 'bottom-[calc(100%-8px)]' : 'top-[calc(100%-8px)]'
              }`}
            >
              <p className="px-4 pt-1.5 pb-1 text-[12px] text-x-dim">放行这条或信任该账号</p>
              <MenuItem title="仅这条" body="只放行这一条推文" onClick={() => onAllow(false)} />
              <MenuItem title={`信任账号 @${reply.handle}`} body="加入白名单，不再拦截该账号" onClick={() => onAllow(true)} />
            </div>
          )}
        </article>
      </div>
    </div>
  )
}

function Avatar({ label, className }: { label: string; className: string }) {
  return (
    <span
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[15px] font-bold text-x-toast-ink ${className}`}
    >
      {label}
    </span>
  )
}

function Verified() {
  return <BadgeCheck size={17} className="shrink-0 fill-x-blue text-x-ink" strokeWidth={2.4} aria-label="已认证" />
}

function Stat({ icon, n }: { icon: React.ReactNode; n: string }) {
  return (
    <span className="flex items-center gap-1">
      {icon}
      {n && <span>{n}</span>}
    </span>
  )
}

/** 扩展注入到 X 页面里的小按钮（content.css 的 .antislop-btn，Dim 主题） */
function XBtn({
  children,
  onClick,
  allowTrigger = false,
}: {
  children: React.ReactNode
  onClick: () => void
  allowTrigger?: boolean
}) {
  return (
    <button
      type="button"
      data-allow-trigger={allowTrigger ? 'true' : undefined}
      onClick={onClick}
      className="rounded-full border border-x-dim/30 bg-x-dim/15 px-3 py-1 text-[12px] leading-4 font-medium whitespace-nowrap text-x-pill-ink transition-colors hover:bg-x-ink/10 hover:text-x-ink"
    >
      {children}
    </button>
  )
}

function MenuItem({ title, body, onClick }: { title: string; body: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="block w-full px-4 py-2 text-left hover:bg-x-ink/[0.09]">
      <span className="block text-[14px] font-bold">{title}</span>
      <span className="block text-[12px] text-x-dim">{body}</span>
    </button>
  )
}

const STEPS: { id: Step; title: string; body: string }[] = [
  { id: 'auto', title: '自动收起', body: '水帖直接消失，连着收起 5 条以上会留一行提示。点「开启前」看看原来的样子。' },
  { id: 'eat', title: '一击吞帖', body: '漏网的，点推文右下角的静貘图标吞掉，5 秒内可以撤销。' },
  { id: 'allow', title: '误拦放行', body: '想核对时换成毛玻璃遮罩。点「不是 Slop」，只放行这一条，或信任整个账号。' },
]

// 典型的三类水帖：AI 模板回复、复制式捧场、推广引流（含蓝标批量号）
const REPLIES: Reply[] = [
  {
    id: 'zhan',
    name: '阿湛',
    handle: 'zhan_builds',
    avatar: '湛',
    time: '2小时',
    text: '恭喜！想问下前 100 个付费用户主要是从哪来的？',
    stats: ['3', '', '41', '2,876'],
  },
  {
    id: 'alex',
    name: 'Alex Carter',
    handle: 'alexgrowth_ai',
    verified: true,
    avatar: 'A',
    time: '2小时',
    text: 'Congratulations on this incredible milestone! 🎉 Your journey is a testament to the power of persistence. Keep building! 🚀',
    slop: true,
    stats: ['', '', '2', '913'],
  },
  {
    id: 'mindset',
    name: '思维进化论',
    handle: 'mindset_up2025',
    verified: true,
    avatar: '思',
    time: '2小时',
    text: '太励志了！您的经历完美诠释了坚持的力量。独立开发的道路虽然艰辛，但每一步都算数。期待您更多的分享！🙌',
    slop: true,
    stats: ['', '', '1', '788'],
  },
  {
    id: 'ganhuo',
    name: '每日干货',
    handle: 'daily_ganhuo88',
    avatar: '干',
    time: '1小时',
    text: '一个人，三年，月入一万美元，没有融资没有团队。这才是真正的独立开发，建议所有人收藏。',
    slop: true,
    stats: ['', '', '3', '1,042'],
  },
  {
    id: 'fuye',
    name: '副业搞钱指南',
    handle: 'fuye_money_hub',
    verified: true,
    avatar: '副',
    time: '1小时',
    text: '想复制这条路的看过来，我整理了 50 个能赚美元的独立开发项目，评论区扣 1，私信免费发 👇',
    slop: true,
    stats: ['12', '', '6', '1,530'],
  },
  {
    id: 'drop',
    name: 'BuildDrop',
    handle: 'builddrop_xyz',
    verified: true,
    avatar: 'B',
    time: '58分钟',
    text: '🎁 $BUILD airdrop is LIVE for indie hackers. Claim yours before the snapshot 👉 build-drop.xyz',
    slop: true,
    stats: ['', '', '', '604'],
  },
  {
    id: 'mia',
    name: 'Mia',
    handle: 'mia_makes',
    avatar: 'M',
    time: '41分钟',
    text: '第三年才破万太真实了，我第二年还在 2k 徘徊。共勉',
    stats: ['1', '', '18', '1,377'],
  },
  {
    id: 'sarah',
    name: 'Sarah Mitchell',
    handle: 'sarahm_insights',
    verified: true,
    avatar: 'S',
    time: '30分钟',
    text: 'This is so inspiring! What was the biggest challenge you faced along the way? 🤔',
    leak: true,
    stats: ['', '', '1', '402'],
  },
  {
    id: 'zhou',
    name: '老周',
    handle: 'zhou_ops',
    avatar: '周',
    time: '12分钟',
    text: '同样一个人做 SaaS，「回邮件」这条太真实了，客服比写代码还耗时间。',
    stats: ['', '', '9', '655'],
  },
]

const AVATAR_BG: Record<string, string> = {
  zhan: 'bg-av-zhan',
  alex: 'bg-av-alex',
  mindset: 'bg-av-mindset',
  ganhuo: 'bg-av-ganhuo',
  fuye: 'bg-av-fuye',
  drop: 'bg-av-drop',
  mia: 'bg-av-mia',
  sarah: 'bg-av-sarah',
  zhou: 'bg-av-zhou',
}
