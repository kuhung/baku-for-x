import { useState } from 'react'

import { LINKS, PRINCIPLES, PROMPT_CRITERIA } from '../shared/content'
import { H2, TextLink } from '../shared/ui'

type CriteriaTab = 'slop' | 'human'

const PIPELINE_STEPS = [
  { step: '01', title: '本机名单秒级放行/拦截', desc: '页面加载前同步命中本地黑白名单，零延迟不闪烁。' },
  { step: '02', title: '边缘共享缓存与黑名单', desc: '已判别过的回复与确认水帖账号直接复用结果。' },
  { step: '03', title: '云端语义判别', desc: '结合原帖上下文识别空洞附和与引流模板，保留真实吐槽。' },
  { step: '04', title: '放行与吞帖持续校准', desc: '你的单条放行与一击吞帖会匿名校准误判边界。' },
]

export default function ArchitectureSection() {
  const [tab, setTab] = useState<CriteriaTab>('slop')

  return (
    <section id="how-it-works" className="scroll-mt-32 border-y border-rule bg-field md:scroll-mt-20">
      <div className="mx-auto max-w-[1240px] px-4 py-16 md:px-8 md:py-28">
        <div>
          <p className="text-[14px] font-semibold tracking-[0.06em] text-accent uppercase">为什么有效</p>
          <H2>用上下文决策，对付模板水帖。</H2>
          <p className="mt-5 max-w-[48em] text-[17px] leading-relaxed text-field-muted md:text-[18px]">
            蓝 V 收益开放后，评论区水帖不再用固定敏感词，往往紧贴原帖内容随声附和、信息增量为零，手动逐个点主页拉黑又太耗时。静貘先在本地用名单零延迟拦截，再把原帖与评论上下文送给云端轻量决策模型做概率判别与归因，把算力和权限都省在刀刃上。
          </p>
        </div>

        {/* 三条核心构建原理 */}
        <div className="mt-12 grid gap-8 md:grid-cols-3 md:gap-10">
          {PRINCIPLES.map((item) => (
            <div key={item.title} className="border-t border-rule pt-5">
              <p className="font-mono text-[12px] font-semibold text-accent">{item.tag}</p>
              <h3 className="mt-2 text-[20px] leading-snug font-semibold text-ink">{item.title}</h3>
              <p className="mt-3 text-[15px] leading-relaxed text-muted">{item.body}</p>
            </div>
          ))}
        </div>

        {/* 四层判别流程 */}
        <div className="mt-14 border-t border-rule pt-10">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-[18px] font-semibold text-ink">四层过滤与反馈校准路径</h3>
            <TextLink href={LINKS.blogReview} className="text-[14px] font-semibold text-ink">
              阅读三周实测与构建复盘
            </TextLink>
          </div>
          <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {PIPELINE_STEPS.map((item) => (
              <li key={item.step} className="min-w-0">
                <span className="font-mono text-[12px] font-semibold text-accent">{item.step}</span>
                <p className="mt-1.5 text-[15px] font-semibold text-ink">{item.title}</p>
                <p className="mt-1 text-[14px] leading-relaxed text-muted">{item.desc}</p>
              </li>
            ))}
          </ol>
        </div>

        {/* 提示词与防误伤要领 */}
        <div className="mt-14 border-t border-rule pt-10">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <h3 className="text-[22px] font-semibold text-ink">公开的判别准则与防误伤规则</h3>
              <p className="mt-1.5 text-[15px] text-muted">
                直接向云端决策模型传入结构化是非准则与引用归因问题，不额外拼接无关历史对话。
              </p>
            </div>
            <div role="tablist" aria-label="判别准则切换" className="flex w-full flex-wrap gap-1 rounded-[14px] border border-rule bg-page p-1 sm:inline-flex sm:w-auto sm:rounded-full">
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
                    className={`h-9 flex-1 rounded-full px-3 text-[13px] font-semibold whitespace-nowrap transition-colors sm:flex-initial sm:px-4 sm:text-[14px] ${
                      active ? 'bg-accent text-white' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {t.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-6 grid">
            {(['slop', 'human'] as const).map((id) => (
              <div
                key={id}
                aria-hidden={tab !== id}
                className={`col-start-1 row-start-1 grid content-start gap-6 md:grid-cols-3 md:gap-8 ${tab !== id ? 'invisible' : ''}`}
              >
                {PROMPT_CRITERIA[id].map((rule) => (
                  <div key={rule.title} className="border-t border-rule pt-4">
                    <h4 className="text-[16px] font-semibold text-ink">{rule.title}</h4>
                    <p className="mt-2 text-[14px] leading-relaxed text-muted">{rule.detail}</p>
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-rule pt-5 text-[14px] text-muted">
            <p>
              默认仅扫描评论区与引用；同账号连续命中或多人举报复核后才进公共黑名单，任一「放行」信号立即降回单条级。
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
