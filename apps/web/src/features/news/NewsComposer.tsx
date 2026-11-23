import { Check, FileUp, Plus } from 'lucide-react'
import { useState, type SyntheticEvent } from 'react'

import { Icon } from '../../components/ui/Icon.tsx'
import { useToast } from '../../components/ui/toast-context.ts'
import { cx } from '../../design/cx.ts'
import { errorMessage } from '../../lib/api.ts'
import type { ArticleCategory } from '../../lib/types.ts'
import { TranslationQuotaNote } from '../cards/QuotaNote.tsx'
import { UploadZone } from '../cards/UploadZone.tsx'
import { UNCATEGORIZED, useCreateArticleCategory } from './categories.ts'

const PDF = ['application/pdf']

const chip =
  'inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-3 text-[13px] transition-colors duration-150'

interface NewsComposerProps {
  categories: ArticleCategory[]
  /** null files the next PDFs as uncategorized. */
  selectedId: string | null
  onSelect: (categoryId: string | null) => void
  onFiles: (files: File[]) => void
  busy: boolean
}

/** PDF upload bar plus category chips: pick where the next articles go, then drop. */
export function NewsComposer({
  categories,
  selectedId,
  onSelect,
  onFiles,
  busy,
}: NewsComposerProps) {
  const selected = categories.find((c) => c.id === selectedId)
  return (
    <section className="rounded-lg border border-border bg-surface shadow-xs">
      <UploadZone
        variant="bare"
        onFiles={onFiles}
        busy={busy}
        accept={PDF}
        noun="뉴스 PDF를"
        icon={FileUp}
        aside={<TranslationQuotaNote />}
        hint={
          selected
            ? `‘${selected.title}’ 카테고리에 저장됩니다 · 번역은 1~2분 걸립니다`
            : '미분류로 저장됩니다 · 번역은 1~2분 걸립니다'
        }
      />
      <div
        role="radiogroup"
        aria-label="저장할 카테고리"
        className="flex [scrollbar-width:none] items-center gap-1.5 overflow-x-auto border-t border-border px-4 py-2.5"
      >
        <span className="mr-1 shrink-0 text-[12px] text-text-faint">저장할 카테고리</span>
        <CategoryChip
          title={UNCATEGORIZED}
          active={selectedId === null}
          onSelect={() => {
            onSelect(null)
          }}
        />
        {categories.map((c) => (
          <CategoryChip
            key={c.id}
            title={c.title}
            active={c.id === selectedId}
            onSelect={() => {
              onSelect(c.id)
            }}
          />
        ))}
        <NewCategoryChip onCreated={onSelect} />
      </div>
    </section>
  )
}

function CategoryChip({
  title,
  active,
  onSelect,
}: {
  title: string
  active: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={cx(
        chip,
        active
          ? 'border-accent bg-accent-subtle font-medium text-accent'
          : 'border-border text-text-secondary hover:border-border-strong hover:text-text',
      )}
    >
      {active && <Icon icon={Check} size={14} />}
      {title}
    </button>
  )
}

function NewCategoryChip({ onCreated }: { onCreated: (categoryId: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState('')
  const create = useCreateArticleCategory()
  const toast = useToast()

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setEditing(true)
        }}
        className={cx(chip, 'border-dashed border-border-strong text-text-muted hover:text-text')}
      >
        <Icon icon={Plus} size={14} />새 카테고리
      </button>
    )
  }

  const submit = (event: SyntheticEvent) => {
    event.preventDefault()
    const name = title.trim()
    if (!name) {
      setEditing(false)
      return
    }
    create.mutate(name, {
      onSuccess: (category) => {
        onCreated(category.id)
        setTitle('')
        setEditing(false)
      },
      onError: (e) => {
        toast({
          title: '카테고리를 만들지 못했습니다',
          description: errorMessage(e),
          tone: 'danger',
        })
      },
    })
  }

  return (
    <form onSubmit={submit} className="shrink-0">
      <input
        aria-label="새 카테고리 이름"
        autoFocus
        value={title}
        maxLength={200}
        placeholder="예: 매크로"
        disabled={create.isPending}
        onChange={(e) => {
          setTitle(e.target.value)
        }}
        onBlur={submit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setEditing(false)
        }}
        className="h-7 w-32 rounded-full border border-accent bg-surface px-3 text-[13px] shadow-[0_0_0_3px_var(--focus-ring)] outline-none"
      />
    </form>
  )
}
