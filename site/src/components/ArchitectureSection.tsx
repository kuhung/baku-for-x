import { useState } from 'react'

import { ASSET, LINKS, PRINCIPLES, PROMPT_CRITERIA } from '../shared/content'
import { H2, TextLink } from '../shared/ui'

type CriteriaTab = 'slop' | 'human'

export default function ArchitectureSection() {
  const [tab, setTab] = useState<CriteriaTab>('slop')

  return (
    <section id="how-it-works" className="scroll-mt-16 bg-field">
      <div className="mx-auto max-w-[1240px] px-4 py-16 md:px-8 md:py-28">
        <div className="max-w-[46em]">
          <p className="text-[14px] font-semibold tracking-[0.06em] text-field-muted uppercase">为什么有效</p>
          <H2>用单步决策模型，对付模板水帖。</H2>
          <p className="mt-5 text-[17px] leading-relaxed text-pretty text-field-muted md:text-[18px]">
            蓝 V 收益开放后，评论区水帖不再用固定敏感词，往往紧贴原帖内容随声附和、信息增量为零，手动逐个点主页拉黑又太耗时。静貘先在本地用名单零延迟拦截，再把原帖与评论上下文送给{' '}
            <strong className="font-semibold text-ink">Google Gemini Decisions</strong>（
            <code className="rounded bg-ink/10 px-1.5 py-0.5 font-mono text-[14px] text-ink">gemini-decision-1</code>
            ）做零输出概率判别，把算力和权限都省在刀刃上。
          </p>
        </div>

        {/* 三条核心构建原理 */}
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {PRINCIPLES.map((item) => (
            <div key={item.title} className="rounded-[20px] bg-pill p-6 md:p-7">
              <p className="font-mono text-[12px] font-semibold text-muted">{item.tag}</p>
              <h3 className="mt-2 text-[21px] leading-snug font-semibold text-ink">{item.title}</h3>
              <p className="mt-3 text-[15px] leading-relaxed text-pretty text-muted">{item.body}</p>
            </div>
          ))}
        </div>

        {/* 技术框架图 */}
        <figure className="mt-12">
          <div className="overflow-hidden rounded-[20px] bg-night shadow-2xl">
            <img
              src={ASSET.architecture}
              alt="静貘 Baku 四层过滤与反馈飞轮架构图：本地 O(1) 快车道、Cloudflare D1 边缘缓存、Google Gemini Decisions 上下文语义判别、静默放行与黑名单升级"
              width={1600}
              height={920}
              loading="lazy"
              className="block h-auto w-full"
            />
          </div>
          <figcaption className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-field-muted">
            <span>四层判别架构与飞轮路径（依据 extension/src 与 worker/src 当前源码整理）</span>
            <TextLink href={LINKS.blogReview} className="font-semibold text-ink">
              阅读三周实测与构建复盘
            </TextLink>
          </figcaption>
        </figure>

        {/* 提示词与防误伤要领 */}
        <div className="mt-12 rounded-[20px] bg-pill p-6 md:p-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-[22px] font-semibold text-ink">公开的判别准则与防误伤规则</h3>
              <p className="mt-1.5 text-[15px] text-muted">
                直接向 Google Gemini Decisions 传入结构化是非准则与引用归因问题（纯单步决策架构，无 Embedding 向量检索环节）。
              </p>
            </div>
            <div role="tablist" aria-label="判别准则切换" className="inline-flex self-start rounded-full bg-ink/8 p-1">
              {[
                { id: 'slop' as const, label: '判定为水帖 (SLOP)' },
                { id: 'human' as const, label: '保护为活人 (ALLOW)' },
              ].map((t) => {
                const active = tab === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(t.id)}
                    className={`h-9 rounded-full px-4 text-[14px] font-semibold transition-colors ${
                      active ? 'bg-ink text-page' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {t.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {PROMPT_CRITERIA[tab].map((rule) => (
              <div key={rule.title} className="rounded-[14px] bg-page p-5">
                <h4 className="text-[16px] font-semibold text-ink">{rule.title}</h4>
                <p className="mt-2 text-[14px] leading-relaxed text-pretty text-muted">{rule.detail}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-ink/10 pt-5 text-[14px] text-muted">
            <p>
              门槛与升级阈值：评论区 <code className="font-mono text-ink">p ≥ 0.50</code>、时间线{' '}
              <code className="font-mono text-ink">p ≥ 0.55</code>；同账号净命中 3 条或多人复核后才进公共黑名单，任一「放行」信号立即降回单条级。
            </p>
            <TextLink href={`${LINKS.github}/blob/main/worker/src/aiVerifier.js`} className="font-semibold text-ink">
              查看判别提示词源码
            </TextLink>
          </div>
        </div>
      </div>
    </section>
  )
}
