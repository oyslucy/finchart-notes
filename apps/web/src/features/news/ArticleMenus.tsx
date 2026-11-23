import {
  ChevronDown,
  Folder,
  FolderInput,
  FolderX,
  MoreHorizontal,
  Pin,
  PinOff,
  Share2,
} from 'lucide-react'
import { useState } from 'react'

import { IconButton } from '../../components/ui/IconButton.tsx'
import { Menu, MenuItem, MenuSeparator, MenuSub } from '../../components/ui/Menu.tsx'
import { useToast } from '../../components/ui/toast-context.ts'
import { errorMessage } from '../../lib/api.ts'
import type { ArticleCategory, ArticleSummary } from '../../lib/types.ts'
import { ShareDialog } from '../share/ShareDialog.tsx'
import { articleShare } from '../share/shareText.ts'
import { categoryTitle, UNCATEGORIZED, useArticleCategories } from './categories.ts'
import { useMoveArticle, useToggleArticlePin } from './queries.ts'

function useMove(article: ArticleSummary) {
  const move = useMoveArticle()
  const toast = useToast()
  return (category: ArticleCategory | null) => {
    move.mutate(
      { id: article.id, categoryId: category?.id ?? null },
      {
        onSuccess: () => {
          toast({
            title: category ? `'${category.title}'(으)로 옮겼습니다` : '미분류로 옮겼습니다',
          })
        },
        onError: (error) => {
          toast({ title: '옮기지 못했습니다', description: errorMessage(error), tone: 'danger' })
        },
      },
    )
  }
}

type MoveTo = (category: ArticleCategory | null) => void

/** Every category but the current one, then "미분류" when the article has a category.
 * `move` comes from the menu's owner: these items unmount when the menu closes, which
 * would drop a mutate() callback (and its toast) started here. */
function MoveItems({ article, move }: { article: ArticleSummary; move: MoveTo }) {
  const categories = useArticleCategories()
  const others = (categories.data ?? []).filter((c) => c.id !== article.category_id)

  return (
    <>
      {others.map((category) => (
        <MenuItem
          key={category.id}
          icon={Folder}
          onSelect={() => {
            move(category)
          }}
        >
          {category.title}
        </MenuItem>
      ))}
      {article.category_id && (
        <>
          {others.length > 0 && <MenuSeparator />}
          <MenuItem
            icon={FolderX}
            onSelect={() => {
              move(null)
            }}
          >
            {UNCATEGORIZED}로
          </MenuItem>
        </>
      )}
    </>
  )
}

function hasTargets(article: ArticleSummary, categories: ArticleCategory[] | undefined): boolean {
  return Boolean(article.category_id) || (categories ?? []).length > 0
}

/** The "⋯" menu on a list row: pin, share, and move to another category. */
export function ArticleRowMenu({ article }: { article: ArticleSummary }) {
  const { toggle } = useToggleArticlePin(article)
  const categories = useArticleCategories()
  const move = useMove(article)
  const [shareOpen, setShareOpen] = useState(false)

  return (
    <>
      <Menu
        trigger={
          <IconButton
            icon={MoreHorizontal}
            label="기사 메뉴"
            size="sm"
            tooltip={false}
            // Above the row's stretched link; on desktop it shows on hover, phones always show it
            className="relative z-10 -my-1 data-[state=open]:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
          />
        }
      >
        <MenuItem icon={article.pinned ? PinOff : Pin} onSelect={toggle}>
          {article.pinned ? '고정 해제' : '맨 위에 고정'}
        </MenuItem>
        {article.status === 'done' && (
          <MenuItem
            icon={Share2}
            onSelect={() => {
              setShareOpen(true)
            }}
          >
            공유
          </MenuItem>
        )}
        {hasTargets(article, categories.data) && (
          <MenuSub icon={FolderInput} label="카테고리 이동">
            <MoveItems article={article} move={move} />
          </MenuSub>
        )}
      </Menu>
      <ShareDialog open={shareOpen} onOpenChange={setShareOpen} payload={articleShare(article)} />
    </>
  )
}

/** Shows the article's category on its page and moves it from there. */
export function CategoryPicker({ article }: { article: ArticleSummary }) {
  const categories = useArticleCategories()
  const move = useMove(article)
  const current = categoryTitle(categories.data, article.category_id) ?? UNCATEGORIZED

  if (!hasTargets(article, categories.data)) return null
  return (
    <Menu
      trigger={
        <button
          type="button"
          aria-label={`카테고리: ${current}. 눌러서 옮기기`}
          className="inline-flex h-7 max-w-[180px] items-center gap-1.5 rounded-md px-2.5 text-[13px] text-text-secondary hover:bg-bg-muted hover:text-text"
        >
          <Folder size={14} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{current}</span>
          <ChevronDown size={12} className="shrink-0 text-text-faint" aria-hidden="true" />
        </button>
      }
    >
      <MoveItems article={article} move={move} />
    </Menu>
  )
}
