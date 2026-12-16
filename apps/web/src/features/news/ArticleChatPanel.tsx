import { ArrowUp, LoaderCircle, RotateCcw, Sparkles, TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { IconButton } from '../../components/ui/IconButton.tsx'
import { useToast } from '../../components/ui/toast-context.ts'
import { cx } from '../../design/cx.ts'
import { errorMessage } from '../../lib/api.ts'
import type { Article, ArticleMessage } from '../../lib/types.ts'
import { useArticleMessages, useAskAboutArticle, useChatQuota, useRevertFixes } from './chat.ts'

interface ChatPanelProps {
  article: Article
  selected: number[]
  onDeselect: (index: number) => void
  onClearSelection: () => void
  onClose: () => void
}

const SUGGESTIONS = {
  selected: ['선택한 문단을 다시 번역해 줘', '선택한 부분 원문을 다시 읽어 줘'],
  none: ['이 파일 화질이나 글씨 상태는 어때?', '번역이 어색한 문단이 있으면 알려 줘'],
}

/** Paragraph numbers as people count them (the API counts from 0). */
const label = (index: number) => `문단 ${String(index + 1)}`

function scrollToParagraph(index: number) {
  document
    .getElementById(`p-${String(index)}`)
    ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

/** Talk with the model about this article: what it could not read, and fixes on request. */
export function ArticleChatPanel(props: ChatPanelProps) {
  const { article, onClose } = props
  const messages = useArticleMessages(article.id, true)
  const quota = useChatQuota(true)
  const ask = useAskAboutArticle(article.id)
  const listRef = useRef<HTMLDivElement>(null)
  const count = messages.data?.length ?? 0

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [count, ask.isPending])

  return (
    <aside
      aria-label="번역 도우미"
      // Phones: the lower part of the screen, so paragraphs stay visible to pick above it.
      data-print-hide
      className="fixed inset-x-0 bottom-0 z-40 flex h-[62dvh] flex-col rounded-t-xl border-t border-border bg-surface shadow-pop md:inset-y-0 md:right-0 md:left-auto md:h-auto md:w-[400px] md:rounded-none md:border-t-0 md:border-l"
    >
      <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex flex-col">
          <h2 className="inline-flex items-center gap-1.5 text-[15px] font-semibold">
            <Sparkles size={16} className="text-accent" aria-hidden="true" />
            번역 도우미
          </h2>
          {quota.data && (
            <p className="text-[12px] text-text-faint">오늘 남은 질문 {quota.data.remaining}회</p>
          )}
        </div>
        <IconButton icon={X} label="닫기" size="sm" onClick={onClose} />
      </header>

      <div ref={listRef} className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
        <IntroMessage notes={article.notes} />
        {messages.data?.map((m) => (
          <MessageBubble key={m.id} articleId={article.id} message={m} />
        ))}
        {ask.isPending && (
          <>
            <Bubble
              role="user"
              text={ask.variables.content}
              paragraphs={ask.variables.paragraphs}
            />
            <p className="inline-flex items-center gap-2 text-[13px] text-text-muted">
              <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
              읽고 있습니다…
            </p>
          </>
        )}
      </div>

      <Composer
        {...props}
        pending={ask.isPending}
        exhausted={quota.data?.remaining === 0}
        ask={ask.mutate}
      />
    </aside>
  )
}

function IntroMessage({ notes }: { notes: string[] }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-bg-subtle px-3.5 py-3 text-[14px] leading-relaxed">
      {notes.length > 0 ? (
        <>
          <p className="inline-flex items-center gap-1.5 font-medium text-text">
            <TriangleAlert size={15} className="text-danger" aria-hidden="true" />
            번역하면서 읽기 어려웠던 부분이 있습니다
          </p>
          <ul className="flex flex-col gap-1 text-text-secondary">
            {notes.map((note, i) => (
              <li key={i}>· {note}</li>
            ))}
          </ul>
          <p className="text-text-muted">
            해당 문단을 골라 다시 읽어 달라고 하거나, 더 선명한 PDF(스캔이나 캡처가 아닌 글자 PDF)를
            올려 보세요.
          </p>
        </>
      ) : (
        <p className="text-text-secondary">
          번역하면서 특별히 읽기 어려운 부분은 보고되지 않았습니다. 이상한 문단을 골라 물어보거나
          다시 번역해 달라고 하세요.
        </p>
      )}
    </div>
  )
}

function Bubble({
  role,
  text,
  paragraphs,
}: {
  role: 'user' | 'assistant'
  text: string
  paragraphs: number[]
}) {
  return (
    <div className={cx('flex flex-col gap-1.5', role === 'user' ? 'items-end' : 'items-start')}>
      {paragraphs.length > 0 && <ParagraphChips indexes={paragraphs} />}
      <p
        className={cx(
          'max-w-[90%] rounded-lg px-3.5 py-2.5 text-[14px] leading-relaxed whitespace-pre-line',
          role === 'user' ? 'bg-accent text-accent-fg' : 'bg-bg-subtle text-text',
        )}
      >
        {text}
      </p>
    </div>
  )
}

function ParagraphChips({ indexes }: { indexes: number[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {indexes.map((i) => (
        <button
          key={i}
          type="button"
          onClick={() => {
            scrollToParagraph(i)
          }}
          className="rounded-sm bg-bg-muted px-1.5 py-px text-[12px] text-text-muted hover:text-text"
        >
          {label(i)}
        </button>
      ))}
    </div>
  )
}

function MessageBubble({ articleId, message }: { articleId: string; message: ArticleMessage }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Bubble role={message.role} text={message.content} paragraphs={message.paragraphs} />
      {message.fixes.length > 0 && <FixSummary articleId={articleId} message={message} />}
    </div>
  )
}

function FixSummary({ articleId, message }: { articleId: string; message: ArticleMessage }) {
  const revert = useRevertFixes(articleId)
  const toast = useToast()
  return (
    <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
      <span>{message.reverted ? '되돌린 수정:' : '고친 문단:'}</span>
      <ParagraphChips indexes={message.fixes.map((f) => f.index)} />
      {!message.reverted && (
        <button
          type="button"
          disabled={revert.isPending}
          onClick={() => {
            revert.mutate(message.id, {
              onSuccess: () => {
                toast({ title: '수정 전으로 되돌렸습니다' })
              },
              onError: (error) => {
                toast({
                  title: '되돌리지 못했습니다',
                  description: errorMessage(error),
                  tone: 'danger',
                })
              },
            })
          }}
          className="inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-accent hover:bg-accent-subtle disabled:opacity-45"
        >
          <RotateCcw size={12} aria-hidden="true" />
          되돌리기
        </button>
      )}
    </div>
  )
}

function Composer({
  selected,
  onDeselect,
  onClearSelection,
  pending,
  exhausted,
  ask,
}: ChatPanelProps & {
  pending: boolean
  exhausted: boolean
  ask: ReturnType<typeof useAskAboutArticle>['mutate']
}) {
  const [text, setText] = useState('')
  const toast = useToast()
  const disabled = pending || exhausted

  const send = (content: string) => {
    const trimmed = content.trim()
    if (!trimmed || disabled) return
    ask(
      { content: trimmed, paragraphs: selected },
      {
        onSuccess: () => {
          setText('')
          onClearSelection()
        },
        onError: (error) => {
          toast({ title: '보내지 못했습니다', description: errorMessage(error), tone: 'danger' })
        },
      },
    )
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends; Shift+Enter (and Enter while composing Korean) does not.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      send(text)
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border px-4 pt-3 pb-4">
      {selected.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1">
          {selected.map((i) => (
            <span
              key={i}
              className="inline-flex items-center gap-0.5 rounded-sm bg-accent-subtle py-px pr-0.5 pl-1.5 text-[12px] text-accent"
            >
              {label(i)}
              <button
                type="button"
                aria-label={`${label(i)} 선택 해제`}
                onClick={() => {
                  onDeselect(i)
                }}
                className="rounded-sm p-0.5 hover:bg-accent-subtle-hover"
              >
                <X size={11} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-[12px] text-text-faint">
          본문에서 문단을 골라 그 부분만 물어볼 수 있습니다.
        </p>
      )}
      {!text && (
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS[selected.length > 0 ? 'selected' : 'none'].map((s) => (
            <button
              key={s}
              type="button"
              disabled={disabled}
              onClick={() => {
                send(s)
              }}
              className="rounded-full border border-border px-2.5 py-1 text-[12px] text-text-secondary hover:border-border-strong hover:text-text disabled:opacity-45"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2">
        <textarea
          aria-label="질문"
          rows={2}
          value={text}
          maxLength={2000}
          disabled={exhausted}
          placeholder={
            exhausted ? '오늘 질문 횟수를 모두 썼습니다' : '예: 3번째 표의 숫자가 원문과 달라'
          }
          onChange={(e) => {
            setText(e.target.value)
          }}
          onKeyDown={onKeyDown}
          className="min-h-[44px] flex-1 resize-none rounded-md border border-border bg-surface px-3 py-2 text-[14px] placeholder:text-text-faint focus:border-accent focus:shadow-[0_0_0_3px_var(--focus-ring)] focus:outline-none"
        />
        <IconButton
          icon={ArrowUp}
          label="보내기"
          disabled={disabled || !text.trim()}
          onClick={() => {
            send(text)
          }}
          className="bg-accent text-accent-fg hover:bg-accent-hover disabled:bg-bg-muted disabled:text-text-faint"
        />
      </div>
    </div>
  )
}
