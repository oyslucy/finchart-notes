import { useQuery } from '@tanstack/react-query'
import { Copy, Download, Share2 } from 'lucide-react'

import { Button } from '../../components/ui/Button.tsx'
import { Dialog } from '../../components/ui/Dialog.tsx'
import { useToast } from '../../components/ui/toast-context.ts'
import type { SharePayload } from './shareText.ts'

interface ShareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  payload: SharePayload
}

async function loadImage(url: string, name: string): Promise<File> {
  const response = await fetch(url, { credentials: 'same-origin' })
  if (!response.ok) throw new Error(String(response.status))
  const blob = await response.blob()
  return new File([blob], name, { type: blob.type || 'image/png' })
}

/** The OS share sheet where the browser has one (phones: KakaoTalk, Telegram, ...),
 * otherwise copy and save. The image loads when the dialog opens, so the share call
 * still runs inside the click that asked for it. */
export function ShareDialog({ open, onOpenChange, payload }: ShareDialogProps) {
  const toast = useToast()
  const image = useQuery({
    queryKey: ['share-image', payload.imageUrl],
    queryFn: () => loadImage(payload.imageUrl ?? '', payload.fileName ?? 'chart.png'),
    enabled: open && Boolean(payload.imageUrl),
    staleTime: Infinity,
  })
  const canShare = typeof navigator.share === 'function'
  const files = image.data ? [image.data] : []
  // Typed as always present, but missing in browsers without Web Share.
  const withFiles = files.length > 0 && 'canShare' in navigator && navigator.canShare({ files })

  const share = () => {
    const data: ShareData = { title: payload.title, text: payload.text }
    if (withFiles) data.files = files
    navigator.share(data).then(
      () => {
        onOpenChange(false)
      },
      (error: unknown) => {
        // Closing the share sheet is not an error worth reporting.
        if (error instanceof DOMException && error.name === 'AbortError') return
        toast({
          title: '공유하지 못했습니다',
          description: '텍스트 복사를 써 주세요.',
          tone: 'danger',
        })
      },
    )
  }

  const copy = () => {
    navigator.clipboard.writeText(payload.text).then(
      () => {
        toast({ title: '복사했습니다', description: '카카오톡이나 텔레그램에 붙여 넣으세요.' })
      },
      () => {
        toast({ title: '복사하지 못했습니다', tone: 'danger' })
      },
    )
  }

  const waitingForImage = Boolean(payload.imageUrl) && image.isPending

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="공유"
      description={
        canShare
          ? '카카오톡, 텔레그램 등 기기에 설치된 앱으로 보냅니다.'
          : '이 브라우저는 공유 창을 지원하지 않습니다. 복사하거나 저장해서 보내 주세요.'
      }
      footer={
        <>
          {payload.imageUrl && (
            <a
              href={payload.imageUrl}
              download={payload.fileName}
              className="inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-[14px] text-text-secondary hover:bg-bg-muted hover:text-text"
            >
              <Download size={16} aria-hidden="true" />
              이미지 저장
            </a>
          )}
          <Button variant={canShare ? 'secondary' : 'primary'} icon={Copy} onClick={copy}>
            텍스트 복사
          </Button>
          {canShare && (
            <Button variant="primary" icon={Share2} disabled={waitingForImage} onClick={share}>
              {waitingForImage ? '준비 중…' : '공유하기'}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-1">
        {payload.imageUrl && (
          <img
            src={payload.imageUrl}
            alt=""
            className="max-h-40 w-full rounded-md border border-border object-contain"
          />
        )}
        <p className="max-h-56 overflow-y-auto rounded-md border border-border bg-bg-subtle px-3 py-2.5 text-[13px] leading-relaxed whitespace-pre-line text-text-secondary">
          {payload.text}
        </p>
        {payload.imageUrl && canShare && image.isSuccess && !withFiles && (
          <p className="text-[12px] text-text-faint">
            이 브라우저는 이미지 첨부를 지원하지 않아 텍스트만 보냅니다. 이미지는 따로 저장해 보내
            주세요.
          </p>
        )}
      </div>
    </Dialog>
  )
}
