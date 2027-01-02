'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { Timer as TimerIcon, X } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { formatClock } from '@/lib/format'
import { isBlankIngredient } from '@/lib/recipes/group'
import { displayQuantity } from '@/lib/recipes/scale'
import { ingredientsInStep } from '@/lib/recipes/step-ingredients'
import type { Ingredient, Step } from '@/lib/schemas/recipe'
import { useRecipePrefs } from './use-recipe-prefs'

type CookRecipe = { id: string; title: string; servings: number; ingredients: Ingredient[]; steps: Step[] }

/**
 * Spec: full screen, one step per screen, swipe or tap to move, "3 of 9", text at least 22 px,
 * the step's ingredients at the chosen scale, the screen kept awake, several timers at once.
 */
export function CookMode({ recipe }: { recipe: CookRecipe }) {
  const t = useTranslations('cook')
  const locale = useLocale()
  const [prefs] = useRecipePrefs(recipe.id, recipe.servings)
  const steps = recipe.steps.filter((s) => s.text.trim())
  const ingredients = recipe.ingredients.filter((i) => !isBlankIngredient(i) && i.item.trim())
  const [index, setIndex] = useState(0)
  const wake = useWakeLock()
  const timers = useTimers()
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const exit = `/r/${recipe.id}`

  const go = useCallback(
    (delta: number) => setIndex((i) => Math.min(steps.length - 1, Math.max(0, i + delta))),
    [steps.length],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  const step = steps[index]
  const used = step
    ? ingredientsInStep(
        step.text,
        ingredients.map((i) => i.item),
      ).map((n) => ingredients[n]!)
    : []
  const isLast = index === steps.length - 1

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <h1 className="sr-only">{recipe.title}</h1>
      <header className="flex items-center justify-between gap-2 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Link href={exit} aria-label={t('close')} className={buttonVariants({ variant: 'ghost', size: 'icon' })}>
          <X aria-hidden className="size-6" />
        </Link>
        {steps.length > 0 && (
          <p aria-live="polite" className="text-sm font-semibold tabular-nums">
            {t('stepOf', { n: index + 1, total: steps.length })}
          </p>
        )}
        <span className="size-11" aria-hidden />
      </header>

      {(wake === 'unsupported' || wake === 'failed') && (
        <p role="note" className="mx-4 mt-2 rounded-lg bg-muted p-3 text-sm">
          {t('wakeUnsupported')}
        </p>
      )}

      <main
        className="flex flex-1 touch-pan-y flex-col gap-6 overflow-y-auto px-5 py-6 md:mx-auto md:w-full md:max-w-2xl"
        onPointerDown={(e) => (swipeStart.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const start = swipeStart.current
          swipeStart.current = null
          if (!start) return
          const dx = e.clientX - start.x
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - start.y)) go(dx < 0 ? 1 : -1)
        }}
      >
        {!step ? (
          <p className="text-[22px]">{t('noSteps')}</p>
        ) : (
          <>
            {used.length > 0 && (
              <section aria-label={t('youNeed')}>
                <ul className="flex flex-wrap gap-2">
                  {used.map((i, n) => {
                    const q = displayQuantity(i, recipe.servings, prefs.servings, prefs.system, locale)
                    return (
                      <li key={n} className="rounded-full bg-muted px-3 py-1.5 text-base">
                        {q.amount && (
                          <span className="font-semibold tabular-nums">
                            {[q.amount, q.unit].filter(Boolean).join(' ')}{' '}
                          </span>
                        )}
                        {i.item}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
            <p className="text-[22px] leading-relaxed md:text-[26px]">{step.text}</p>
            {step.timer_seconds && (
              <Button
                variant="outline"
                size="lg"
                className="self-start"
                onClick={() => timers.start(step.timer_seconds!, t('timerLabel', { n: index + 1 }))}
              >
                <TimerIcon aria-hidden />
                {t('startTimer', { time: formatClock(step.timer_seconds) })}
              </Button>
            )}
          </>
        )}
      </main>

      {timers.list.length > 0 && (
        <ul aria-label={t('timers')} className="flex gap-2 overflow-x-auto px-4 pt-2">
          {timers.list.map((timer) => {
            const left = (timer.endsAt - timers.now) / 1000
            const done = left <= 0
            return (
              <li
                key={timer.id}
                className={`flex shrink-0 items-center gap-2 rounded-full py-1 pr-1 pl-4 text-sm font-semibold ${done ? 'animate-pulse bg-primary text-primary-foreground' : 'bg-muted'}`}
              >
                <span>{timer.label}</span>
                <span className="tabular-nums" role="timer">
                  {done ? t('timerDone') : formatClock(left)}
                </span>
                <button
                  type="button"
                  aria-label={t('dismiss', { label: timer.label })}
                  onClick={() => timers.dismiss(timer.id)}
                  className="grid size-9 place-items-center rounded-full focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <p aria-live="assertive" className="sr-only">
        {timers.rang}
      </p>

      <nav className="grid grid-cols-2 gap-3 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:mx-auto md:w-full md:max-w-2xl">
        <Button variant="outline" size="lg" disabled={index === 0} onClick={() => go(-1)}>
          {t('back')}
        </Button>
        {isLast || !step ? (
          <Link href={exit} className={buttonVariants({ size: 'lg' })}>
            {t('done')}
          </Link>
        ) : (
          <Button size="lg" onClick={() => go(1)}>
            {t('next')}
          </Button>
        )}
      </nav>
    </div>
  )
}

const noSubscribe = () => () => {}

/**
 * Keeps the screen on (Screen Wake Lock API) and asks again when the cook comes back to the tab,
 * because the browser releases the lock when the page is hidden.
 */
function useWakeLock(): 'pending' | 'on' | 'failed' | 'unsupported' {
  const supported = useSyncExternalStore(
    noSubscribe,
    () => 'wakeLock' in navigator,
    () => true,
  )
  const [state, setState] = useState<'pending' | 'on' | 'failed'>('pending')

  useEffect(() => {
    if (!('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let active = true
    const request = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      try {
        const sentinel = await navigator.wakeLock.request('screen')
        if (!active) return void sentinel.release()
        lock = sentinel
        setState('on')
        sentinel.addEventListener('release', () => active && setState('pending'))
      } catch {
        if (active) setState('failed')
      }
    }
    void request()
    document.addEventListener('visibilitychange', request)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', request)
      void lock?.release()
    }
  }, [])

  return supported ? state : 'unsupported'
}

type RunningTimer = { id: number; label: string; endsAt: number }

/**
 * Timers keep their end time, not a count, so they stay right after the phone locks. When one
 * ends: vibration where supported and three short beeps (the audio is unlocked by the tap that
 * started the timer, as iOS requires).
 */
function useTimers() {
  const [list, setList] = useState<RunningTimer[]>([])
  const [now, setNow] = useState(0)
  const [rang, setRang] = useState('')
  const rung = useRef(new Set<number>())
  const nextId = useRef(1)
  const audio = useRef<AudioContext | null>(null)

  useEffect(() => {
    if (list.length === 0) return
    const id = setInterval(() => {
      const t = Date.now()
      setNow(t)
      for (const timer of list) {
        if (timer.endsAt > t || rung.current.has(timer.id)) continue
        rung.current.add(timer.id)
        setRang(timer.label)
        alarm(audio.current)
      }
    }, 250)
    return () => clearInterval(id)
  }, [list])

  const start = useCallback((seconds: number, label: string) => {
    try {
      audio.current ??= new AudioContext()
      void audio.current.resume()
    } catch {
      // No Web Audio: vibration only.
    }
    const startedAt = Date.now()
    setNow(startedAt)
    setList((l) => [...l, { id: nextId.current++, label, endsAt: startedAt + seconds * 1000 }])
  }, [])

  const dismiss = useCallback((id: number) => setList((l) => l.filter((t) => t.id !== id)), [])

  return { list, now, rang, start, dismiss }
}

function alarm(ctx: AudioContext | null) {
  navigator.vibrate?.([400, 200, 400, 200, 400])
  if (!ctx) return
  for (let i = 0; i < 3; i++) {
    const at = ctx.currentTime + i * 0.6
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.4)
    osc.connect(gain).connect(ctx.destination)
    osc.start(at)
    osc.stop(at + 0.45)
  }
}
