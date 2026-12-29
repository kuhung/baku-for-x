import { LINKS } from '../shared/content'
import { H2, TextLink } from '../shared/ui'

export default function AccuracySection() {
  return (
    <section id="accuracy" className="scroll-mt-32 bg-page md:scroll-mt-20">
      <div className="mx-auto max-w-[1240px] px-4 py-16 md:px-8 md:py-24">
        <H2>怎样减少误拦？</H2>
        <p className="mt-5 max-w-[36em] text-[17px] leading-relaxed text-muted md:text-[18px]">
          我们复查用户放行的回复，再用同一批标注样本对比新旧规则，看看哪些正常讨论仍会被误拦。
        </p>
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[15px]">
          <TextLink href={`${LINKS.github}/blob/main/server/src/eval.js`}>查看离线评测脚本</TextLink>
          <TextLink href={LINKS.blogReview}>阅读评测复盘</TextLink>
        </div>
      </div>
    </section>
  )
}
