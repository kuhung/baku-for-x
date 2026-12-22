import { useEffect, useRef, useState } from 'react'

import AccuracySection from './components/AccuracySection'
import ArchitectureSection from './components/ArchitectureSection'
import ThreadDemo from './components/ThreadDemo'
import { ASSET, FAQ, LINKS, PRIVACY_FACTS, STAGES, VERSION } from './shared/content'
import { type Browser, detectBrowser, H2, InstallButton, OtherBrowserLink, Swap, TextLink } from './shared/ui'

type CopyState = 'idle' | 'done' | 'fallback'

function copyViaTextarea(text: string): boolean {
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '-9999px'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  textarea.setSelectionRange(0, text.length)
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  document.body.removeChild(textarea)
  return ok
}

export default function App() {
  const [browser, setBrowser] = useState<Browser>('chrome')
  const [copyState, setCopyState] = useState<CopyState>('idle')
  const copyTimer = useRef<number | undefined>(undefined)
  const fallbackInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const detected = detectBrowser()
    if (detected !== 'chrome') setBrowser(detected)
  }, [])

  useEffect(() => () => window.clearTimeout(copyTimer.current), [])

  useEffect(() => {
    if (copyState === 'fallback') {
      fallbackInputRef.current?.focus()
      fallbackInputRef.current?.select()
    }
  }, [copyState])

  async function copyLink() {
    let copied = false
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(LINKS.site)
        copied = true
      } catch {
        copied = false
      }
    }
    if (!copied) {
      copied = copyViaTextarea(LINKS.site)
    }
    window.clearTimeout(copyTimer.current)
    if (copied) {
      setCopyState('done')
      copyTimer.current = window.setTimeout(() => setCopyState('idle'), 3000)
    } else {
      setCopyState('fallback')
    }
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      {/* 顶栏：左品牌，中间导航，右 GitHub 开源入口 + 安装按钮 */}
      <header className="sticky top-0 z-30 bg-page/90 backdrop-blur-md">
        <div className="mx-auto flex h-18 max-w-[1240px] items-center justify-between gap-6 px-4 md:px-8">
          <a href="#top" className="flex shrink-0 items-center gap-2.5">
            <img src={ASSET.icon} alt="" width={32} height={32} className="h-8 w-8 rounded-[9px]" />
            <span className="text-[17px] font-bold">静貘 Baku</span>
          </a>
          <nav aria-label="主导航" className="hidden items-center gap-7 text-[15px] font-semibold text-ink-2 md:flex">
            <a href="#demo" className="hover:text-ink">
              怎么用
            </a>
            <a href="#how-it-works" className="hover:text-ink">
              原理
            </a>
            <a href="#accuracy" className="hover:text-ink">
              准确率
            </a>
            <a href="#privacy" className="hover:text-ink">
              隐私
            </a>
            <a href="#faq" className="hover:text-ink">
              常见问题
            </a>
          </nav>
          <div className="flex shrink-0 items-center gap-2.5">
            <a
              href={LINKS.github}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="查看 GitHub 开源仓库"
              title="MIT 开源代码 · GitHub"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-ink/8 px-3.5 text-[14px] font-semibold text-ink transition-colors hover:bg-ink/14"
            >
              <GitHubIcon size={17} />
              <span className="hidden sm:inline">GitHub 开源</span>
            </a>
            <span className="hidden md:block">
              <InstallButton browser={browser} size="sm" />
            </span>
          </div>
        </div>
      </header>

      <main id="top">
        {/* 首屏：开源身份声明 + 大标题 + 主安装入口 */}
        <section className="mx-auto max-w-[1240px] px-4 pt-12 pb-16 text-center md:px-8 md:pt-18 md:pb-24">
          <div className="mb-6 flex justify-center">
            <a
              href={LINKS.github}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-ink/7 px-4 py-1.5 text-[13px] font-semibold text-ink-2 transition-colors hover:bg-ink/12 hover:text-ink"
            >
              <GitHubIcon size={15} />
              <span>MIT 开源免费 · 源码公开可审计</span>
            </a>
          </div>
          <h1 className="text-[44px] leading-[1.04] font-semibold tracking-[-0.03em] md:text-[88px]">
            吞掉水帖，
            <br />
            评论区只留真话。
          </h1>
          <p className="mx-auto mt-6 max-w-[56em] text-[17px] leading-relaxed text-muted md:mt-8 md:text-[20px]">
            蓝 V 收益开放后，评论区涌入大量贴着原帖随声附和的 AI 水帖。静貘会在 X 网页端静默收起它们，只留真实讨论。
          </p>

          <div className="mt-9 hidden flex-col items-center gap-4 md:flex">
            <InstallButton browser={browser} />
            <span className="text-muted">
              <OtherBrowserLink browser={browser} />
            </span>
          </div>
          <div className="mt-8 flex flex-col items-center gap-3 md:hidden">
            <button
              type="button"
              onClick={copyLink}
              className="inline-flex h-13 items-center justify-center rounded-full bg-ink px-7 text-[16px] font-semibold text-page active:translate-y-px"
            >
              <Swap show={copyState === 'done' ? 'done' : 'idle'} items={{ idle: '复制链接，到电脑上安装', done: '已复制，到电脑上打开' }} />
            </button>
            {copyState === 'fallback' && (
              <input
                ref={fallbackInputRef}
                type="text"
                readOnly
                value={LINKS.site}
                aria-label="静貘官网链接"
                onFocus={(e) => e.currentTarget.select()}
                className="w-full max-w-[260px] rounded-full bg-pill px-4 py-2 text-center text-[13px] font-medium text-ink select-all"
              />
            )}
            <p className="text-[14px] text-muted">静貘只能装在电脑上的 Chrome 或 Edge 里</p>
          </div>
        </section>

        {/* 演示：霁青色带，左边开关和三步，右边 X 帖子页 */}
        <section id="demo" className="scroll-mt-16 bg-field">
          <div className="mx-auto max-w-[1240px] px-4 py-12 md:px-8 md:py-24">
            <div className="md:hidden">
              <ThreadDemo compact />
            </div>
            <div className="hidden md:block">
              <ThreadDemo />
            </div>
          </div>
        </section>

        {/* 直接展示插件源码渲染的弹窗与管理台，使用演示数据。 */}
        <section id="stages" className="mx-auto hidden max-w-[1240px] px-8 pt-32 pb-36 md:block">
          <div className="grid grid-cols-[360px_minmax(0,1fr)] items-start gap-20">
            <figure>
              <img src={ASSET.popup} alt="静貘深色弹窗：拦截统计、最近记录、放行与信任按钮" width={360} height={557} loading="lazy" className="w-full rounded-xl" />
              <figcaption className="mt-3 text-[13px] text-muted">实际插件界面 · 演示数据</figcaption>
            </figure>
            <div className="pt-4">
              <H2>每次拦截，<br />都能回头核对。</H2>
              <p className="mt-6 max-w-[30em] text-[18px] leading-relaxed text-muted">
                点开弹窗，查看本页和累计拦截。最近记录可以直接放行单条，或信任整个账号。
              </p>
              <p className="mt-8 text-[16px] font-semibold">五阶段进度仍然保留</p>
              <ol className="mt-4 flex flex-wrap gap-x-6 gap-y-4">
                {STAGES.map((s) => (
                  <li key={s.n}>
                    <p className="text-[18px] font-semibold">{s.name}</p>
                    <p className="mt-1 text-[14px] text-muted tabular-nums">{s.min} 条起</p>
                  </li>
                ))}
              </ol>
              <p className="mt-5 text-[15px] text-muted">统一使用简洁貘标识，按本机累计拦截数更新阶段与进度。</p>
            </div>
          </div>
          <figure className="mt-20">
            <img src={ASSET.dashboard} alt="静貘深色管理台：检索拦截记录、放行推文、信任与拉黑账号" width={1200} height={691} loading="lazy" className="w-full rounded-xl" />
            <figcaption className="mt-3 text-[13px] text-muted">管理台实际界面 · 演示数据</figcaption>
          </figure>
        </section>

        {/* 原理、技术框架与提示词准则 */}
        <ArchitectureSection />

        {/* 效果与准确率保障：浅霁青色带 */}
        <AccuracySection />

        {/* 隐私：深色色带，大标题 + 四条结论 */}
        <section id="privacy" className="hidden scroll-mt-16 bg-night text-night-ink md:block">
          <div className="mx-auto max-w-[1240px] px-8 py-32">
            <div className="flex items-end justify-between gap-12">
              <h2 className="text-[64px] leading-[1.05] font-semibold tracking-[-0.03em]">你的账号，它不碰。</h2>
              <p className="pb-3 text-[16px] text-night-muted">
                <TextLink href={LINKS.privacy}>阅读隐私政策</TextLink>
              </p>
            </div>
            <div className="mt-20 grid grid-cols-2 gap-x-20 gap-y-16">
              {PRIVACY_FACTS.map((f) => (
                <div key={f.title}>
                  <h3 className="text-[24px] font-semibold">{f.title}</h3>
                  <p className="mt-3 max-w-[30em] text-[16px] leading-relaxed text-pretty text-night-muted">
                    {f.body}
                    {f.link && (
                      <>
                        {' '}
                        <TextLink href={f.link.href} className="text-night-ink">
                          {f.link.label}
                        </TextLink>
                      </>
                    )}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 常见问题：左标题，右边问答全部展开 */}
        <section
          id="faq"
          className="mx-auto hidden max-w-[1240px] scroll-mt-16 px-8 pt-32 pb-36 md:grid md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:gap-20"
        >
          <div>
            <H2>常见问题</H2>
            <p className="mt-5 max-w-[21em] text-[16px] leading-relaxed text-muted">
              没找到答案，写信到 <TextLink href={`mailto:${LINKS.email}`}>{LINKS.email}</TextLink>，或在{' '}
              <TextLink href={LINKS.github}>GitHub</TextLink> 提 issue。
            </p>
          </div>
          <dl className="flex flex-col gap-11 pt-3">
            {FAQ.map((f) => (
              <div key={f.q}>
                <dt className="text-[21px] font-semibold">{f.q}</dt>
                <dd className="mt-2.5 text-[16px] leading-relaxed text-pretty text-muted">{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      {/* 收尾与页脚：霁青色带 */}
      <footer className="bg-field">
        <div className="mx-auto hidden max-w-[1240px] flex-col items-center px-8 pt-28 pb-24 text-center md:flex">
          <h2 className="text-[64px] leading-[1.1] font-semibold tracking-[-0.03em]">
            装上静貘，
            <br />
            评论区就安静了。
          </h2>
          <p className="mt-5 max-w-[38em] text-[18px] leading-relaxed text-field-muted">
            多一位用户加入，公共名单就多一份真实校准信号。免费开源，装上就能一起把中文与英文评论区清理干净。
          </p>
          <div className="mt-10">
            <InstallButton browser={browser} tone="pill" />
          </div>
          <span className="mt-4 text-field-muted">
            <OtherBrowserLink browser={browser} />
          </span>
        </div>
        <div className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-10 pb-10 text-[14px] text-field-muted md:flex-row md:items-center md:justify-between md:px-8 md:pt-0">
          <p className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span className="font-semibold text-ink">静貘 Baku {VERSION}</span>
            <span>MIT 开源</span>
            <span>与 X / Twitter 无隶属关系</span>
          </p>
          <nav aria-label="页脚链接" className="hidden items-center gap-6 font-semibold md:flex">
            <a href={LINKS.chrome} target="_blank" rel="noopener noreferrer" className="hover:text-ink">
              Chrome 应用商店
            </a>
            <a href={LINKS.edge} target="_blank" rel="noopener noreferrer" className="hover:text-ink">
              Edge 扩展商店
            </a>
            <a href={LINKS.github} target="_blank" rel="noopener noreferrer" className="hover:text-ink">
              GitHub
            </a>
            <a href={LINKS.privacy} target="_blank" rel="noopener noreferrer" className="hover:text-ink">
              隐私政策
            </a>
            <a href={`mailto:${LINKS.email}`} className="hover:text-ink">
              联系
            </a>
          </nav>
        </div>
      </footer>
    </div>
  )
}

function GitHubIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  )
}
