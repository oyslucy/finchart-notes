import { ChartLine, Newspaper } from 'lucide-react'
import { useSearchParams } from 'react-router'

import { Hero } from '../components/ui/HubLayout.tsx'
import { cx } from '../design/cx.ts'
import { ChartHub } from '../features/cards/ChartHub.tsx'
import { NewsHub } from '../features/news/NewsHub.tsx'

type Mode = 'chart' | 'news'

const MODE_KEY = 'finchart-home-mode'

const MODES = [
  {
    value: 'chart',
    label: '차트 분석',
    icon: ChartLine,
    title: '어떤 차트를 정리할까요?',
    subtitle: '스크린샷을 올리면 메인 차트만 잘라 해설을 붙여 둡니다.',
  },
  {
    value: 'news',
    label: '뉴스 번역',
    icon: Newspaper,
    title: '어떤 기사를 번역할까요?',
    subtitle: '뉴스 PDF를 올리면 원문과 한국어 번역을 문단별로 나란히 보여 드립니다.',
  },
] as const

function storedMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === 'news' ? 'news' : 'chart'
  } catch {
    return 'chart'
  }
}

/** Pick chart analysis or news translation; ?mode= wins over the remembered choice. */
function useMode(): [Mode, (mode: Mode) => void] {
  const [params, setParams] = useSearchParams()
  const fromUrl = params.get('mode')
  const mode: Mode = fromUrl === 'news' || fromUrl === 'chart' ? fromUrl : storedMode()
  const choose = (next: Mode) => {
    try {
      localStorage.setItem(MODE_KEY, next)
    } catch {
      // Remembered only through the URL in private mode.
    }
    setParams({ mode: next }, { replace: true })
  }
  return [mode, choose]
}

export default function HomePage() {
  const [mode, choose] = useMode()
  const current = MODES.find((m) => m.value === mode) ?? MODES[0]
  const hero = (
    <Hero
      title={current.title}
      subtitle={current.subtitle}
      top={<ModeSwitch mode={mode} onChange={choose} />}
    />
  )
  // Keyed so each hub keeps its own search and upload state while switching.
  return mode === 'news' ? <NewsHub key="news" hero={hero} /> : <ChartHub key="chart" hero={hero} />
}

function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div
      role="radiogroup"
      aria-label="무엇을 할지 고르기"
      className="mb-4 inline-flex rounded-full border border-border bg-bg-subtle p-1"
    >
      {MODES.map((m) => {
        const active = m.value === mode
        const Icon = m.icon
        return (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => {
              onChange(m.value)
            }}
            className={cx(
              'inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[14px] transition-colors duration-150',
              active
                ? 'bg-surface font-medium text-text shadow-xs'
                : 'text-text-muted hover:text-text',
            )}
          >
            <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
            {m.label}
          </button>
        )
      })}
    </div>
  )
}
