import { ArrowLeft, FileText, FileUp, ImageUp } from 'lucide-react'

import { Bar, Collapse, Segmented, Spinner, Stage, States, Window, type Act } from '../../kit'
import { Candles } from './Candles'
import { DragImage, GHOST, type Ghost } from './WebDemo'
import './web.css'
import './news.css'

// finchart-notes, news translation. Same corner bleed as the web demo: a PDF sits
// on the desktop beside the app. On the home screen the switch goes from charts to
// news, the PDF is dragged onto the upload bar, a row arrives translating and
// settles as the Korean headline; opening it shows the original and the
// translation side by side. Back, and the switch returns to charts: the start.
//
// Real words: the address, the switch, the upload hint, three categories, the
// file name, the new row's headline and summary, and one paragraph pair.

type Mode = 'chart' | 'news'
type S = { mode: Mode; added: boolean; done: boolean; open: boolean; ghost: Ghost }

const initial: S = { mode: 'chart', added: false, done: false, open: false, ghost: GHOST }
const poster: S = { mode: 'news', added: true, done: true, open: true, ghost: GHOST }

const FILE = 'Fed.pdf'
const ROWS = [
  { title: 150, meta: 96 },
  { title: 190, meta: 80 },
  { title: 132, meta: 104 },
]
const PAIRS = [
  { en: [228, 214, 160], ko: [220, 190] },
  { en: [222, 230, 110], ko: [214, 150] },
]

async function script(a: Act<S>) {
  await a.wait(700)

  // 1. From charts to news on the home switch
  a.mark('switch')
  await a.move({ at: 'seg-news', x: 0.78, y: 0.75 })
  await a.click()
  await a.set({ mode: 'news' })
  await a.wait(700)

  // 2. Carry the PDF onto the upload bar
  a.mark('drag')
  const icon = a.rect('desk-icon')
  const file = a.rect('desk-file')
  const grab = { x: icon.x + icon.width / 2, y: icon.y + icon.height * 0.55 }
  await a.move(grab)
  await a.wait(200)
  const off = { x: grab.x - file.x, y: grab.y - file.y }
  const drop = a.rect('drop')
  await a.drag(
    { x: drop.x + drop.width * 0.42, y: drop.y + drop.height * 0.34 },
    (at) => {
      a.put({ ghost: { on: true, dropped: false, off, at } })
    },
    { duration: 1200, cursor: 'preserve' },
  )

  // 3. A row arrives translating, then settles as the Korean headline
  a.mark('drop')
  await a.set((s) => ({ added: true, ghost: { ...s.ghost, dropped: true } }))
  await a.wait(1500)
  a.mark('done')
  await a.set({ done: true })
  await a.wait(900)

  // 4. Open it: the original and the translation, paragraph by paragraph
  a.mark('open')
  await a.move({ at: 'new-row', x: 0.3, y: 0.4 })
  await a.click()
  await a.set({ open: true })
  await a.wait(2700)

  // 5. Back to the list, and back to charts: the start
  a.mark('back')
  await a.move('back')
  await a.click()
  await a.set({ open: false })
  await a.wait(500)
  await a.move({ at: 'seg-chart', x: 0.78, y: 0.75 })
  await a.click()
  await a.set({ mode: 'chart' })
  await a.wait(600)
  await a.snap({ added: false, done: false, ghost: GHOST })
  // Rest where the loop starts, on the news side of the switch
  await a.move({ at: 'seg-news', x: 0.78, y: 0.75 })
  await a.wait(300)
}

export default function NewsDemo() {
  return (
    <Stage<S>
      width={760}
      height={440}
      initial={initial}
      poster={poster}
      script={script}
      accent="#7266d6"
      cursor={{ at: { at: 'seg-news', x: 0.78, y: 0.75 } }}
      className="wd nd"
    >
      {(s) => {
        const news = s.mode === 'news'
        const lifted = s.ghost.on && !s.ghost.dropped
        return (
          <>
            <div className="wd-desk" data-target="desk-file" data-lifted={lifted || undefined}>
              <span className="wd-desk__icon nd-pdf" data-target="desk-icon">
                <PdfIcon />
              </span>
              <span className="wd-desk__name">{FILE}</span>
            </div>

            <Window url="finchart-notes.duckdns.org" className="wd-window" body={{ className: 'wd-body' }}>
              <div className="nd-switch">
                <Segmented
                  items={['차트 분석', '뉴스 번역']}
                  value={news ? 1 : 0}
                  targets={['seg-chart', 'seg-news']}
                  cursor="pointer"
                />
              </div>

              <div className="wd-composer" data-target="drop" data-drop>
                <div className="wd-composer__top">
                  <States
                    value={s.mode}
                    align="start"
                    className="nd-hint"
                    states={{
                      chart: (
                        <span className="nd-hint__row">
                          <ImageUp size={18} strokeWidth={1.5} className="wd-composer__icon" />
                          <span className="wd-composer__hint">스크린샷을 끌어다 놓으세요</span>
                        </span>
                      ),
                      news: (
                        <span className="nd-hint__row">
                          <FileUp size={18} strokeWidth={1.5} className="wd-composer__icon" />
                          <span className="wd-composer__hint">뉴스 PDF를 끌어다 놓으세요</span>
                        </span>
                      ),
                    }}
                  />
                  <Bar w={52} h={7} tone={2} style={{ marginLeft: 'auto' }} />
                </div>
                <div className="wd-chips">
                  <States
                    value={s.mode}
                    align="start"
                    states={{
                      chart: (
                        <span className="nd-chips">
                          <span className="wd-chip" data-on>반도체</span>
                          <span className="wd-chip">IT</span>
                          <span className="wd-chip">2차전지</span>
                        </span>
                      ),
                      news: (
                        <span className="nd-chips">
                          <span className="wd-chip" data-on>거시경제</span>
                          <span className="wd-chip">반도체</span>
                          <span className="wd-chip">IT</span>
                        </span>
                      ),
                    }}
                  />
                </div>
              </div>

              <Bar w={56} h={7} tone={2} className="wd-label" />

              <div className="nd-lists">
                <div className="nd-grid" data-show={!news || undefined}>
                  {[11, 23, 5].map((seed) => (
                    <div key={seed} className="nd-card">
                      <div className="wd-thumb">
                        <Candles width={170} height={110} seed={seed} muted />
                      </div>
                      <div className="wd-text">
                        <Bar w={104} h={7} tone={3} />
                        <Bar w={70} h={6} tone={2} />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="nd-list" data-show={news || undefined}>
                  <Collapse open={s.added} reveal="drop">
                    <div className="nd-row nd-row--new" data-target="new-row">
                      <FileText size={16} strokeWidth={1.5} className="nd-row__icon" />
                      <div className="nd-row__text">
                        <States
                          value={s.done ? 'done' : 'pending'}
                          align="start"
                          states={{
                            pending: <span className="nd-row__title nd-row__title--file">{FILE}</span>,
                            done: <span className="nd-row__title">연준, 금리 동결… 연내 인하 여지</span>,
                          }}
                        />
                        <States
                          value={s.done ? 'done' : 'pending'}
                          align="start"
                          states={{
                            pending: (
                              <span className="nd-row__status">
                                <Spinner size={12} />
                                번역 중
                              </span>
                            ),
                            done: <span className="nd-row__meta"><span className="nd-tag">거시경제</span>Reuters · 2쪽</span>,
                          }}
                        />
                      </div>
                    </div>
                  </Collapse>
                  {ROWS.map((r, i) => (
                    <div key={i} className="nd-row">
                      <FileText size={16} strokeWidth={1.5} className="nd-row__icon" />
                      <div className="nd-row__text">
                        <Bar w={r.title} h={7} tone={3} />
                        <Bar w={r.meta} h={6} tone={2} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <article className="nd-article" data-open={s.open || undefined}>
                <span className="nd-back" data-target="back" data-cursor="pointer">
                  <ArrowLeft size={15} strokeWidth={1.5} />
                  거시경제
                </span>
                <Bar w={110} h={6} tone={2} />
                <h3 className="nd-article__title">연준, 금리 동결… 연내 인하 여지</h3>
                <div className="nd-cols nd-cols--head">
                  <span>원문</span>
                  <span>한국어 번역</span>
                </div>
                <div className="nd-cols">
                  <p className="nd-en">The Fed held rates steady on Wednesday.</p>
                  <p className="nd-ko">연준은 수요일 기준금리를 동결했다.</p>
                </div>
                {PAIRS.map((p, i) => (
                  <div key={i} className="nd-cols">
                    <div className="nd-bars">
                      {p.en.map((w, j) => (
                        <Bar key={j} w={w} h={6} tone={2} />
                      ))}
                    </div>
                    <div className="nd-bars">
                      {p.ko.map((w, j) => (
                        <Bar key={j} w={w} h={6} tone={3} />
                      ))}
                    </div>
                  </div>
                ))}
              </article>
            </Window>

            <DragImage ghost={s.ghost}>
              <span className="wd-desk__icon nd-pdf">
                <PdfIcon />
              </span>
              <span className="wd-drag__name">{FILE}</span>
            </DragImage>
          </>
        )
      }}
    </Stage>
  )
}

/** A news PDF's first page: masthead, headline, two text columns, a red PDF tag. */
function PdfIcon() {
  return (
    <span className="nd-page">
      <i className="nd-page__mast" />
      <i className="nd-page__head" />
      <span className="nd-page__cols">
        {[0, 1].map((c) => (
          <span key={c}>
            {[0, 1, 2, 3].map((l) => (
              <i key={l} />
            ))}
          </span>
        ))}
      </span>
      <b className="nd-page__tag">PDF</b>
    </span>
  )
}
