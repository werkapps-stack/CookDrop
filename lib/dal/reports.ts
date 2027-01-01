import 'server-only'
import { contentReports } from '@/db/schema'
import { db } from '@/lib/db'
import type { ReportInput } from '@/lib/schemas/report'

/** Stores a "Report this content" notice for the admin queue (DECISIONS D27). Anyone may send one. */
export async function createReport(input: ReportInput): Promise<void> {
  await db.insert(contentReports).values({
    path: input.path,
    reason: input.reason,
    details: input.details,
    reporterName: input.name,
    reporterEmail: input.email,
  })
}
