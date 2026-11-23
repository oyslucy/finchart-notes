import { Search, X } from 'lucide-react'
import { motion, useMotionTemplate, useReducedMotion, useScroll, useTransform } from 'motion/react'
import type { ReactNode, Ref } from 'react'

import { Icon } from './Icon.tsx'
import { Kbd } from './Kbd.tsx'

/** Centered title block at the top of a hub page; `top` holds e.g. a mode switch. */
export function Hero({
  title,
  subtitle,
  top,
}: {
  title: string
  subtitle: string
  top?: ReactNode
}) {
  return (
    <section className="flex min-h-[30dvh] flex-col items-center justify-end gap-2 pb-6 text-center md:min-h-[34dvh]">
      {top}
      <h1 className="text-[26px] md:text-[30px]">{title}</h1>
      <p className="text-[14px] text-text-muted">{subtitle}</p>
    </section>
  )
}

// How far (px) the page scrolls before the list is fully visible and the composer fully docked.
const REVEAL_DISTANCE = 280

/** Pins the composer to the top; its frame firms up as the page scrolls. */
export function StickyComposer({ children }: { children: ReactNode }) {
  const { scrollY } = useScroll()
  const borderAlpha = useTransform(scrollY, [0, REVEAL_DISTANCE], [0, 1])
  const borderColor = useMotionTemplate`color-mix(in oklab, var(--border) ${useTransform(borderAlpha, (a) => a * 100)}%, transparent)`
  const shadow = useMotionTemplate`0 6px 16px -12px rgb(var(--shadow-color) / ${useTransform(borderAlpha, (a) => a * 0.25)})`

  return (
    <motion.div
      style={{ borderBottomColor: borderColor, boxShadow: shadow }}
      // Mobile has a 48px top bar; desktop pins to the very top.
      className="sticky top-12 z-20 -mx-4 border-b bg-bg px-4 py-3 md:top-0 md:-mx-10 md:px-10"
    >
      <div className="mx-auto max-w-[760px]">{children}</div>
    </motion.div>
  )
}

/** The list starts faded toward the bottom of the first screen and firms up on scroll. */
export function FadingList({ className, children }: { className: string; children: ReactNode }) {
  const reduce = useReducedMotion()
  const { scrollY } = useScroll()
  const strength = useTransform(scrollY, [0, REVEAL_DISTANCE], [0, 1])
  const mid = useTransform(strength, (t) => 0.25 + 0.75 * t)
  const mask = useMotionTemplate`linear-gradient(to bottom, rgba(0,0,0,1) 0px, rgba(0,0,0,${mid}) 320px, rgba(0,0,0,${mid}) 100%)`
  return (
    <motion.section
      className={className}
      style={reduce ? {} : { maskImage: mask, WebkitMaskImage: mask }}
    >
      {children}
    </motion.section>
  )
}

interface SearchBoxProps {
  ref: Ref<HTMLInputElement>
  value: string
  onChange: (value: string) => void
  label: string
  placeholder: string
}

export function SearchBox({ ref, value, onChange, label, placeholder }: SearchBoxProps) {
  return (
    <div className="relative w-full sm:w-[300px]">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-faint">
        <Icon icon={Search} size={16} />
      </span>
      <input
        ref={ref}
        type="search"
        aria-label={label}
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onChange('')
        }}
        className="h-9 w-full rounded-md border border-border bg-surface pr-9 pl-9 text-[14px] placeholder:text-text-faint hover:border-border-strong focus:border-accent focus:shadow-[0_0_0_3px_var(--focus-ring)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          aria-label="검색어 지우기"
          onClick={() => {
            onChange('')
          }}
          className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-text-faint hover:bg-bg-muted hover:text-text"
        >
          <Icon icon={X} size={14} />
        </button>
      ) : (
        <Kbd className="absolute top-1/2 right-2.5 hidden -translate-y-1/2 sm:inline-flex">/</Kbd>
      )}
    </div>
  )
}
