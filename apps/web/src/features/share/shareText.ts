import type { ArticleSummary, Card } from '../../lib/types.ts'

export interface SharePayload {
  title: string
  text: string
  /** Same-origin image to attach, e.g. the cropped chart. */
  imageUrl?: string
  fileName?: string
}

const bullets = (items: string[]) => items.filter(Boolean).map((item) => `· ${item}`)

/** The chart's analysis as plain text; the private memo stays out. */
export function cardShare(card: Card): SharePayload {
  const lines = [
    card.title,
    card.period ? `기간: ${card.period}` : '',
    '',
    ...bullets(card.takeaways),
    '',
    card.interpretation,
    ...(card.caveats.length > 0 ? ['', '주의', ...bullets(card.caveats)] : []),
  ]
  return {
    title: card.title,
    text: tidy(lines),
    imageUrl: card.image_url,
    fileName: `${safeName(card.title)}.png`,
  }
}

/** Headline, source and key points; the full translation is not sent. */
export function articleShare(article: ArticleSummary): SharePayload {
  const title = article.title_ko ?? article.title ?? article.filename
  const meta = [article.source, article.published].filter(Boolean).join(' · ')
  const lines = [
    title,
    article.title && article.title !== title ? article.title : '',
    meta,
    '',
    ...bullets(article.summary),
  ]
  return { title, text: tidy(lines) }
}

/** Drops empty lines at the ends and collapses runs of blank lines. */
function tidy(lines: string[]): string {
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function safeName(title: string): string {
  return (
    title
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .trim()
      .slice(0, 60) || 'chart'
  )
}
