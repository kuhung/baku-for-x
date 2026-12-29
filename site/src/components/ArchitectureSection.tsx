import { useState } from 'react'

import { LINKS, PROMPT_CRITERIA } from '../shared/content'
import { H2, TextLink } from '../shared/ui'

const PIPELINE = [
  ['本机名单', '先按你信任或拉黑的账号处理。'],
  ['共享记录', '开启共享后，优先沿用已有的判别结果。'],
  ['结合原帖', '对新回复，结合上下文识别套话和引流。'],
  ['反馈纠错', '共享开启时，吞帖和放行会帮助修正判断。'],
]

const CRITERIA = [
  { id: 'slop', label: '通常收起' },
  { id: 'human', label: '通常保留' },
] as const

export default function ArchitectureSection() {
  const [tab, setTab] = useState<keyof typeof PROMPT_CRITERIA>('slop')

  return (
    <section id="how-it-works" className="scroll-mt-32 border-y border-rule bg-field md:scroll-mt-20">
      <div className="mx-auto max-w-[1240px] px-4 py-16 md:px-8 md:py-24">
        <H2>静貘怎么判断一条回复？</H2>
        <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {PIPELINE.map(([title, description], index) => (
            <li key={title}>
              <h3 className="text-[18px] font-semibold">
                <span aria-hidden className="mr-3 font-mono text-sm text-muted">0{index + 1}</span>
                {title}
              </h3>
              <p className="mt-2 text-[15px] leading-relaxed text-field-muted">{description}</p>
            </li>
          ))}
        </ol>

        <div role="group" aria-label="判别准则" className="mt-12 flex gap-7 border-b border-rule">
          {CRITERIA.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={`border-b-2 py-3 font-semibold transition-colors ${
                tab === id ? 'border-ink text-ink' : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {/* 两组内容共用网格位置，按较高的一组预留空间。 */}
        <div className="mt-6 grid">
          {CRITERIA.map(({ id }) => (
            <dl
              key={id}
              aria-hidden={tab !== id}
              className={`col-start-1 row-start-1 grid content-start gap-6 md:grid-cols-3 md:gap-10 ${tab !== id ? 'invisible' : ''}`}
            >
              {PROMPT_CRITERIA[id].map((rule) => (
                <div key={rule.title}>
                  <dt className="font-semibold">{rule.title}</dt>
                  <dd className="mt-2 text-[15px] leading-relaxed text-field-muted">{rule.detail}</dd>
                </div>
              ))}
            </dl>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
          <TextLink href={`${LINKS.github}/blob/main/worker/src/aiVerifier.js`}>查看判别源码</TextLink>
        </div>
      </div>
    </section>
  )
}
