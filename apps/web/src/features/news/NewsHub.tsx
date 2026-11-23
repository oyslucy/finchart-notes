import { useRef, useState, type ReactNode } from 'react'

import { FadingList, SearchBox, StickyComposer } from '../../components/ui/HubLayout.tsx'
import { useSlashToSearch } from '../../lib/useSlashToSearch.ts'
import { Skeleton } from '../../components/ui/Skeleton.tsx'
import { useDebounced } from '../../lib/useDebounced.ts'
import { ArticleRow } from './ArticleRow.tsx'
import { useArticleCategories } from './categories.ts'
import { NewsComposer } from './NewsComposer.tsx'
import { useArticles } from './queries.ts'
import { useNewsUploads } from './uploads.ts'

const CATEGORY_KEY = 'finchart-home-category'
// Recent articles shown under the composer; the full list lives at /news.
const RECENT = 30

function readStoredCategory(): string | null {
  try {
    return localStorage.getItem(CATEGORY_KEY)
  } catch {
    return null
  }
}

/** News PDF uploads plus recent articles, laid out like the chart hub. */
export function NewsHub({ hero }: { hero: ReactNode }) {
  const categories = useArticleCategories()
  const [stored, setStored] = useState(readStoredCategory)
  // A remembered category that was deleted falls back to uncategorized.
  const selected = categories.data?.some((c) => c.id === stored) ? stored : null
  const select = (id: string | null) => {
    setStored(id)
    try {
      if (id) localStorage.setItem(CATEGORY_KEY, id)
      else localStorage.removeItem(CATEGORY_KEY)
    } catch {
      // Not persisted in private mode; the choice still applies for this visit.
    }
  }
  const [input, setInput] = useState('')
  const query = useDebounced(input.trim(), 250)
  const articles = useArticles(query)
  const { onFiles, pending } = useNewsUploads(selected)
  const searchRef = useRef<HTMLInputElement>(null)
  useSlashToSearch(searchRef)
  const list = (articles.data ?? []).slice(0, RECENT)

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-24 md:px-10">
      <div className="flex justify-end pt-4 md:pt-6">
        <SearchBox
          ref={searchRef}
          value={input}
          onChange={setInput}
          label="기사 검색"
          placeholder="제목, 매체, 본문 검색"
        />
      </div>

      {hero}

      <StickyComposer>
        <NewsComposer
          categories={categories.data ?? []}
          selectedId={selected}
          onSelect={select}
          onFiles={onFiles}
          busy={pending > 0}
        />
      </StickyComposer>

      <FadingList className="mx-auto mt-[16dvh] flex max-w-[960px] flex-col gap-4">
        <h2 className="flex items-baseline gap-2 text-[15px] text-text-secondary">
          {query ? `‘${query}’ 검색 결과` : '최근 기사'}
          {articles.isSuccess && (
            <span className="text-[13px] text-text-faint tabular" aria-live="polite">
              {list.length}건
            </span>
          )}
        </h2>
        {articles.isPending ? (
          <div className="flex flex-col gap-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[76px] rounded-lg" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <div className="mx-auto flex max-w-[420px] flex-col gap-2 pt-12 text-center">
            <h2 className="text-[20px]">
              {query ? '검색 결과가 없습니다' : '아직 기사가 없습니다'}
            </h2>
            <p className="text-[14px] text-text-muted">
              {query
                ? '다른 단어로 찾아보세요. 제목, 매체, 본문에서 찾습니다.'
                : '위 칸에 뉴스 PDF를 끌어다 놓으면 원문과 번역을 나란히 보여 드립니다.'}
            </p>
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
            {list.map((article) => (
              <ArticleRow key={article.id} article={article} showCategory />
            ))}
          </ul>
        )}
      </FadingList>
    </div>
  )
}
