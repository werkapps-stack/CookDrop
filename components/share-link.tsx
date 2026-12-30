'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Copy, Share } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * "Copy link" and, where the device has a share sheet (phones), "Share": the creator sends the link
 * straight to an Instagram story or a DM. `compact` shows icon buttons for list rows.
 */
export function ShareLink({ url, title, compact = false }: { url: string; title: string; compact?: boolean }) {
  const t = useTranslations('share')
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  // False on the server and during hydration, then whatever the device supports.
  const canShare = useSyncExternalStore(
    noSubscription,
    () => typeof navigator.share === 'function',
    () => false,
  )

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt(t('copyManually'), url) // old in-app browsers without clipboard access
    }
  }
  async function share() {
    try {
      await navigator.share({ title, url })
    } catch {
      // The user closed the share sheet: nothing to do.
    }
  }

  const size = compact ? 'icon' : 'default'
  return (
    <div className="flex items-center gap-2">
      <Button type="button" variant="outline" size={size} onClick={copy} aria-label={compact ? t('copy') : undefined}>
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        {!compact && (copied ? t('copied') : t('copy'))}
      </Button>
      {canShare && (
        <Button
          type="button"
          variant="outline"
          size={size}
          onClick={share}
          aria-label={compact ? t('share') : undefined}
        >
          <Share aria-hidden />
          {!compact && t('share')}
        </Button>
      )}
      <span role="status" className="sr-only">
        {copied ? t('copied') : ''}
      </span>
    </div>
  )
}

const noSubscription = () => () => {}
