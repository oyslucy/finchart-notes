import { useCallback, useState } from 'react'

import { useToast } from '../../components/ui/toast-context.ts'
import { errorMessage, isRetryable } from '../../lib/api.ts'
import { useUploadArticle } from './queries.ts'

/** Sends PDFs one after another; each returns at once and translates on the server. */
export function useNewsUploads(categoryId: string | null) {
  const upload = useUploadArticle()
  const toast = useToast()
  const [pending, setPending] = useState(0)

  const onFiles = useCallback(
    // Named so a failed file's retry goes through the same queue
    function run(files: File[]) {
      setPending((n) => n + files.length)
      void files.reduce(async (previous, file) => {
        await previous
        try {
          const { duplicate } = await upload.mutateAsync({ file, categoryId })
          if (duplicate) toast({ title: '이미 올린 PDF라 기존 번역을 불러왔습니다' })
        } catch (error) {
          toast({
            title: `${file.name} 업로드 실패`,
            description: errorMessage(error),
            tone: 'danger',
            ...(isRetryable(error) && {
              action: {
                label: '다시 시도',
                onClick: () => {
                  run([file])
                },
              },
            }),
          })
        } finally {
          setPending((n) => n - 1)
        }
      }, Promise.resolve())
    },
    [upload, toast, categoryId],
  )

  return { onFiles, pending }
}
