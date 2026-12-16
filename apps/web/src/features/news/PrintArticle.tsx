import { cx } from '../../design/cx.ts'
import type { Article, Paragraph } from '../../lib/types.ts'

export type PrintLayout = 'both' | 'translated' | 'original'

const today = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long' })

/** Print-only layout of a translated article; the text flows across as many A4 pages as needed. */
export function PrintArticle({ article, layout }: { article: Article; layout: PrintLayout }) {
  const meta = [article.source, article.published, `원문 ${String(article.page_count)}쪽`]
  const foreign = article.language !== 'ko'
  return (
    <article className="hidden text-[#1f1d1a] print:block">
      <header className="flex flex-col gap-[1.5mm] border-b border-[#d6d2cc] pb-[4mm]">
        <p className="text-[8pt] text-[#6f6a63] tabular">
          {meta.filter(Boolean).join(' · ')} · {today.format(new Date())} 출력
        </p>
        <h1 className="text-[17pt] leading-[1.3] font-semibold tracking-[-0.01em]">
          {article.title_ko ?? article.filename}
        </h1>
        {foreign && article.title && (
          <p lang={article.language ?? undefined} className="text-[10pt] text-[#6f6a63]">
            {article.title}
          </p>
        )}
      </header>

      {article.summary.length > 0 && (
        <section className="print-avoid-break mt-[4mm] rounded-[3px] border border-[#e4e1dc] bg-[#f7f6f3] px-[4mm] py-[3mm]">
          <h2 className="pb-[1mm] text-[7.5pt] font-medium text-[#958f87]">요약</h2>
          <ul className="flex flex-col gap-[1mm] text-[9pt] leading-[1.55]">
            {article.summary.map((point, i) => (
              <li key={i} className="grid grid-cols-[3mm_1fr]">
                <span className="text-[#958f87]">•</span>
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {layout === 'both' && (
        <div className="mt-[5mm] grid grid-cols-2 gap-x-[7mm] border-b border-[#e4e1dc] pb-[1.5mm] text-[7.5pt] font-medium text-[#958f87]">
          <span>원문</span>
          <span>한국어 번역</span>
        </div>
      )}

      <div className={cx('flex flex-col', layout === 'both' ? 'mt-[2mm]' : 'mt-[5mm] gap-[3mm]')}>
        {article.paragraphs.map((p, i) => (
          <PrintParagraph key={i} paragraph={p} layout={layout} lang={article.language} />
        ))}
      </div>
    </article>
  )
}

function PrintParagraph({
  paragraph,
  layout,
  lang,
}: {
  paragraph: Paragraph
  layout: PrintLayout
  lang: string | null
}) {
  const heading = paragraph.kind === 'heading'
  const text = cx(
    'whitespace-pre-line',
    heading ? 'text-[11pt] leading-snug font-semibold' : 'text-[9.5pt] leading-[1.65]',
  )
  const original = (
    <p
      lang={lang ?? undefined}
      className={cx(text, layout === 'both' && !heading && 'text-[#47433f]')}
    >
      {paragraph.original}
    </p>
  )
  const translated = <p className={text}>{paragraph.translated || paragraph.original}</p>

  if (layout === 'original') return <div className={cx(heading && 'pt-[2mm]')}>{original}</div>
  if (layout === 'translated') return <div className={cx(heading && 'pt-[2mm]')}>{translated}</div>
  // Each row keeps a paragraph beside its translation, so a row is never split across pages.
  return (
    <div
      className={cx(
        'print-avoid-break grid grid-cols-2 gap-x-[7mm] border-b border-[#efede9] py-[2mm]',
        heading && 'pt-[4mm]',
      )}
    >
      {original}
      {translated}
    </div>
  )
}
