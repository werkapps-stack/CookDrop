import * as Sentry from '@sentry/nextjs'
import { isCronAuthorized } from '@/lib/cron'
import { env } from '@/lib/env'
import { jobs } from '@/lib/jobs'

/**
 * Scheduled jobs (DECISIONS D29), called by the Ploi scheduler:
 * `curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/cron/<job>`.
 * A wrong or missing secret gets 401; an unknown job 404; a failed run 500 (curl -f reports it).
 */
export async function GET(request: Request, { params }: RouteContext<'/api/cron/[job]'>) {
  if (!isCronAuthorized(request.headers.get('authorization'), env.CRON_SECRET)) {
    return new Response('Unauthorized', { status: 401 })
  }
  const { job } = await params
  if (!Object.hasOwn(jobs, job)) return new Response('Not found', { status: 404 })
  try {
    const sent = await jobs[job as keyof typeof jobs]()
    return Response.json({ job, sent })
  } catch (error) {
    Sentry.captureException(error)
    return new Response('Job failed', { status: 500 })
  }
}
