import { Pencil, Trash2 } from 'lucide-react'
import { useState, type SyntheticEvent } from 'react'
import { useNavigate } from 'react-router'

import { Button } from '../../components/ui/Button.tsx'
import { Dialog } from '../../components/ui/Dialog.tsx'
import { IconButton } from '../../components/ui/IconButton.tsx'
import { useToast } from '../../components/ui/toast-context.ts'
import { errorMessage } from '../../lib/api.ts'
import type { ArticleCategory } from '../../lib/types.ts'
import { useDeleteArticleCategory, useRenameArticleCategory } from './categories.ts'

/** Title of a category page: click to rename, plus delete. */
export function CategoryHeader({ category }: { category: ArticleCategory }) {
  const [editing, setEditing] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const rename = useRenameArticleCategory()
  const toast = useToast()

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = new FormData(event.currentTarget).get('title')
    const title = typeof value === 'string' ? value.trim() : ''
    if (title && title !== category.title) {
      rename.mutate(
        { id: category.id, title },
        {
          onError: (e) => {
            toast({
              title: '이름을 바꾸지 못했습니다',
              description: errorMessage(e),
              tone: 'danger',
            })
          },
        },
      )
    }
    setEditing(false)
  }

  return (
    <div className="flex items-center justify-between gap-4">
      {editing ? (
        <form onSubmit={submit} className="flex-1">
          <input
            name="title"
            aria-label="카테고리 이름"
            defaultValue={category.title}
            autoFocus
            maxLength={200}
            onBlur={(e) => {
              e.currentTarget.form?.requestSubmit()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditing(false)
            }}
            className="-mx-1.5 w-full rounded-md bg-surface px-1.5 text-[26px] font-semibold tracking-[-0.01em] shadow-[0_0_0_3px_var(--focus-ring)] outline-none"
          />
        </form>
      ) : (
        <h1 className="min-w-0 flex-1">
          <button
            type="button"
            title="눌러서 이름 바꾸기"
            onClick={() => {
              setEditing(true)
            }}
            className="-mx-1.5 max-w-full truncate rounded-md px-1.5 text-left text-[26px] font-semibold tracking-[-0.01em] transition-colors duration-150 hover:bg-bg-muted"
          >
            {category.title}
          </button>
        </h1>
      )}
      <div className="flex shrink-0 items-center gap-1">
        <IconButton
          icon={Pencil}
          label="이름 바꾸기"
          size="sm"
          onClick={() => {
            setEditing(true)
          }}
        />
        <IconButton
          icon={Trash2}
          label="카테고리 삭제"
          size="sm"
          onClick={() => {
            setDeleteOpen(true)
          }}
        />
      </div>
      <DeleteCategoryDialog category={category} open={deleteOpen} onOpenChange={setDeleteOpen} />
    </div>
  )
}

function DeleteCategoryDialog({
  category,
  open,
  onOpenChange,
}: {
  category: ArticleCategory
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const remove = useDeleteArticleCategory()
  const navigate = useNavigate()
  const toast = useToast()
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="카테고리를 삭제할까요?"
      description="카테고리만 삭제되고, 안의 기사는 미분류로 남습니다."
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              onOpenChange(false)
            }}
          >
            취소
          </Button>
          <Button
            variant="danger"
            disabled={remove.isPending}
            onClick={() => {
              remove.mutate(category.id, {
                onSuccess: () => {
                  void navigate('/news', { replace: true })
                },
                onError: (e) => {
                  toast({
                    title: '삭제하지 못했습니다',
                    description: errorMessage(e),
                    tone: 'danger',
                  })
                },
              })
            }}
          >
            삭제
          </Button>
        </>
      }
    />
  )
}
