import { useCallback, useRef, useState, type ReactNode } from 'react'

import { FadingList, SearchBox, StickyComposer } from '../../components/ui/HubLayout.tsx'
import { useSlashToSearch } from '../../lib/useSlashToSearch.ts'
import { useToast } from '../../components/ui/toast-context.ts'
import { useBoards } from '../boards/queries.ts'
import { HomeComposer } from './HomeComposer.tsx'
import { useQuickUpload, useRecentCards } from './queries.ts'
import { uploadFailed } from './uploadToast.ts'
import { THUMBNAIL_GRID as GRID, ThumbnailCard, ThumbnailSkeleton } from './ThumbnailCard.tsx'
import { useDebounced } from '../../lib/useDebounced.ts'

const BOARD_KEY = 'finchart-home-board'

function readStoredBoard(): string | null {
  try {
    return localStorage.getItem(BOARD_KEY)
  } catch {
    return null
  }
}

/** Uploads files one after another to the chosen board and tracks how many are left. */
function useComposerUploads(boardId: string | null, onBoardCreated: (id: string) => void) {
  const upload = useQuickUpload()
  const toast = useToast()
  const [pending, setPending] = useState(0)

  const onFiles = useCallback(
    // Named so a failed file's retry goes through the same queue
    function run(files: File[]) {
      setPending((n) => n + files.length)
      let target = boardId
      void files.reduce(async (previous, file) => {
        await previous
        try {
          const { target: used, result } = await upload.mutateAsync({ boardId: target, file })
          if (target !== used) {
            target = used
            onBoardCreated(used)
          }
          toast(
            result.duplicate
              ? { title: '이미 올린 이미지라 기존 분석을 불러왔습니다' }
              : { title: '카드를 추가했습니다', description: result.card.title, tone: 'success' },
          )
        } catch (error) {
          toast(
            uploadFailed(file, error, () => {
              run([file])
            }),
          )
        } finally {
          setPending((n) => n - 1)
        }
      }, Promise.resolve())
    },
    [boardId, upload, toast, onBoardCreated],
  )

  return { onFiles, pending }
}

/** Chart uploads plus recent cards; the hero comes from the page (home or all charts). */
export function ChartHub({ hero }: { hero: ReactNode }) {
  const boards = useBoards()
  const [input, setInput] = useState('')
  const query = useDebounced(input.trim(), 250)
  const cards = useRecentCards(query)
  const searchRef = useRef<HTMLInputElement>(null)
  const [storedBoard, setStoredBoard] = useState(readStoredBoard)
  const boardList = boards.data ?? []
  const selectedBoard = boardList.find((b) => b.id === storedBoard)?.id ?? boardList[0]?.id ?? null
  const selectBoard = useCallback((id: string) => {
    setStoredBoard(id)
    try {
      localStorage.setItem(BOARD_KEY, id)
    } catch {
      // Not persisted in private mode; the choice still applies for this visit.
    }
  }, [])
  const { onFiles, pending } = useComposerUploads(selectedBoard, selectBoard)

  useSlashToSearch(searchRef)

  const count = cards.data?.length ?? 0
  const searching = query.length > 0

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-24 md:px-10">
      <div className="flex justify-end pt-4 md:pt-6">
        <SearchBox
          ref={searchRef}
          value={input}
          onChange={setInput}
          label="카드 검색"
          placeholder="제목, 해설, 메모, 보드 이름 검색"
        />
      </div>

      {hero}

      <StickyComposer>
        <HomeComposer
          boards={boardList}
          selectedId={selectedBoard}
          onSelect={selectBoard}
          onFiles={onFiles}
          busy={pending > 0}
        />
      </StickyComposer>

      <FadingList className="mt-[16dvh] flex flex-col gap-4">
        <h2 className="flex items-baseline gap-2 text-[15px] text-text-secondary">
          {searching ? `‘${query}’ 검색 결과` : '최근 카드'}
          {cards.isSuccess && (
            <span className="text-[13px] text-text-faint tabular" aria-live="polite">
              {count}장
            </span>
          )}
          {count > 0 && (
            <span className="ml-auto hidden text-[12px] text-text-faint md:inline">
              카드를 끌어 다른 보드에 놓으면 옮겨집니다
            </span>
          )}
        </h2>

        {cards.isPending && (
          <ul className={GRID}>
            {Array.from({ length: 8 }, (_, i) => (
              <ThumbnailSkeleton key={i} />
            ))}
          </ul>
        )}

        {cards.isError && (
          <p className="text-[14px] text-danger">
            카드를 불러오지 못했습니다. {cards.error.message}
          </p>
        )}

        {cards.isSuccess && count === 0 && pending === 0 && (
          <EmptyState
            searching={searching}
            hasBoards={boards.isPending || (boards.data?.length ?? 0) > 0}
          />
        )}

        {cards.isSuccess && (count > 0 || pending > 0) && (
          <ul className={GRID}>
            {!searching &&
              Array.from({ length: pending }, (_, i) => (
                <ThumbnailSkeleton
                  key={`pending-${String(i)}`}
                  label={i === 0 ? '분석 중' : '대기 중'}
                />
              ))}
            {cards.data.map((card, index) => (
              <ThumbnailCard
                key={card.id}
                card={card}
                index={index}
                boardTitle={card.board_title}
              />
            ))}
          </ul>
        )}
      </FadingList>
    </div>
  )
}

function EmptyState({ searching, hasBoards }: { searching: boolean; hasBoards: boolean }) {
  const [title, body] = searching
    ? [
        '검색 결과가 없습니다',
        '다른 단어로 찾아보세요. 제목, 해설, 핵심 관찰, 메모, 보드 이름에서 찾습니다.',
      ]
    : hasBoards
      ? ['아직 카드가 없습니다', '위에서 보드를 고르고 차트 스크린샷을 올려보세요.']
      : [
          '첫 스크린샷을 올려보세요',
          '위 칸에 끌어다 놓거나 붙여넣으면 됩니다. 보드가 없으면 Inbox를 만들어 저장합니다.',
        ]
  return (
    <div className="mx-auto flex max-w-[420px] flex-col gap-2 pt-12 text-center">
      <h2 className="text-[20px]">{title}</h2>
      <p className="text-[14px] text-text-muted">{body}</p>
    </div>
  )
}
