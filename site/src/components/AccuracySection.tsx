import { ACCURACY_PILLARS, LINKS, REVIEW_ARTICLES } from '../shared/content'
import { H2, TextLink } from '../shared/ui'

export default function AccuracySection() {
  return (
    <section id="accuracy" className="scroll-mt-32 bg-page md:scroll-mt-20">
      <div className="mx-auto max-w-[1240px] px-4 py-16 md:px-8 md:py-24">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <H2>怎样减少误拦？</H2>
            <p className="mt-4 max-w-[44em] text-[17px] leading-relaxed text-pretty text-muted md:text-[18px]">
              每次调整判别准则与云端模型，都要在脱敏回放集上过关、人工抽检放行分歧并同基准对照，确保先守住不误伤再上线。
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-x-5 gap-y-2 text-[14px] text-muted">
            <TextLink href={`${LINKS.github}/blob/main/server/src/eval.js`}>查看离线评测脚本</TextLink>
          </div>
        </div>

        <div className="mt-12 grid gap-10 md:grid-cols-3 md:gap-12">
          {ACCURACY_PILLARS.map((item) => (
            <div key={item.step} className="border-t border-rule pt-5">
              <p className="font-mono text-[12px] font-semibold text-ink-2">{item.step}</p>
              <h3 className="mt-2 text-[20px] leading-snug font-semibold text-ink">{item.title}</h3>
              <p className="mt-2.5 text-[15px] leading-relaxed text-pretty text-muted">{item.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-12 border-t border-rule pt-8">
          <div className="flex flex-col gap-2 md:flex-row md:items-baseline md:justify-between">
            <h3 className="text-[16px] font-semibold text-ink">上线数据与复盘文章</h3>
            <p className="text-[14px] text-pretty text-muted">
              基于线上脱敏判别记录与离线回放集整理，公开评估方法与误判边界。
            </p>
          </div>
          <ul className="mt-5 grid gap-6 md:grid-cols-2 md:gap-10">
            {REVIEW_ARTICLES.map((article) => (
              <li key={article.href} className="flex flex-col items-start gap-1.5">
                <p className="font-mono text-[12px] text-muted tabular-nums">
                  {article.date} · {article.tag}
                </p>
                <TextLink href={article.href} className="text-[15px] font-semibold text-ink">
                  {article.title}
                </TextLink>
                <p className="text-[14px] leading-relaxed text-pretty text-muted">{article.summary}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
