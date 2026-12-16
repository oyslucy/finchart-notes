import { Download } from 'lucide-react'
import { useState } from 'react'
import { flushSync } from 'react-dom'

import { Button } from '../../components/ui/Button.tsx'
import { Dialog } from '../../components/ui/Dialog.tsx'
import { cx } from '../../design/cx.ts'
import type { Article } from '../../lib/types.ts'
import type { PrintLayout } from './PrintArticle.tsx'

const LAYOUTS: { value: PrintLayout; label: string; description: string }[] = [
  { value: 'both', label: '원문 + 번역', description: '문단마다 원문과 번역을 나란히 놓습니다.' },
  { value: 'translated', label: '번역만', description: '한국어 번역만 담습니다.' },
  { value: 'original', label: '원문만', description: '원문만 담습니다.' },
]

/** Asks what the PDF should hold (original, translation or both), then hands it to `onExport`. */
export function ArticleExportButton({
  article,
  onExport,
}: {
  article: Article
  onExport: (layout: PrintLayout) => void
}) {
  const [open, setOpen] = useState(false)
  const [layout, setLayout] = useState<PrintLayout>('both')
  // An article already in Korean has no translation to put beside it.
  const bilingual = article.paragraphs.some((p) => p.translated.trim())

  const print = () => {
    // Close the dialog before the print dialog snapshots the page.
    flushSync(() => {
      setOpen(false)
    })
    onExport(bilingual ? layout : 'original')
  }

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        icon={Download}
        onClick={() => {
          if (bilingual) setOpen(true)
          else print()
        }}
      >
        번역 PDF
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="PDF로 내보내기"
        description="인쇄 창에서 'PDF로 저장'을 고르면 파일로 받을 수 있습니다."
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setOpen(false)
              }}
            >
              취소
            </Button>
            <Button variant="primary" onClick={print}>
              PDF로 내보내기
            </Button>
          </>
        }
      >
        <div role="radiogroup" aria-label="담을 내용" className="flex flex-col gap-2 pb-1">
          {LAYOUTS.map((l) => (
            <button
              key={l.value}
              type="button"
              role="radio"
              aria-checked={layout === l.value}
              onClick={() => {
                setLayout(l.value)
              }}
              className={cx(
                'flex flex-col items-start gap-0.5 rounded-md border px-4 py-3 text-left transition-colors duration-150',
                layout === l.value
                  ? 'border-accent bg-accent-subtle'
                  : 'border-border hover:border-border-strong',
              )}
            >
              <span
                className={cx(
                  'text-[14px] font-medium',
                  layout === l.value ? 'text-accent' : 'text-text',
                )}
              >
                {l.label}
              </span>
              <span className="text-[13px] text-text-muted">{l.description}</span>
            </button>
          ))}
        </div>
      </Dialog>
    </>
  )
}
