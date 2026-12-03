/**
 * 共用基础组件与浏览器识别：
 * - 区块之间只靠浅霁青、霁青、深色色带区分，不画装饰线或卡片框。
 * - 胶囊按钮分深色实心（ink）与浅底白胶囊（pill）两种色调。
 * - 会变的按钮文案用 Swap 叠放在同一格内，按最长候选占位防止抖动。
 */
import React from 'react'
import { Chrome } from 'lucide-react'

import { LINKS } from './content'

export type Browser = 'chrome' | 'edge'

export function detectBrowser(ua?: string): Browser {
  const source = ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  return /\bEdg(e|A|iOS)?\//i.test(source) ? 'edge' : 'chrome'
}

/** 所有候选叠在同一个 grid 格子里，只显示 show 指定的那个，尺寸按最大的候选。 */
export function Swap({
  show,
  items,
  className = '',
}: {
  show: string
  items: Record<string, React.ReactNode>
  className?: string
}) {
  return (
    <span className={`inline-grid ${className}`}>
      {Object.entries(items).map(([key, node]) => (
        <span
          key={key}
          aria-hidden={key !== show}
          className={`col-start-1 row-start-1 ${key === show ? '' : 'invisible'}`}
        >
          {node}
        </span>
      ))}
    </span>
  )
}

function EdgeIcon({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M21 12a9 9 0 1 1-3.3-7" />
      <path d="M3.6 9.5c2.1-3.1 6-4.2 9.4-3.1 3.7 1.2 5.9 4.9 5 8.6" />
      <path d="M12 12a3.5 3.5 0 1 0 3.5 3.5c0-1.9-1.6-3.5-3.5-3.5Z" />
      <path d="M9 17.6c2.6 2 6.4 1.8 8.7-.5" />
    </svg>
  )
}

const BUTTON_TONE = {
  ink: 'bg-ink text-page hover:bg-ink-2',
  pill: 'bg-pill text-ink hover:bg-page',
}

/** 主安装按钮：按访客的浏览器只显示一个；另一个浏览器放在下面一行文字里。 */
export function InstallButton({
  browser,
  tone = 'ink',
  size = 'lg',
}: {
  browser: Browser
  tone?: keyof typeof BUTTON_TONE
  size?: 'lg' | 'sm'
}) {
  const label = browser === 'edge' ? '添加到 Edge' : '添加到 Chrome'
  const pad = size === 'lg' ? 'h-13 gap-2.5 pr-7 pl-5 text-[16px]' : 'h-10 gap-2 pr-4.5 pl-3.5 text-[14px]'
  const iconSize = size === 'lg' ? 20 : 17
  return (
    <a
      href={browser === 'edge' ? LINKS.edge : LINKS.chrome}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold whitespace-nowrap transition-colors active:translate-y-px ${BUTTON_TONE[tone]} ${pad}`}
    >
      {browser === 'edge' ? <EdgeIcon size={iconSize} /> : <Chrome size={iconSize} strokeWidth={2.2} aria-hidden />}
      {label}
    </a>
  )
}

export function OtherBrowserLink({ browser }: { browser: Browser }) {
  const other = browser === 'edge' ? 'chrome' : 'edge'
  return (
    <TextLink href={other === 'edge' ? LINKS.edge : LINKS.chrome} className="text-[14px]">
      {other === 'edge' ? '也可以添加到 Edge' : '也可以添加到 Chrome'}
    </TextLink>
  )
}

export function TextLink({
  href,
  children,
  className = '',
}: {
  href: string
  children: React.ReactNode
  className?: string
}) {
  const external = href.startsWith('http')
  return (
    <a
      href={href}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={`underline decoration-1 underline-offset-[0.2em] hover:decoration-2 ${className}`}
    >
      {children}
    </a>
  )
}

/** 静貘立绘嵌在标题里，高度跟随字号。 */
export function InlineBaku({ src }: { src: string }) {
  return (
    <img
      src={src}
      alt=""
      aria-hidden
      width={512}
      height={512}
      className="mx-[0.06em] inline-block h-[1.1em] w-auto align-[-0.2em]"
    />
  )
}

export function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="text-[34px] leading-[1.12] font-semibold tracking-[-0.02em] md:text-[52px]">{children}</h2>
}
