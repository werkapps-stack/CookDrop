'use client'

import { useEffect } from 'react'
import * as Sentry from '@sentry/nextjs'

/** Last resort when the root layout itself fails; no providers are available here. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
        <h1>Something went wrong.</h1>
        <p>Please reload the page.</p>
      </body>
    </html>
  )
}
