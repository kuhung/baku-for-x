import { ACCURACY_PILLARS, LINKS } from '../shared/content'
import { H2, TextLink } from '../shared/ui'

export default function AccuracySection() {
  return (
    <section id="accuracy" className="scroll-mt-16 bg-page">
      <div className="mx-auto max-w-[1240px] px-4 py-16 md:px-8 md:py-28">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[14px] font-semibold tracking-[0.06em] text-muted uppercase">效果如何保证</p>
            <H2>三道校准，守住准确率。</H2>
          </div>
          <p className="shrink-0 text-[15px] text-muted">
            <TextLink href={`${LINKS.github}/blob/main/server/src/eval.js`}>查看离线评测脚本</TextLink>
            <span className="mx-2.5 text-ink/25">·</span>
            <TextLink href={LINKS.blogReview}>阅读准确率调优复盘</TextLink>
          </p>
        </div>

        <p className="mt-5 max-w-[50em] text-[17px] leading-relaxed text-muted md:text-[18px]">
          把大模型接进插件只是起点。为了让你不用担心误拦正常讨论，线上每次判别规则与模型更新，都要经过离线基准测试、分歧样本人工复核与新模型对照评测。
        </p>

        <div className="mt-14 grid gap-10 md:grid-cols-3 md:gap-12">
          {ACCURACY_PILLARS.map((item) => (
            <div key={item.step} className="border-t border-ink/12 pt-6">
              <p className="font-mono text-[13px] font-semibold text-ink-2">{item.step}</p>
              <h3 className="mt-2.5 text-[22px] leading-snug font-semibold text-ink">{item.title}</h3>
              <p className="mt-3 text-[15px] leading-relaxed text-muted">{item.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
