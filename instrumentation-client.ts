import * as Sentry from '@sentry/nextjs'
import { sentryOptions } from '@/lib/sentry-scrub'

Sentry.init(sentryOptions)

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
