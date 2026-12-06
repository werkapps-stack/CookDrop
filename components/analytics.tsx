'use client'

import { useEffect } from 'react'
import posthog from 'posthog-js'

/**
 * PostHog EU, cookieless (no cookies or storage, so no consent needed).
 * M6 switches to cookieless_mode 'on_reject' together with the cookie banner.
 * Requires cookieless mode enabled in the PostHog project settings.
 */
export function Analytics() {
  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY
    if (!key || posthog.__loaded) return
    posthog.init(key, {
      api_host: 'https://eu.i.posthog.com',
      cookieless_mode: 'always',
      capture_pageview: 'history_change',
      person_profiles: 'identified_only',
      autocapture: false,
    })
  }, [])
  return null
}
