import { FileText, Folder, LoaderCircle, Pin, RotateCw } from 'lucide-react'
import { Link } from 'react-router'

import { Icon } from '../../components/ui/Icon.tsx'
import { useToast } from '../../components/ui/toast-context.ts'
import { cx } from '../../design/cx.ts'
import { errorMessage } from '../../lib/api.ts'
import type { ArticleSummary } from '../../lib/types.ts'
import { ArticleRowMenu } from './ArticleMenus.tsx'
import { categoryTitle, useArticleCategories } from './categories.ts'
import { FAILURE_MESSAGE, useRetryArticle } from './queries.ts'

const dateFormat = new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric' })

export function ArticleRow({
  article,
  showCategory,
}: {
  article: ArticleSummary
  showCategory: boolean
}) {
  const categories = useArticleCategories()
  const inCategory = showCategory ? categoryTitle(categories.data, article.category_id) : null
  const meta = [
    article.source,
    article.published ?? dateFormat.format(new Date(article.created_at)),
    `${String(article.page_count)}쪽`,
  ].filter(Boolean)

  return (
    <li className="group relative flex items-start gap-3 px-4 py-3.5 hover:bg-bg-subtle">
      <span className={cx('mt-0.5', article.pinned ? 'text-accent' : 'text-text-faint')}>
        <Icon icon={article.pinned ? Pin : FileText} size={18} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link
          to={`/news/${article.id}`}
          className="truncate text-[15px] font-medium text-text after:absolute after:inset-0"
        >
          {article.title_ko ?? article.filename}
        </Link>
        {article.status === 'done' && article.summary[0] && (
          <p className="truncate text-[13px] text-text-muted">{article.summary[0]}</p>
        )}
        {article.status === 'failed' && (
          <p className="text-[13px] text-danger">{FAILURE_MESSAGE[article.error ?? 'failed']}</p>
        )}
        <p className="flex items-center gap-2 text-[12px] text-text-faint tabular">
          {inCategory && (
            <span className="inline-flex max-w-[160px] items-center gap-1 rounded-sm bg-bg-muted px-1.5 py-px text-text-muted">
              <Folder size={12} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{inCategory}</span>
            </span>
          )}
          <span className="min-w-0 truncate">{meta.join(' · ')}</span>
        </p>
      </div>
      <ArticleStatus article={article} />
      <ArticleRowMenu article={article} />
    </li>
  )
}

function ArticleStatus({ article }: { article: ArticleSummary }) {
  const retry = useRetryArticle()
  const toast = useToast()

  if (article.status === 'pending')
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] text-text-muted">
        <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
        번역 중
      </span>
    )
  if (article.status === 'failed')
    return (
      <button
        type="button"
        disabled={retry.isPending}
        onClick={() => {
          retry.mutate(article.id, {
            onError: (error) => {
              toast({
                title: '다시 시도하지 못했습니다',
                description: errorMessage(error),
                tone: 'danger',
              })
            },
          })
        }}
        // Above the row's stretched link
        className="relative z-10 inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[13px] font-medium text-accent hover:bg-accent-subtle disabled:opacity-45"
      >
        <RotateCw size={14} aria-hidden="true" />
        다시 시도
      </button>
    )
  return null
}
