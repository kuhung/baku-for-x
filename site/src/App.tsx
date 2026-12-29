import { useEffect, useRef, useState } from 'react'

import AccuracySection from './components/AccuracySection'
import ArchitectureSection from './components/ArchitectureSection'
import ThreadDemo from './components/ThreadDemo'
import { ASSET, FAQ, LINKS, PRIVACY_FACTS, VERSION } from './shared/content'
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
    <div className="min-h-screen overflow-x-clip bg-page text-ink">
      {/* 顶栏：左品牌，中间导航，右 GitHub 开源入口 + 安装按钮 */}
      <header className="sticky top-0 z-30 border-b border-rule bg-page/90 backdrop-blur-md">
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
        <nav aria-label="移动端导航" className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-5 gap-y-1 border-t border-rule/70 px-4 py-2 text-[13px] font-semibold text-ink-2 md:hidden">
          <a href="#demo" className="hover:text-ink">怎么用</a>
          <a href="#surfaces" className="hover:text-ink">界面</a>
          <a href="#how-it-works" className="hover:text-ink">原理</a>
          <a href="#privacy" className="hover:text-ink">隐私</a>
          <a href="#faq" className="hover:text-ink">常见问题</a>
        </nav>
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
          <h1 className="text-[36px] leading-[1.06] font-semibold tracking-[-0.03em] sm:text-[44px] md:text-[88px]">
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
            <div className="grid min-h-10 w-full place-items-center">
              {copyState === 'fallback' ? (
                <input
                  ref={fallbackInputRef}
                  type="text"
                  readOnly
                  value={LINKS.site}
                  aria-label="静貘官网链接"
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full max-w-[260px] rounded-full bg-pill px-4 py-2 text-center text-[13px] font-medium text-ink select-all"
                />
              ) : (
                <p className="text-[14px] text-muted">支持电脑版 Chrome 和 Edge</p>
              )}
            </div>
          </div>
        </section>

        {/* 演示：白底分区，左边开关和三步，右边 X 帖子页 */}
        <section id="demo" className="scroll-mt-32 md:scroll-mt-20 border-y border-rule bg-field">
          <div className="mx-auto max-w-[1240px] px-4 py-12 md:px-8 md:py-24">
            <ThreadDemo />
          </div>
        </section>

        {/* 直接展示插件源码渲染的弹窗与管理台，使用演示数据。 */}
        <section id="surfaces" className="scroll-mt-32 md:scroll-mt-20 mx-auto max-w-[1240px] px-4 pt-16 pb-20 md:px-8 md:pt-28 md:pb-32">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-20">
            <figure className="mx-auto w-full max-w-[360px]">
              <img
                src={ASSET.popup}
                alt="静貘浅色弹窗：本页过滤状态、三态小貘与最近 3 条一键放行"
                width={360}
                height={520}
                loading="lazy"
                className="w-full rounded-xl border border-rule bg-field"
              />
              <figcaption className="mt-3 text-[13px] text-muted">实际插件弹窗 · 演示数据</figcaption>
            </figure>
            <div className="pt-2 md:pt-4">
              <H2>
                看得懂状态，
                <br />
                找得回原文。
              </H2>
              <p className="mt-6 max-w-[32em] text-[17px] leading-relaxed text-muted md:text-[18px]">
                点开弹窗，直接看到当前页面是在检查、零命中还是已收起多少条水帖；最近 3 条拦截就地一键放行或信任账号，无需翻找记录。
              </p>
              <ul className="mt-8 grid gap-5 sm:grid-cols-3">
                <li className="border-t border-rule pt-4">
                  <p className="text-[15px] font-semibold text-ink">三态清晰可见</p>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-muted">区分正在守候、已暂停与云端异常，本地名单始终可用。</p>
                </li>
                <li className="border-t border-rule pt-4">
                  <p className="text-[15px] font-semibold text-ink">最近记录主找回</p>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-muted">管理台保留完整拦截检索与黑白名单导入导出。</p>
                </li>
                <li className="border-t border-rule pt-4">
                  <p className="text-[15px] font-semibold text-ink">设置渐进披露</p>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-muted">自建后端与个人密钥默认折叠，装上即可直接使用。</p>
                </li>
              </ul>
            </div>
          </div>
          <figure className="mt-14 md:mt-20">
            <a href={ASSET.dashboard} target="_blank" rel="noopener noreferrer" className="block">
              <img
                src={ASSET.dashboard}
                alt="静貘浅色管理台：最近拦截记录检索、账号黑白名单与过滤设置"
                width={1200}
                height={740}
                loading="lazy"
                className="w-full rounded-xl border border-rule bg-field"
              />
            </a>
            <figcaption className="mt-3 text-[13px] text-muted">管理台实际界面 · 演示数据（点击可查看大图）</figcaption>
          </figure>
        </section>

        {/* 原理、技术框架与提示词准则 */}
        <ArchitectureSection />

        {/* 效果与准确率保障 */}
        <AccuracySection />

        {/* 隐私：中性深色色带，大标题 + 四条结论 */}
        <section id="privacy" className="scroll-mt-32 md:scroll-mt-20 bg-night text-night-ink">
          <div className="mx-auto max-w-[1240px] px-4 py-16 md:px-8 md:py-28">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-12">
              <h2 className="text-[36px] leading-[1.08] font-semibold tracking-[-0.03em] md:text-[64px]">你的账号，它不碰。</h2>
              <p className="text-[16px] text-night-muted md:pb-3">
                <TextLink href={LINKS.privacy}>阅读隐私政策</TextLink>
              </p>
            </div>
            <div className="mt-12 grid gap-10 md:mt-20 md:grid-cols-2 md:gap-x-20 md:gap-y-16">
              {PRIVACY_FACTS.map((f) => (
                <div key={f.title}>
                  <h3 className="text-[20px] font-semibold md:text-[24px]">{f.title}</h3>
                  <p className="mt-3 max-w-[30em] text-[15px] leading-relaxed text-pretty text-night-muted md:text-[16px]">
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
          className="mx-auto max-w-[1240px] scroll-mt-32 md:scroll-mt-20 px-4 py-16 md:grid md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] md:gap-20 md:px-8 md:pt-28 md:pb-32"
        >
          <div>
            <H2>常见问题</H2>
            <p className="mt-5 max-w-[21em] text-[16px] leading-relaxed text-muted">
              没找到答案，写信到 <TextLink href={`mailto:${LINKS.email}`}>{LINKS.email}</TextLink>，或在{' '}
              <TextLink href={LINKS.github}>GitHub</TextLink> 提 issue。
            </p>
          </div>
          <dl className="mt-10 flex flex-col gap-9 md:mt-0 md:gap-11 md:pt-3">
            {FAQ.map((f) => (
              <div key={f.q}>
                <dt className="text-[19px] font-semibold md:text-[21px]">{f.q}</dt>
                <dd className="mt-2.5 text-[15px] leading-relaxed text-pretty text-muted md:text-[16px]">{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      {/* 收尾与页脚：白底分区 */}
      <footer className="border-t border-rule bg-field">
        <div className="mx-auto flex max-w-[1240px] flex-col items-center px-4 pt-16 pb-12 text-center md:px-8 md:pt-24 md:pb-20">
          <h2 className="text-[36px] leading-[1.1] font-semibold tracking-[-0.03em] md:text-[64px]">
            免费安装静貘
          </h2>
          <div className="mt-8 hidden md:block">
            <InstallButton browser={browser} tone="ink" />
          </div>
          <span className="mt-4 hidden text-field-muted md:inline">
            <OtherBrowserLink browser={browser} />
          </span>
          <div className="mt-8 flex flex-col items-center gap-3 md:hidden">
            <button
              type="button"
              onClick={copyLink}
              className="inline-flex h-12 items-center justify-center rounded-full bg-ink px-6 text-[15px] font-semibold text-page active:translate-y-px"
            >
              <Swap show={copyState === 'done' ? 'done' : 'idle'} items={{ idle: '复制链接，到电脑上安装', done: '已复制，到电脑上打开' }} />
            </button>
          </div>
        </div>
        <div className="mx-auto flex max-w-[1240px] flex-col gap-4 border-t border-rule px-4 py-8 text-[14px] text-field-muted md:flex-row md:items-center md:justify-between md:px-8">
          <p className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span className="font-semibold text-ink">静貘 Baku {VERSION}</span>
            <span>MIT 开源</span>
            <span>与 X / Twitter 无隶属关系</span>
          </p>
          <nav aria-label="页脚链接" className="flex flex-wrap items-center gap-x-6 gap-y-2 font-semibold">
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
