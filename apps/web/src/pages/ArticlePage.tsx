import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpDown,
  ExternalLink,
  LoaderCircle,
  Pin,
  PinOff,
  RotateCw,
  Share2,
  Sparkles,
  TriangleAlert,
  Trash2,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link, Navigate, useNavigate, useParams } from 'react-router'

import { Button } from '../components/ui/Button.tsx'
import { Dialog } from '../components/ui/Dialog.tsx'
import { IconButton } from '../components/ui/IconButton.tsx'
import { Skeleton } from '../components/ui/Skeleton.tsx'
import { useToast } from '../components/ui/toast-context.ts'
import { cx } from '../design/cx.ts'
import { ArticleChatPanel } from '../features/news/ArticleChatPanel.tsx'
import { ArticleExportButton } from '../features/news/ArticleExportButton.tsx'
import { CategoryPicker } from '../features/news/ArticleMenus.tsx'
import { categoryTitle, useArticleCategories } from '../features/news/categories.ts'
import {
  FAILURE_MESSAGE,
  useArticle,
  useDeleteArticle,
  useRetryArticle,
  useToggleArticlePin,
} from '../features/news/queries.ts'
import { PrintArticle, type PrintLayout } from '../features/news/PrintArticle.tsx'
import { ShareDialog } from '../features/share/ShareDialog.tsx'
import { articleShare } from '../features/share/shareText.ts'
import { ApiError, errorMessage } from '../lib/api.ts'
import { exportPdf } from '../lib/print.ts'
import type { Article, Paragraph } from '../lib/types.ts'

type View = 'both' | 'translated' | 'original'

const VIEWS: { value: View; label: string }[] = [
  { value: 'both', label: '나란히' },
  { value: 'translated', label: '번역' },
  { value: 'original', label: '원문' },
]

const VIEW_KEY = 'finchart.news.view'
const SWAP_KEY = 'finchart.news.swapped'

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Only remembered for this visit in private mode.
  }
}

function readView(): View {
  const stored = readStored(VIEW_KEY)
  return VIEWS.some((v) => v.value === stored) ? (stored as View) : 'both'
}

export default function ArticlePage() {
  const { articleId = '' } = useParams()
  const article = useArticle(articleId)
  const categories = useArticleCategories()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [selected, setSelected] = useState<number[]>([])
  const [printLayout, setPrintLayout] = useState<PrintLayout>('both')
  const toggle = (index: number) => {
    setSelected((s) =>
      s.includes(index) ? s.filter((i) => i !== index) : [...s, index].sort((a, b) => a - b),
    )
  }

  if (article.error instanceof ApiError && article.error.status === 404)
    return <Navigate to="/news" replace />

  const data = article.data
  const categoryId = data?.category_id ?? null
  const category = categoryTitle(categories.data, categoryId)
  // Back to the category the article sits in, or to all articles.
  const back = category && categoryId ? `/news/categories/${categoryId}` : '/news'
  const chatting = chatOpen && data?.status === 'done'
  const exportArticle = (article: Article, layout: PrintLayout) => {
    // Render the chosen layout before the print dialog snapshots the page.
    flushSync(() => {
      setPrintLayout(layout)
    })
    exportPdf(article.title_ko ?? article.title ?? article.filename)
  }
  return (
    <div className={cx(chatting && 'pb-[62dvh] md:mr-[400px] md:pb-0', 'print:m-0 print:p-0')}>
      {data?.status === 'done' && <PrintArticle article={data} layout={printLayout} />}
      <div className="mx-auto flex max-w-[1180px] flex-col gap-6 px-4 pt-5 pb-24 md:px-8 print:hidden">
        <nav className="flex items-center justify-between gap-2">
          <Link
            to={back}
            className="-ml-1.5 inline-flex h-8 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-[14px] text-text-secondary hover:bg-bg-muted hover:text-text"
          >
            <ArrowLeft size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{category ?? '번역'}</span>
          </Link>
          {data && (
            <div className="flex shrink-0 items-center gap-1">
              {data.status === 'done' && !chatOpen && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={Sparkles}
                  onClick={() => {
                    setChatOpen(true)
                  }}
                >
                  AI와 대화
                </Button>
              )}
              <CategoryPicker article={data} />
              <a
                href={data.pdf_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-text-secondary hover:bg-bg-muted hover:text-text"
              >
                <ExternalLink size={14} aria-hidden="true" />
                원본 PDF
              </a>
              {data.status === 'done' && (
                <ArticleExportButton
                  article={data}
                  onExport={(layout) => {
                    exportArticle(data, layout)
                  }}
                />
              )}
              <ArticlePinButton article={data} />
              {data.status === 'done' && <ArticleShareButton article={data} />}
              <IconButton
                icon={Trash2}
                label="삭제"
                size="sm"
                onClick={() => {
                  setDeleteOpen(true)
                }}
              />
            </div>
          )}
        </nav>

        {!data ? (
          <ArticleSkeleton />
        ) : (
          <>
            <ArticleHeader article={data} />
            {data.status === 'pending' && <Pending />}
            {data.status === 'failed' && <Failed article={data} />}
            {data.status === 'done' && data.notes.length > 0 && !chatOpen && (
              <ReadingIssuesBanner
                count={data.notes.length}
                onOpen={() => {
                  setChatOpen(true)
                }}
              />
            )}
            {data.status === 'done' && (
              <ArticleBody
                article={data}
                selecting={chatting}
                selected={selected}
                onToggle={toggle}
              />
            )}
            <DeleteArticleDialog article={data} open={deleteOpen} onOpenChange={setDeleteOpen} />
          </>
        )}
      </div>
      {chatting && (
        <ArticleChatPanel
          article={data}
          selected={selected}
          onDeselect={toggle}
          onClearSelection={() => {
            setSelected([])
          }}
          onClose={() => {
            setChatOpen(false)
            setSelected([])
          }}
        />
      )}
    </div>
  )
}

function ReadingIssuesBanner({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex max-w-[820px] items-center gap-2 rounded-lg border border-border bg-bg-subtle px-4 py-3 text-left text-[14px] hover:border-border-strong"
    >
      <TriangleAlert size={16} className="shrink-0 text-danger" aria-hidden="true" />
      <span className="flex-1">
        PDF에서 읽기 어려운 부분 {count}건이 보고되었습니다. 번역이 부정확할 수 있습니다.
      </span>
      <span className="shrink-0 font-medium text-accent">확인하기</span>
    </button>
  )
}

function ArticleHeader({ article }: { article: Article }) {
  const meta = [article.source, article.published, `${String(article.page_count)}쪽`].filter(
    Boolean,
  )
  const foreign = article.language !== 'ko'
  return (
    <header className="flex max-w-[820px] flex-col gap-2">
      <p className="text-[13px] text-text-muted tabular">{meta.join(' · ')}</p>
      <h1 className="text-[26px] leading-[1.3] text-balance">
        {article.title_ko ?? article.filename}
      </h1>
      {foreign && article.title && (
        <p lang={article.language ?? undefined} className="text-[15px] text-text-muted">
          {article.title}
        </p>
      )}
      {article.summary.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5 rounded-lg border border-border bg-bg-subtle px-5 py-4 text-[14px] leading-relaxed">
          {article.summary.map((point, i) => (
            <li key={i} className="flex gap-2">
              <span className="text-accent" aria-hidden="true">
                •
              </span>
              {point}
            </li>
          ))}
        </ul>
      )}
    </header>
  )
}

function ArticleBody({
  article,
  selecting,
  selected,
  onToggle,
}: {
  article: Article
  selecting: boolean
  selected: number[]
  onToggle: (index: number) => void
}) {
  const [view, setView] = useState(readView)
  const [swapped, setSwapped] = useState(() => readStored(SWAP_KEY) === '1')
  // An article already in Korean has nothing to set beside it.
  const bilingual = article.paragraphs.some((p) => p.translated.trim())
  const shown = bilingual ? view : 'original'

  const choose = (next: View) => {
    setView(next)
    store(VIEW_KEY, next)
  }
  const swap = () => {
    setSwapped(!swapped)
    store(SWAP_KEY, swapped ? '0' : '1')
  }
  const columns = swapped ? ['한국어 번역', '원문'] : ['원문', '한국어 번역']

  return (
    <section className="flex flex-col gap-4">
      {bilingual && (
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="radiogroup"
            aria-label="보기 방식"
            className="inline-flex self-start rounded-md border border-border bg-bg-subtle p-0.5"
          >
            {VIEWS.map((v) => (
              <button
                key={v.value}
                type="button"
                role="radio"
                aria-checked={shown === v.value}
                onClick={() => {
                  choose(v.value)
                }}
                className={cx(
                  'h-7 rounded-[5px] px-3 text-[13px] transition-colors duration-150',
                  shown === v.value
                    ? 'bg-surface font-medium text-text shadow-xs'
                    : 'text-text-muted hover:text-text',
                )}
              >
                {v.label}
              </button>
            ))}
          </div>
          {shown === 'both' && (
            <button
              type="button"
              aria-pressed={swapped}
              onClick={swap}
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-text-secondary hover:bg-bg-muted hover:text-text"
            >
              <ArrowLeftRight size={14} className="hidden md:block" aria-hidden="true" />
              <ArrowUpDown size={14} className="md:hidden" aria-hidden="true" />
              <span className="hidden md:inline">좌우 바꾸기</span>
              <span className="md:hidden">순서 바꾸기</span>
            </button>
          )}
        </div>
      )}

      {shown === 'both' && (
        <div className="hidden grid-cols-2 gap-x-10 border-b border-border pb-2 text-[12px] font-medium text-text-faint md:grid">
          <span>{columns[0]}</span>
          <span>{columns[1]}</span>
        </div>
      )}

      <div className={cx('flex flex-col', shown === 'both' ? 'gap-1' : 'max-w-[720px] gap-4')}>
        {selecting && (
          <p className="pb-2 text-[13px] text-text-muted">
            물어볼 문단을 누르면 선택됩니다. 다시 누르면 선택이 풀립니다.
          </p>
        )}
        {article.paragraphs.map((p, i) => (
          <Selectable
            key={i}
            index={i}
            active={selecting}
            selected={selected.includes(i)}
            onToggle={onToggle}
          >
            <ParagraphRow paragraph={p} view={shown} swapped={swapped} lang={article.language} />
          </Selectable>
        ))}
      </div>
    </section>
  )
}

/** While the chat is open, a paragraph can be picked to ask about by clicking it. */
function Selectable({
  index,
  active,
  selected,
  onToggle,
  children,
}: {
  index: number
  active: boolean
  selected: boolean
  onToggle: (index: number) => void
  children: ReactNode
}) {
  if (!active) return <div id={`p-${String(index)}`}>{children}</div>
  return (
    <div
      id={`p-${String(index)}`}
      role="checkbox"
      aria-checked={selected}
      aria-label={`문단 ${String(index + 1)} 선택`}
      tabIndex={0}
      onClick={() => {
        onToggle(index)
      }}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          onToggle(index)
        }
      }}
      className={cx(
        'relative -mx-2 cursor-pointer rounded-md px-2 outline-none focus-visible:shadow-[0_0_0_3px_var(--focus-ring)]',
        selected ? 'bg-accent-subtle ring-1 ring-accent' : 'hover:ring-1 hover:ring-border-strong',
      )}
    >
      <span
        className={cx(
          'absolute top-2 -left-7 hidden size-5 items-center justify-center rounded-full text-[11px] tabular md:inline-flex',
          selected ? 'bg-accent text-accent-fg' : 'bg-bg-muted text-text-faint',
        )}
        aria-hidden="true"
      >
        {index + 1}
      </span>
      {children}
    </div>
  )
}

function ParagraphRow({
  paragraph,
  view,
  swapped,
  lang,
}: {
  paragraph: Paragraph
  view: View
  swapped: boolean
  lang: string | null
}) {
  const heading = paragraph.kind === 'heading'
  const text = cx(
    heading ? 'text-[17px] font-semibold' : 'text-[15px] leading-[1.75]',
    'whitespace-pre-line',
  )
  const original = (
    <p
      lang={lang ?? undefined}
      className={cx(
        text,
        // Under the translation on phones it is the reference, so it steps back further
        view === 'both' && 'text-[14px] text-text-muted md:text-[15px] md:text-text-secondary',
      )}
    >
      {paragraph.original}
    </p>
  )
  const translated = <p className={text}>{paragraph.translated || paragraph.original}</p>

  if (view === 'original') return original
  if (view === 'translated') return translated
  // Side by side on wide screens (original left), translation over a muted original on
  // phones; swapping flips both. A row highlight keeps a paragraph's halves together.
  return (
    <div
      className={cx(
        '-mx-3 grid gap-x-10 gap-y-2 rounded-md px-3 py-2.5 hover:bg-bg-subtle md:grid-cols-2',
        heading && 'pt-5',
      )}
    >
      <div className={swapped ? 'order-1 md:order-2' : 'order-2 md:order-1'}>{original}</div>
      <div className={swapped ? 'order-2 md:order-1' : 'order-1 md:order-2'}>{translated}</div>
    </div>
  )
}

function ArticlePinButton({ article }: { article: Article }) {
  const { toggle, pending } = useToggleArticlePin(article)
  return (
    <IconButton
      icon={article.pinned ? PinOff : Pin}
      label={article.pinned ? '고정 해제' : '맨 위에 고정'}
      size="sm"
      disabled={pending}
      onClick={toggle}
      className={article.pinned ? 'text-accent' : undefined}
    />
  )
}

function ArticleShareButton({ article }: { article: Article }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <IconButton
        icon={Share2}
        label="공유"
        size="sm"
        onClick={() => {
          setOpen(true)
        }}
      />
      <ShareDialog open={open} onOpenChange={setOpen} payload={articleShare(article)} />
    </>
  )
}

function Pending() {
  return (
    <div className="flex flex-col gap-4">
      <p className="inline-flex items-center gap-2 text-[14px] text-text-muted">
        <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
        번역하고 있습니다. 1~2분 걸릴 수 있습니다.
      </p>
      <div className="grid gap-x-10 gap-y-3 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
    </div>
  )
}

function Failed({ article }: { article: Article }) {
  const retry = useRetryArticle()
  const toast = useToast()
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-border px-5 py-4">
      <p className="text-[14px] text-danger">{FAILURE_MESSAGE[article.error ?? 'failed']}</p>
      <Button
        variant="secondary"
        size="sm"
        icon={RotateCw}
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
      >
        다시 번역
      </Button>
    </div>
  )
}

function ArticleSkeleton() {
  return (
    <div className="flex max-w-[820px] flex-col gap-3">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-24" />
    </div>
  )
}

function DeleteArticleDialog({
  article,
  open,
  onOpenChange,
}: {
  article: Article
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const remove = useDeleteArticle()
  const navigate = useNavigate()
  const toast = useToast()
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="기사를 삭제할까요?"
      description="원본 PDF와 번역이 함께 삭제됩니다."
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
              remove.mutate(article.id, {
                onSuccess: () => {
                  onOpenChange(false)
                  void navigate(
                    article.category_id ? `/news/categories/${article.category_id}` : '/news',
                  )
                },
                onError: (error) => {
                  toast({
                    title: '삭제하지 못했습니다',
                    description: errorMessage(error),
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
