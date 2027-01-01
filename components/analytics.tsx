'use client'

import { useEffect } from 'react'
import posthog from 'posthog-js'

/**
 * PostHog EU, cookieless (no cookies or storage, so no consent needed and no cookie banner,
 * DECISIONS D27). Adding anything that stores on the device for analytics needs a banner first.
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
