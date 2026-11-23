import { FileUp, Search, X } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useParams } from 'react-router'

import { Icon } from '../components/ui/Icon.tsx'
import { Skeleton } from '../components/ui/Skeleton.tsx'
import { TranslationQuotaNote } from '../features/cards/QuotaNote.tsx'
import { UploadZone } from '../features/cards/UploadZone.tsx'
import { ArticleRow } from '../features/news/ArticleRow.tsx'
import { useArticleCategories } from '../features/news/categories.ts'
import { CategoryHeader } from '../features/news/CategoryHeader.tsx'
import { useArticles } from '../features/news/queries.ts'
import { useNewsUploads } from '../features/news/uploads.ts'
import type { ArticleCategory } from '../lib/types.ts'
import { useDebounced } from '../lib/useDebounced.ts'

const PDF = ['application/pdf']

/** All articles at /news, one category's at /news/categories/:categoryId. */
export default function NewsPage() {
  const { categoryId = null } = useParams()
  const categories = useArticleCategories()
  const category = categories.data?.find((c) => c.id === categoryId)

  if (categoryId && categories.isSuccess && !category) return <Navigate to="/news" replace />
  // Keyed so the search box and upload queue start fresh in each category.
  return <ArticleList key={categoryId ?? 'all'} categoryId={categoryId} category={category} />
}

function ArticleList({
  categoryId,
  category,
}: {
  categoryId: string | null
  category: ArticleCategory | undefined
}) {
  const [input, setInput] = useState('')
  const query = useDebounced(input.trim(), 250)
  const articles = useArticles(query, categoryId)
  const { onFiles, pending } = useNewsUploads(categoryId)
  const list = articles.data ?? []

  return (
    <div className="mx-auto flex max-w-[960px] flex-col gap-5 px-4 pt-6 pb-24 md:px-10 md:pt-8">
      <header className="flex flex-col gap-1">
        {!categoryId ? (
          <h1 className="text-[26px]">번역</h1>
        ) : category ? (
          <CategoryHeader category={category} />
        ) : (
          <Skeleton className="h-8 w-1/2" />
        )}
        <p className="text-[14px] text-text-muted">
          {categoryId
            ? '여기에 올린 뉴스 PDF는 이 카테고리에 담깁니다.'
            : '뉴스 PDF를 올리면 원문과 한국어 번역을 문단별로 나란히 보여 드립니다.'}
        </p>
      </header>

      <UploadZone
        onFiles={onFiles}
        busy={pending > 0}
        accept={PDF}
        noun="뉴스 PDF를"
        icon={FileUp}
        hint="번역은 1~2분 걸립니다"
        aside={<TranslationQuotaNote />}
      />

      <div className="flex items-center justify-between gap-3 pt-2">
        <h2 className="text-[15px] font-semibold">
          기사 <span className="pl-1 text-[13px] font-normal text-text-faint">{list.length}건</span>
        </h2>
        <NewsSearch value={input} onChange={setInput} />
      </div>

      {articles.isPending ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[76px] rounded-lg" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <p className="py-16 text-center text-[14px] text-text-muted">
          {query
            ? '검색 결과가 없습니다.'
            : categoryId
              ? '이 카테고리에 기사가 없습니다. 뉴스 PDF를 올리거나 다른 기사를 옮겨 오세요.'
              : '아직 기사가 없습니다. 뉴스 PDF를 올려 보세요.'}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
          {list.map((article) => (
            <ArticleRow key={article.id} article={article} showCategory={!categoryId} />
          ))}
        </ul>
      )}
    </div>
  )
}

function NewsSearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative w-full max-w-[260px]">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-faint">
        <Icon icon={Search} size={16} />
      </span>
      <input
        type="search"
        aria-label="기사 검색"
        value={value}
        placeholder="제목, 매체, 본문 검색"
        onChange={(e) => {
          onChange(e.target.value)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onChange('')
        }}
        className="h-9 w-full rounded-md border border-border bg-surface pr-9 pl-9 text-[14px] placeholder:text-text-faint hover:border-border-strong focus:border-accent focus:shadow-[0_0_0_3px_var(--focus-ring)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          aria-label="검색어 지우기"
          onClick={() => {
            onChange('')
          }}
          className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-text-faint hover:bg-bg-muted hover:text-text"
        >
          <Icon icon={X} size={14} />
        </button>
      )}
    </div>
  )
}
