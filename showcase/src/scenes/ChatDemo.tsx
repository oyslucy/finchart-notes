import { ArrowLeft, ArrowUp, RotateCcw, TriangleAlert, X } from 'lucide-react'

import { Bar, Collapse, Spinner, Stage, States, Stream, Window, type Act } from '../../kit'
import './chat.css'

// finchart-notes, the translation assistant. Corner bleed: an article open side by
// side, its PDF read badly in one place. The assistant opens with what it could
// not read; a paragraph is picked, the question typed and sent; it reads the page
// again and the wrong figure in the translation turns right. Revert and close
// take the page back to where the loop began.
//
// Real words: the address, the headline, the notice, the column heads, the one
// paragraph pair, the assistant's note, the question, the answer and the fix line.

type S = {
  panel: boolean
  selected: boolean
  draft: string
  sent: boolean
  thinking: boolean
  words: number
  fixed: boolean
  reverted: boolean
}

const ANSWER = '2쪽을 다시 읽고 문단 3을 고쳤습니다. 원문 표의 숫자는 3.2%입니다.'
const QUESTION = '숫자가 원문과 달라, 다시 읽어 줘'
const WORDS = ANSWER.split(' ').length

const initial: S = {
  panel: false,
  selected: false,
  draft: '',
  sent: false,
  thinking: false,
  words: 0,
  fixed: false,
  reverted: false,
}
const poster: S = { ...initial, panel: true, sent: true, words: WORDS, fixed: true }

const FILLER = [
  { en: [180, 120], ko: [170] },
  { en: [172, 96], ko: [150] },
]

async function script(a: Act<S>) {
  await a.wait(600)

  // 1. Open the assistant: it starts with what it could not read
  a.mark('open')
  await a.move({ at: 'chat-btn', x: 0.7, y: 0.7 })
  await a.click()
  await a.set({ panel: true })
  await a.wait(1000)

  // 2. Pick the paragraph whose figure looks wrong
  a.mark('pick')
  await a.move({ at: 'para', x: 0.75, y: 0.4 })
  await a.click()
  await a.set({ selected: true })
  await a.wait(400)

  // 3. Ask, and send
  a.mark('ask')
  await a.move({ at: 'field', x: 0.3, y: 0.5 })
  await a.click()
  await a.type('draft', QUESTION, { interval: 45 })
  await a.wait(250)
  await a.move({ at: 'send', x: 0.5, y: 0.6 })
  await a.click()
  await a.set({ sent: true, draft: '', selected: false, thinking: true })
  await a.wait(1100)

  // 4. The answer streams in, then the figure in the translation turns right
  a.mark('answer')
  await a.set({ thinking: false })
  for (let i = 1; i <= WORDS; i++) {
    a.put({ words: i })
    await a.wait(85)
  }
  await a.wait(300)
  await a.set({ fixed: true })
  await a.wait(2300)

  // 5. Revert and close: the start
  a.mark('reset')
  await a.move({ at: 'revert', x: 0.6, y: 0.6 })
  await a.click()
  await a.set({ fixed: false, reverted: true })
  await a.wait(700)
  await a.move({ at: 'close', x: 0.5, y: 0.5 })
  await a.click()
  await a.set({ panel: false })
  await a.wait(500)
  await a.snap({ sent: false, words: 0, reverted: false })
  await a.move({ at: 'chat-btn', x: 0.7, y: 0.7 })
  await a.wait(300)
}

export default function ChatDemo() {
  return (
    <Stage<S>
      width={760}
      height={440}
      initial={initial}
      poster={poster}
      script={script}
      accent="#7266d6"
      cursor={{ at: { at: 'chat-btn', x: 0.7, y: 0.7 } }}
      className="cd"
    >
      {(s) => (
        <Window url="finchart-notes.duckdns.org" className="cd-window" body={{ className: 'cd-body' }}>
          <div className="cd-article">
            <div className="cd-nav">
              <span className="cd-back">
                <ArrowLeft size={14} strokeWidth={1.5} />
                거시경제
              </span>
              <span className="cd-btn" data-target="chat-btn" data-cursor="pointer" data-hide={s.panel || undefined}>
                AI와 대화
              </span>
            </div>
            <h3 className="cd-title">연준, 금리 동결… 연내 인하 여지</h3>
            <div className="cd-notice">
              <TriangleAlert size={14} strokeWidth={1.75} />
              PDF에서 읽기 어려운 부분 1건이 보고되었습니다
            </div>
            <div className="cd-cols cd-cols--head">
              <span>원문</span>
              <span>한국어 번역</span>
            </div>
            {FILLER.map((p, i) => (
              <div key={i} className="cd-cols">
                <Bars widths={p.en} tone={2} />
                <Bars widths={p.ko} tone={3} />
              </div>
            ))}
            <div className="cd-cols cd-para" data-target="para" data-cursor="pointer" data-on={s.selected || undefined}>
              <span className="cd-num">3</span>
              <p className="cd-en">Core inflation was 3.2% in October.</p>
              <p className="cd-ko">
                10월 근원물가 상승률은{' '}
                <States
                  value={s.fixed ? 'fixed' : 'read'}
                  align="start"
                  className="cd-fig"
                  data-fixed={s.fixed || undefined}
                  states={{ read: <span>2.8%</span>, fixed: <span>3.2%</span> }}
                />
                였다.
              </p>
            </div>
            <div className="cd-cols">
              <Bars widths={[176, 150, 60]} tone={2} />
              <Bars widths={[160, 92]} tone={3} />
            </div>
          </div>

          <aside className="cd-panel" data-open={s.panel || undefined}>
            <header className="cd-panel__head">
              <span>번역 도우미</span>
              <span className="cd-close" data-target="close" data-cursor="pointer">
                <X size={14} strokeWidth={1.75} />
              </span>
            </header>
            <div className="cd-thread">
              <div className="cd-note">
                <TriangleAlert size={14} strokeWidth={1.75} className="cd-note__icon" />
                <span>2쪽: 글씨가 작아 표의 숫자를 일부 읽기 어려웠습니다.</span>
              </div>
              <Collapse open={s.sent} reveal="drop" from="below">
                <div className="cd-mine">
                  <span className="cd-chip">문단 3</span>
                  <span className="cd-bubble">{QUESTION}</span>
                </div>
              </Collapse>
              <Collapse open={s.sent} reveal="drop" from="below">
                <div className="cd-reply">
                  <States
                    value={s.thinking ? 'thinking' : 'answer'}
                    align="start"
                    states={{
                      thinking: (
                        <span className="cd-thinking">
                          <Spinner size={12} />
                          읽고 있습니다…
                        </span>
                      ),
                      answer: <Stream text={ANSWER} count={s.words} className="cd-answer" />,
                    }}
                  />
                  <span className="cd-fix" data-show={(s.fixed || s.reverted) || undefined}>
                    {s.reverted ? '되돌린 수정' : '고친 문단'}
                    <span className="cd-chip">문단 3</span>
                    <span className="cd-revert" data-target="revert" data-cursor="pointer" data-gone={s.reverted || undefined}>
                      <RotateCcw size={12} strokeWidth={2} />
                      되돌리기
                    </span>
                  </span>
                </div>
              </Collapse>
            </div>
            <div className="cd-composer">
              <span className="cd-chip cd-chip--pick" data-show={s.selected || undefined}>
                문단 3
              </span>
              <div className="cd-field">
                <span className="cd-input" data-target="field" data-cursor="ibeam">
                  {s.draft || <span className="cd-placeholder">무엇이 이상한가요?</span>}
                </span>
                <span className="cd-send" data-target="send" data-cursor="pointer" data-on={s.draft ? true : undefined}>
                  <ArrowUp size={14} strokeWidth={2} />
                </span>
              </div>
            </div>
          </aside>
        </Window>
      )}
    </Stage>
  )
}

function Bars({ widths, tone }: { widths: number[]; tone: 2 | 3 }) {
  return (
    <div className="cd-bars">
      {widths.map((w, i) => (
        <Bar key={i} w={w} h={6} tone={tone} />
      ))}
    </div>
  )
}
